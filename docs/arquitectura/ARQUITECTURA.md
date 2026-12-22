# Arquitectura del Sistema — Rappi Store Availability Observatory

> **Principio rector:** *"Monolito modular en Next.js 15: el dashboard analítico y el agente conversacional comparten exactamente la misma Capa de Consultas determinística en servidor, logrando coherencia matemática entre vistas y riesgo reducido: las cifras las calcula el código."*

---

## 1. Vista de Componentes y Conectores (C&C)

El sistema se organiza como un **monolito desacoplado por capas** sobre **Next.js 15 (App Router) + React 19 + TypeScript**, donde la preparación pesada ocurre offline (`database/pipeline/`) y las consultas en tiempo real operan en memoria sobre un dataset limpio e inmutable (`database/clean/availability-clean.json`, `657 KB`).

```mermaid
flowchart TB
    User(["👤 Usuario / Analista SRE & Operaciones"])

    subgraph Browser["Navegador del Cliente (React 19 · Tailwind · Recharts)"]
        UI["🖥️ Componentes UI Aislados (src/components/*)\nheader · filters · kpis · timeline-chart\nanalytics-charts · data-explorer · chatbot · architecture-modal"]
    end

    subgraph NextServer["Monolito Next.js 15 (Vercel Serverless Runtime)"]
        subgraph RouteHandlers["Capa de Transporte HTTP (src/app/api/*)"]
            MetricsAPI["📊 API de Métricas\nGET /api/metrics\nsrc/app/api/metrics/route.ts"]
            ChatAPI["🤖 API de Chat\nPOST /api/chat\nsrc/app/api/chat/route.ts"]
        end

        subgraph ChatAgent["Agente Conversacional IA (src/server/chat-agent/*)"]
            AgentOrch["🧠 Orquestador Vercel AI SDK\nai + @ai-sdk/google + zod\nsystem-prompt.ts · tools.ts (8 Zod tools)\nfallback-engine.ts ('Modo local, sin IA') · index.ts"]
        end

        subgraph QueryLayer["Capa de Consultas Compartida (src/server/query-layer/*)"]
            QL["⚙️ Fuente Única de Verdad (TypeScript Puro)\ndataset-loader.ts · time-utils.ts\nkpis.query.ts · timeseries.query.ts · incidents.query.ts"]
        end

        subgraph DataStore["Componente Datos en Runtime (database/clean/*)"]
            CleanJSON[("🗄️ availability-clean.json\n657 KB · Solo Lectura · 18 segmentos 10s\nSingleton en memoria (< 4 ms cold start)")]
        end
    end

    subgraph ExternalLLM["Proveedor Externo de IA"]
        Gemini["✨ Google Gemini API\ngemini-3.8-flash\nMulti-step Tool Calling sobre HTTPS"]
    end

    subgraph OfflineETL["Pipeline ETL Determinístico (database/pipeline/*)"]
        RawCSVs[("📁 database/raw/\n201 CSV SignalFx (4,68 MiB)\nsynthetic_monitoring_visible_stores")]
        PrepareScript["🧹 database/pipeline/prepare-data.ts\nDeduplicación SHA-256 · Fusión 10s\nLínea Base LODO 5m · 8 Caídas Anómalas"]
    end

    RawCSVs -->|"npm run prepare-data"| PrepareScript
    PrepareScript -->|"Emite JSON pre-indexado"| CleanJSON

    User -->|"Explora gráficos y consulta en español"| UI
    UI -->|"HTTPS GET (JSON)"| MetricsAPI
    UI -->|"HTTPS POST (JSON)"| ChatAPI

    MetricsAPI -->|"Invocación TS directa"| QL
    ChatAPI -->|"Delega sesión y filtros"| AgentOrch
    AgentOrch <-->|"HTTPS Tool Calling\nGOOGLE_GENERATIVE_AI_API_KEY"| Gemini
    AgentOrch -->|"execute() de tools Zod\ny Modo local, sin IA"| QL

    QL -->|"Lectura in-memory (< 4 ms)"| CleanJSON
```

