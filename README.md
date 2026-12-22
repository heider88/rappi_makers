# Rappi Store Availability Observatory

**Dashboard Analítico Multi-Resolución + Agente Conversacional con IA Apoyada en Consultas Determinísticas** para auditar, explorar e interrogar en lenguaje natural la telemetría sintética del **valor de la métrica de tiendas visibles** (`synthetic_monitoring_visible_stores`), construido con **Next.js 15 (App Router) · React 19 · TypeScript · Vercel AI SDK (`ai` + `@ai-sdk/google` + `zod`) · Google Gemini (`gemini-3.8-flash`)**.

---

## Resumen Ejecutivo

Analizar **201 archivos CSV horarios** exportados desde **Splunk Observability Cloud / SignalFx** (muestreo cada **10 segundos** en hora de Colombia `GMT-05:00`) exige resolver tres retos técnicos: ruido de exportación manual, estacionalidad intradía marcada (desde valores cercanos a `0` a las `06:11 COT` hasta un **valor máximo de la métrica de tiendas visibles de `6.198.472` el `2026-02-06 16:01:10 COT`**) y el riesgo de errores numéricos al conectar un LLM sobre series temporales.

> **Nota metodológica sobre la métrica (`synthetic_monitoring_visible_stores`):** Los archivos CSV registran únicamente marcas de tiempo cada 10 segundos y el **valor de la métrica de tiendas visibles**, sin especificar si dicho entero contabiliza comercios físicos únicos o chequeos sintéticos agregados, ni la causa raíz de los huecos de datos o de las caídas anómalas.

| Pilar | Solución Implementada | Resultado Verificado |
| :--- | :--- | :--- |
| **Ingeniería de Datos (`database/`)** | Pipeline ETL determinístico (`prepare-data.ts`) con deduplicación SHA-256, fusión de bordes horarios y compresión sin pérdida por segmentos de 10s. | **`201` CSV, `4` duplicados exactos, `69.128` celdas, `67.141` muestras únicas, `1.987` solapes, `0` conflictos. `10` huecos nocturnos recurrentes y `7` huecos intradía** (`657 KB`, `< 4 ms` cold load en Serverless, `99,25 %` cobertura activa). |
| **Línea Base LODO (`Leave-One-Day-Out`)** | Cada día se divide en bloques de **5 min (`288` bloques/día)**. La base esperada del día $d$ es la **mediana de ese mismo bloque en los OTROS días del mismo tipo** (excluyendo $d$; hábiles vs. otros hábiles, fin de semana vs. otros fines de semana). | **8 caídas anómalas** detectadas: el `2026-02-10` cae **`-70,1 %`** en bloques de 5 min (mínimo `1.600.223` a las `16:17:50 COT`); el `2026-02-02` cae hasta **`-30,7 %`** durante `870 min`; el `2026-02-08` cae **`-41,9 %`** *(con advertencia por solo `2` otros días de fin de semana comparables)*. El **`2026-02-11` (`15:00:00 COT`)** se marca como **día parcial**. |
| **Agente IA + Modo Local (`src/server/`)** | Monolito modular donde Dashboard (`GET /api/metrics`) y Chatbot (`POST /api/chat` con **8 tools Zod** en Vercel AI SDK y `gemini-3.8-flash`) consumen la misma `query-layer`. | **Riesgo reducido: las cifras las calcula el código** en TypeScript. Si falta la API key o falla la llamada al LLM, el servidor registra un error sanitizado sin exponer secretos y la UI muestra claramente **`"Modo local, sin IA"`**. |

---

## Arquitectura de Componentes y Conectores

```mermaid
flowchart LR
    UI["🖥️ Frontend Modular\nsrc/components/*\nNext.js 15 · React 19 · Recharts"]
    Metrics["📊 GET /api/metrics\nsrc/app/api/metrics/route.ts"]
    Chat["🤖 POST /api/chat\nsrc/app/api/chat/route.ts"]
    Agent["🧠 Chat Agent (Vercel AI SDK)\nsrc/server/chat-agent/\n8 Zod Tools + Modo local, sin IA"]
    Gemini["✨ Google Gemini API\ngemini-3.8-flash"]
    QL["⚙️ Capa de Consultas\nsrc/server/query-layer/\nFuente Única de Verdad"]
    DB[("🗄️ availability-clean.json\ndatabase/clean/ (657 KB)\n18 segmentos 10s · < 4 ms")]

    UI -->|"HTTPS GET"| Metrics
    UI -->|"HTTPS POST"| Chat
    Metrics --> QL
    Chat --> Agent
    Agent <-->|"Tool Calling (HTTPS)"| Gemini
    Agent -->|"execute()"| QL
    QL -->|"Singleton in-memory"| DB
```