### Tabla de Responsabilidades y Conectores

| Componente | Ruta Exacta | Responsabilidad Arquitectónica | Conector / Protocolo |
| :--- | :--- | :--- | :--- |
| **Interfaz Web Modular** | `src/app/page.tsx` + `src/components/<modulo>/` | Orquesta el estado global de filtros, KPIs, serie multi-resolución (`10s` a `1d`), curva diurna, explorador tabular/caídas anómalas, modal de arquitectura y panel del chatbot con trazas auditables e indicador claro de **`"Modo local, sin IA"`** cuando aplica. | `fetch` HTTPS (`GET /api/metrics`, `POST /api/chat`). |
| **API de Métricas** | `src/app/api/metrics/route.ts` | Endpoint REST que recibe parámetros de filtrado (`startDate`, `endDate`, `timeSlot`, `dayType`, `resolution`, `severity`, `focusIncidentId`) y entrega el payload analítico sincronizado. | Llamada en proceso a `src/server/query-layer/`. |
| **API de Chat** | `src/app/api/chat/route.ts` | Endpoint REST para conversación semántica; valida el historial de mensajes y los filtros activos del dashboard antes de invocar al agente de servidor. | Llamada en proceso a `src/server/chat-agent/`. |
| **Agente IA (Vercel AI SDK)** | `src/server/chat-agent/` | Orquesta Tool Calling multi-paso con `ai`, `@ai-sdk/google` (`gemini-3.8-flash`) y `zod`. Si la API key está ausente o falla la llamada al LLM, registra en el servidor un error sanitizado sin exponer secretos y conmuta a `fallback-engine.ts` mostrando **`"Modo local, sin IA"`** en la UI. | HTTPS saliente hacia Google Generative AI + ejecución local en `query-layer`. |
| **Capa de Consultas** | `src/server/query-layer/` | **Única Fuente de Verdad** analítica. Ejecuta el 100 % de las agregaciones, deltas entre periodos, rankings, perfiles diurnos y lupas de 10 segundos en TypeScript puro (**riesgo reducido: las cifras las calcula el código**). | Lectura síncrona cacheada desde `dataset-loader.ts`. |
| **Datos Pre-indexados** | `database/clean/availability-clean.json` | Almacén inmutable (`657 KB`) con las `67.141` muestras únicas de 10s en `18` segmentos contiguos, rollups `5m`/`1h` con línea base **Leave-One-Day-Out (LODO)**, resúmenes diarios (marcando `2026-02-11` como **día parcial**), `17` huecos (`10` nocturnos recurrentes + `7` intradía) y `8` caídas anómalas. | Empaquetado vía Vercel NFT (`outputFileTracingIncludes`). |
| **Pipeline ETL Offline** | `database/pipeline/prepare-data.ts` | Audita los `201` CSV crudos de `database/raw/` (`4` duplicados exactos, `69.128` celdas, `1.987` solapes, `0` conflictos), calcula la línea base LODO en bloques de 5 min y genera `availability-clean.json`. | Ejecutado en build/prep time (`npm run prepare-data`). |

---

## 2. Diseño Interno de `src/server/query-layer/` (Fuente Única de Verdad)

Para evitar archivos monolíticos difíciles de mantener, la capa de consultas se divide en **5 submódulos cohesivos** re-exportados a través de `src/server/query-layer/index.ts`:

1. **`dataset-loader.ts` (Singleton en Memoria `< 4 ms`)**:
   - Localiza y parsea `database/clean/availability-clean.json` (`657 KB`) una sola vez por instancia cálida del proceso Node/Serverless y lo conserva en caché a nivel de módulo.
   - Reconstruye bajo demanda los timestamps exactos de cada segmento contiguo `[startEpochSec, values[]]` en $O(1)$ por punto ($\text{epoch}_i = \text{startEpochSec} + 10i$).