---

## Estructura Modular del Proyecto

```text
rappi_makers/
├── docs/                                # Documentación técnica y entregables
│   ├── arquitectura/
│   │   └── ARQUITECTURA.md              # Vista de componentes y conectores, Vercel AI SDK y decisiones
│   ├── auditoria-datos/
│   │   └── AUDITORIA_DATOS.md           # EDA forense de 201 CSV, línea base LODO 5m y 8 caídas anómalas
│   └── presentacion/
│       └── PRESENTACION.md              # Guion de 10 diapositivas + notas de orador + Q&A defensa
├── database/                            # Componente "Datos" (pipeline y almacenamiento)
│   ├── raw/                             # 201 archivos CSV originales de SignalFx (cada 10s)
│   ├── clean/
│   │   └── availability-clean.json      # JSON limpio pre-indexado de solo lectura (657 KB, <4ms)
│   └── pipeline/
│       └── prepare-data.ts              # Script ETL determinístico LODO (npm run prepare-data)
├── src/
│   ├── app/                             # Rutas Next.js 15 App Router
│   │   ├── api/metrics/route.ts         # Componente "API de métricas" (GET /api/metrics)
│   │   ├── api/chat/route.ts            # Componente "API de chat" (POST /api/chat)
│   │   ├── layout.tsx & globals.css
│   │   └── page.tsx                     # Orquestador principal de la vista
│   ├── server/                          # Lógica de negocio de servidor desacoplada
│   │   ├── query-layer/                 # Componente "Capa de consultas" (fuente única de verdad)
│   │   │   ├── dataset-loader.ts        # Singleton lector de database/clean/availability-clean.json
│   │   │   ├── time-utils.ts            # Zona horaria Colombia (GMT-5) y normalización de filtros
│   │   │   ├── kpis.query.ts            # Cálculo de KPIs operativos
│   │   │   ├── timeseries.query.ts      # Series multi-resolución (10s a 1d), resumen diario y curva diurna
│   │   │   ├── incidents.query.ts       # Caídas anómalas, huecos, comparativas, rankings y lupa 10s
│   │   │   └── index.ts
│   │   └── chat-agent/                  # Agente IA con Vercel AI SDK (ai + @ai-sdk/google + zod)
│   │       ├── system-prompt.ts
│   │       ├── tools.ts                 # 8 tools tipadas con Zod conectadas a query-layer
│   │       ├── fallback-engine.ts       # Motor determinístico ("Modo local, sin IA")
│   │       └── index.ts                 # Orquestador gemini-3.8-flash + logs sanitizados
│   ├── components/                      # Componentes UI aislados (1 carpeta por componente)
│   │   ├── header/
│   │   ├── architecture-modal/
│   │   ├── filters/
│   │   ├── kpis/
│   │   ├── timeline-chart/
│   │   ├── analytics-charts/
│   │   ├── data-explorer/
│   │   └── chatbot/
│   ├── types/
│   │   └── availability.ts              # Contratos TypeScript compartidos
│   └── utils/
│       └── formatters.ts                # Formateadores numéricos y badges es-CO
└── README.md                            # Portada ejecutiva del repositorio
```

- **`docs/`**: Documentación técnica separada por dominio (arquitectura, auditoría estadística de datos y presentación ejecutiva).
- **`database/`**: Aísla los `201` CSV crudos (`raw/`), el pipeline ETL reproducible (`pipeline/prepare-data.ts`) y el dataset limpio pre-indexado (`clean/availability-clean.json`) que se empaqueta en funciones Serverless vía `outputFileTracingIncludes`.
- **`src/server/query-layer/`**: Motor analítico puro en TypeScript dividido por responsabilidad (`kpis`, `timeseries`, `incidents`, `time-utils`, `dataset-loader`), compartido entre la UI y el agente IA (**riesgo reducido: las cifras las calcula el código**).
- **`src/server/chat-agent/`**: Integración con **Vercel AI SDK v6** (`gemini-3.8-flash`), esquemas **Zod**, llave privada server-only, sanitización de errores en logs de servidor y respaldo local determinístico que expone **`"Modo local, sin IA"`** en la interfaz.
- **`src/components/`**: Componentes visuales desacoplados (1 carpeta por módulo UI) respaldados por contratos tipados (`src/types/availability.ts`).