2. **`time-utils.ts` (Normalización Temporal GMT-5)**:
   - Fija toda la aritmética horaria a **`America/Bogota (UTC-5)`** sin depender de la zona horaria local del contenedor Serverless (Vercel corre en `UTC`).
   - Normaliza filtros de fechas (`2026-02-01` a `2026-02-11`), franjas horarias (`all`, `morning`, `peak`, `evening`, `night`) y tipos de día (`all`, `weekday`, `weekend`).
3. **`kpis.query.ts` (Indicadores Ejecutivos)**:
   - Calcula `getOverviewMetrics(filters)` sobre el **valor de la métrica de tiendas visibles** (`synthetic_monitoring_visible_stores`, aclarando que el CSV no especifica si contabiliza comercios físicos únicos o chequeos sintéticos agregados): total de muestras evaluadas, horas activas, promedio y mediana de la métrica, valor máximo (`6.198.472` el `2026-02-06 16:01:10 COT`), disponibilidad relativa frente a la línea base LODO esperada, cumplimiento SLA (`>= 85 %`), cobertura activa (`99,25 %`) y conteo de caídas anómalas por severidad.
4. **`timeseries.query.ts` (Series Multi-Resolución y Línea Base LODO)**:
   - `getTimeSeries(filters)`: genera series sincronizadas en resoluciones `10s`, `1m`, `5m`, `15m`, `1h` y `1d` junto con el valor esperado **Leave-One-Day-Out (LODO)** y la banda intercuartílica `P25–P75`. Soporta enfoque automático en alta resolución (`10s`) al inspeccionar una caída anómala (`focusIncidentId`).
   - `getDailyBreakdown(filters)` y `getDiurnalProfile({ timeSlot })`: entregan el desglose de los 11 días calendario —marcando explícitamente el miércoles **`2026-02-11` (`15:00:00 COT`) como día parcial** cuyo promedio bruto no debe compararse con días completos— y la curva esperada de `288` bloques de 5 minutos diferenciando Día Hábil vs. Fin de Semana.
5. **`incidents.query.ts` (Diagnóstico Forense, Comparativas y Rankings)**:
   - `getIncidents(filters)`: filtra y ordena el catálogo de las **8 caídas anómalas** detectadas con la línea base LODO, incluyendo el número de días pares usados (`peerDaysUsed`) y la advertencia de baja confianza estadística en fin de semana (`2` otros días comparables).
   - `getTelemetryGaps(filters)`: separa los **`10` huecos nocturnos recurrentes** (`~00:06–06:11 COT`) de los **`7` huecos intradía**, sin asumir la causa de ninguno de ellos porque el CSV no incluye metadatos de causa.
   - `comparePeriods({ periodA, periodB })`: calcula variaciones absolutas y porcentuales exactas entre dos fechas, rangos o tipos de día.
   - `getExtremeRankings({ rankingType, limit })`: produce rankings verificados (`highest_peaks_by_day`, `most_stable_days`, `most_degraded_days`, `worst_hours`, `best_hours`).
   - `inspectTimestampWindow({ date, timeHHMM, windowMinutes })`: abre una lupa forense a grano nativo de **10 segundos** alrededor de cualquier minuto de interés.

---

## 3. Diseño de `src/server/chat-agent/` con Vercel AI SDK

El agente conversacional aplica el patrón arquitectónico **LLM-as-Router & Narrator**: el modelo fundacional comprende la intención semántica del usuario, selecciona herramientas tipadas y redacta hallazgos ejecutivos en español, con **riesgo reducido: las cifras las calcula el código** en `src/server/query-layer/`.

### Stack e Integración (`ai` + `@ai-sdk/google` + `zod`)

- **`system-prompt.ts`**: Construye el prompt de sistema inyectando las reglas estrictas del dominio: referirse siempre al **valor de la métrica de tiendas visibles** (`synthetic_monitoring_visible_stores`) aclarando que el CSV no especifica si mide tiendas únicas o chequeos sintéticos agregados; distinguir entre los `10` huecos nocturnos recurrentes, los `7` huecos intradía y las `8` caídas anómalas sin inventar causas raíz; advertir que el `2026-02-11` es un **día parcial** hasta las `15:00:00 COT`; y señalar que la línea base LODO de fin de semana cuenta con solo otros `2` días comparables.
- **`tools.ts`**: Declara **8 herramientas tipadas con esquemas `zod`** mediante el helper `tool({ description, inputSchema, execute })` del **Vercel AI SDK v6**:

| Herramienta Zod (`tools.ts`) | Módulo Invocado en `query-layer` | Propósito Semántico |
| :--- | :--- | :--- |
| `getOverviewMetrics` | `kpis.query.ts` | Resumen global o filtrado de KPIs del valor de la métrica de tiendas visibles, disponibilidad, SLA y cobertura. |
| `getIncidents` | `incidents.query.ts` | Consulta de caídas anómalas por fecha o severidad (`critical`, `major`, `moderate`). |
| `getDailyBreakdown` | `timeseries.query.ts` | Tabla estadística día por día (`2026-02-01` a `2026-02-11`, marcando el día parcial). |
| `comparePeriods` | `incidents.query.ts` | Comparación exacta lado a lado entre dos fechas, franjas o tipos de día. |
| `inspectTimestampWindow` | `incidents.query.ts` | Lupa forense cada **10 segundos** alrededor de una hora específica (`HH:MM`). |
| `getExtremeRankings` | `incidents.query.ts` | Top-N de días completos más estables, días más degradados, valores máximos y peores horas. |
| `getTelemetryGapsAndCleaningAudit` | `incidents.query.ts` + `dataset-loader.ts` | Auditoría de los `201` CSV, `4` duplicados SHA-256, `10` huecos nocturnos recurrentes y `7` huecos intradía. |
| `getDiurnalProfile` | `timeseries.query.ts` | Curva esperada cada 5 minutos (`P25`, mediana, `P75`, Hábil vs. Fin de Semana). |

- **`index.ts` (Bucle Multi-Paso y Sanitización de Logs)**: Ejecuta `generateText` con `createGoogleGenerativeAI`, modelo por defecto **`gemini-3.8-flash`**, `temperature: 0.1` y `stopWhen: stepCountIs(5)`. Esto permite encadenar hasta 5 pasos de herramientas en preguntas compuestas y retornar a la UI las **trazas completas (`toolTraces`)** con nombre de herramienta, argumentos validados y latencia en milisegundos.
- **`fallback-engine.ts` (`"Modo local, sin IA"` y Manejo Seguro de Fallos)**: Cuando la API key está ausente en el servidor (`GOOGLE_GENERATIVE_AI_API_KEY` / `GEMINI_API_KEY`) o la llamada al LLM falla (red, cuota o timeout), `sanitizeErrorForServerLog` redacta cualquier credencial, token Bearer o parámetro `key=` antes de registrar el evento en los logs del servidor (sin exponer secretos), y el agente responde mediante `fallback-engine.ts` invocando directamente `src/server/query-layer/` mientras la UI muestra claramente **`"Modo local, sin IA"`**.

---

## 4. Modularidad del Frontend (`src/components/`)

Cada bloque funcional de la interfaz vive aislado en su propia carpeta bajo `src/components/`, consumiendo contratos estrictos desde `src/types/availability.ts` y formateadores localizados (`es-CO`) desde `src/utils/formatters.ts`:

- `src/components/header/` — Barra superior ejecutiva, estado del dataset y disparador del modal de arquitectura.
- `src/components/architecture-modal/` — Vista interactiva in-app de la arquitectura de componentes y flujo de datos.
- `src/components/filters/` — Barra de control sincronizada (rango de fechas, franja horaria, tipo de día, severidad y resolución `10s–1d`).
- `src/components/kpis/` — Tarjetas de indicadores clave sobre el valor de la métrica de tiendas visibles con contexto estadístico.
- `src/components/timeline-chart/` — Serie temporal principal en Recharts con línea base LODO, banda `P25–P75`, marcadores de caídas anómalas y modo zoom a 10 segundos.
- `src/components/analytics-charts/` — Gráficos secundarios (perfil diurno Día Hábil vs. Fin de Semana y comparativa diaria).
- `src/components/data-explorer/` — Pestañas de exploración detallada: catálogo de las 8 caídas anómalas, resumen diario de 11 días (con badge de día parcial el `2026-02-11`) y auditoría de los `10` huecos nocturnos recurrentes y `7` huecos intradía.
- `src/components/chatbot/` — Panel del asistente semántico con sugerencias contextuales, badge visible de modo (`ai-sdk/google · gemini-3.8-flash` cuando opera con IA, o **`"Modo local, sin IA"`** en fallback local) e inspector desplegable de herramientas Zod invocadas.