---

## Documentación Profunda (`docs/`)

| Documento | Contenido Principal |
| :--- | :--- |
| 🏛️ **[Arquitectura del Sistema](docs/arquitectura/ARQUITECTURA.md)** | Vista de Componentes y Conectores, módulos de `query-layer`, `chat-agent` con **Vercel AI SDK + Zod (`gemini-3.8-flash`)**, logs sanitizados, **`"Modo local, sin IA"`** y bundling Serverless NFT en Vercel. |
| 🔬 **[Auditoría Forense de Datos](docs/auditoria-datos/AUDITORIA_DATOS.md)** | Reporte estadístico (`201` CSV, `4` duplicados exactos, `69.128` celdas, `67.141` muestras únicas, `1.987` solapes, `0` conflictos), metodología **Leave-One-Day-Out (LODO)** en bloques de `5 min`, catálogo de **8 caídas anómalas**, **`10` huecos nocturnos recurrentes** y **`7` huecos intradía**. |
| 🎤 **[Presentación y Defensa Q&A](docs/presentacion/PRESENTACION.md)** | Guion listo de **10 diapositivas** con notas de orador (qué IA usamos, cómo y por qué), hoja de defensa técnica Q&A y checklist oficial de entrega. |

---

## Quickstart Local

### 1. Instalar dependencias
Requiere **Node.js `>= 18.18`** (recomendado Node `20+`).

```bash
npm install
```

### 2. Configurar variables de entorno (`.env.local`)
Copia la plantilla y define tu clave privada de **Google AI Studio** ([obtener API key](https://aistudio.google.com/app/apikey)). *Si la API key está ausente o la llamada al LLM falla, el servidor registra un error sanitizado sin exponer secretos y la UI opera automáticamente mostrando **`"Modo local, sin IA"`**.*

```bash
cp .env.example .env.local
```

```env
# Server-only — NUNCA exponer con prefijo NEXT_PUBLIC_
GOOGLE_GENERATIVE_AI_API_KEY=tu_api_key_de_google_ai_studio
GEMINI_MODEL=gemini-3.8-flash
```

### 3. (Opcional) Re-ejecutar el pipeline ETL sobre los 201 CSV
`database/clean/availability-clean.json` (`657 KB`) ya viene pre-generado. Para auditar y reconstruirlo desde `database/raw/`:

```bash
npm run prepare-data
```

### 4. Levantar entorno de desarrollo o producción

```bash
npm run dev
# Abrir http://localhost:3000
```

Para validar el build de producción:

```bash
npm run build && npm run start
```

---

## Despliegue en Vercel

`next.config.mjs` incluye `outputFileTracingIncludes` para empaquetar automáticamente `database/clean/availability-clean.json` (`657 KB`) en `/api/metrics` y `/api/chat` sin subir los `4,68 MiB` de CSV crudos (`database/raw/`) al runtime Serverless.

1. Sube el repositorio a **GitHub** (verificando que `.env.local` permanezca ignorado por Git).
2. Importa el proyecto en [vercel.com/new](https://vercel.com/new) con el preset **Next.js** (`npm run build`).
3. En **Environment Variables**, configura:
   - `GOOGLE_GENERATIVE_AI_API_KEY` = `<tu_clave_de_google_ai_studio>`
   - `GEMINI_MODEL` = `gemini-3.8-flash` *(opcional; valor por defecto en el servidor)*
4. Haz clic en **Deploy** (o ejecuta `vercel --prod` desde Vercel CLI).

---

## Preguntas Semánticas Sugeridas para el Chatbot

- *"¿Cuál fue la caída anómala más severa del periodo, a qué hora exacta alcanzó su valor mínimo y cuánto cayó el valor de la métrica de tiendas visibles?"*
- *"¿Por qué un valor de la métrica de tiendas visibles de 1.600.000 a las 10:00 AM es esperado, pero 1.600.223 a las 16:17:50 COT del 10 de febrero fue una caída anómala crítica?"*
- *"¿Qué ocurrió el domingo 8 de febrero por la tarde, qué hueco intradía hubo a las 19:00 y qué precaución estadística tiene la línea base de fin de semana?"*
- *"Compara el viernes 6 de febrero contra el lunes 2 de febrero en disponibilidad relativa, SLA y valor máximo de la métrica de tiendas visibles."*
- *"¿Cuántos archivos CSV se auditaron, qué duplicados SHA-256 se filtraron y cuántos huecos nocturnos recurrentes e intradía muestra la serie?"*