---

## 5. Seguridad Server-Only y Empaquetado Vercel Serverless (NFT)

### Protección de Credenciales, Logs Sanitizados y Superficie de Ataque
1. **API Key confinada al servidor**: `GOOGLE_GENERATIVE_AI_API_KEY` (y su alias compatible `GEMINI_API_KEY`) se lee exclusivamente dentro de `src/server/chat-agent/` en el runtime de Node.js. Jamás utiliza el prefijo `NEXT_PUBLIC_` ni viaja al navegador.
2. **Sanitización de errores en servidor**: Ante cualquier excepción del proveedor LLM, `sanitizeErrorForServerLog` enmascara patrones de claves (`AIza...`, `Bearer ...`, `?key=...` y el valor exacto en memoria de la clave configurada) antes de escribir en `console.error`, evitando fugas accidentales en agregadores de logs.
3. **Inmunidad ante Prompt Injection destructivo**: Las 8 herramientas expuestas al LLM están validadas por **Zod** y solo ejecutan lecturas puras en memoria sobre estructuras inmutables. No existe generación dinámica de SQL, `eval`, acceso a sistema de archivos arbitrario ni mutación de estado.

### Vercel Node File Trace (`outputFileTracingIncludes`)
Al separar limpiamente los datos de código bajo `database/`, configuramos `next.config.mjs` para que el empaquetador Serverless de Vercel (**Node File Trace / NFT**) incluya únicamente el JSON limpio (`657 KB`) en las rutas `/api/**/*` y excluya automáticamente los `4,68 MiB` de CSV crudos (`database/raw/`):

```js
// next.config.mjs
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: {
    "/api/**/*": ["./database/clean/**/*"],
  },
};
```

Esto mantiene el paquete Serverless ultraligero, garantiza arranques en frío de **`< 4 ms`** al cargar `database/clean/availability-clean.json` y permite escalar horizontalmente sin conexiones ni cuellos de botella de bases de datos externas.

---

## 6. Matriz de Decisiones Arquitectónicas (Trade-offs)

| Decisión Adoptada | Alternativa Descartada | Justificación de Ingeniería |
| :--- | :--- | :--- |
| **Monolito modular en Next.js 15 (`src/server/*`)** | Frontend React + Microservicio Python/FastAPI separados | Elimina latencia de red interna, unifica contratos TypeScript de extremo a extremo y garantiza que `/api/metrics` y `/api/chat` compartan la misma `query-layer`. |
| **JSON pre-indexado por segmentos (`657 KB`)** | Parsear 201 CSV en vivo o desplegar PostgreSQL externo | Para un corte histórico de solo lectura, evita latencia TCP y costos de infraestructura externa conservando el 100 % de las `67.141` muestras únicas de 10s en memoria (`< 4 ms`). |
| **Tool Calling con Vercel AI SDK (`gemini-3.8-flash`) + Zod sobre `query-layer`** | RAG con base vectorial (Embeddings) o Text-to-SQL libre | Los embeddings destruyen agregaciones numéricas sobre 67.141 muestras; Tool Calling tipado mantiene un **riesgo reducido: las cifras las calcula el código** en TypeScript mientras Gemini enruta y redacta. |
| **Respaldo local explícito (`"Modo local, sin IA"`) con logs sanitizados** | Fallar con error `500` o simular sin aviso que responde un LLM | Garantiza transparencia y continuidad operativa cuando falta la API Key o falla la red externa, sin filtrar secretos en logs ni engañar al usuario en la UI. |
