# Rappi Store Availability Observatory
### Dashboard Analítico + Chatbot Semántico con IA sobre Telemetría Sintética de Tiendas Visibles

Aplicación monolítica en **Next.js 15 (App Router) + React 19 + TypeScript + Vercel AI SDK (`ai` + `@ai-sdk/google` + `zod`)** diseñada para auditar, visualizar e interrogar en lenguaje natural la disponibilidad operativa de tiendas visibles en Rappi (`synthetic_monitoring_visible_stores`), garantizando **cero alucinaciones numéricas** mediante una **Capa de Consultas Determinística Compartida**.

---

## Tabla de Contenidos

1. [Resumen Ejecutivo](#1-resumen-ejecutivo)
2. [Arquitectura del Sistema (Vista de Componentes y Conectores)](#2-arquitectura-del-sistema-vista-de-componentes-y-conectores)
3. [Pipeline de Datos y Hallazgos Estadísticos Reales (201 CSVs → JSON Pre-indexado)](#3-pipeline-de-datos-y-hallazgos-estadísticos-reales-201-csvs--json-pre-indexado)
4. [Ingeniería de Dominio: Por Qué Falla un Umbral Estático y Modelo de Línea Base Dinámica](#4-ingeniería-de-dominio-por-qué-falla-un-umbrales-estático-y-modelo-de-línea-base-dinámica)
5. [Catálogo de Incidentes Operativos Detectados](#5-catálogo-de-incidentes-operativos-detectados)
6. [Capa de Consultas Compartida y Tool Calling con Vercel AI SDK + Gemini](#6-capa-de-consultas-compartida-y-tool-calling-con-vercel-ai-sdk--gemini)
7. [Instalación y Ejecución Local](#7-instalación-y-ejecución-local)
8. [Guía Paso a Paso de Despliegue en Vercel](#8-guía-paso-a-paso-de-despliegue-en-vercel)
9. [Preguntas Semánticas de Prueba para el Chatbot](#9-preguntas-semánticas-de-prueba-para-el-chatbot)
10. [Estructura del Repositorio](#10-estructura-del-repositorio)

---

## 1. Resumen Ejecutivo

El monitoreo sintético de Rappi registra cada **10 segundos** cuántas tiendas son visibles para los usuarios (`synthetic_monitoring_visible_stores`). Analizar crudos exportados por hora desde **Splunk Observability Cloud / SignalFx** presenta tres retos críticos de ingeniería:

1. **Higiene e integridad de series de tiempo**: Archivos exportados manualmente contienen artefactos de sistema operativo (`__MACOSX`), archivos duplicados exactos, solapamientos en bordes de hora (`:59:40`, `:59:50`, `:00:00`) y silencios nocturnos programados mezclados con caídas reales de telemetría.
2. **Estacionalidad diurna extrema**: El volumen de tiendas visibles oscila naturalmente desde **`~0` a las `06:11 COT`** hasta un pico de **`6,198,472` tiendas a las `16:01 COT`**, cerrando cerca de **`1.0M–1.5M` a medianoche**. Un umbral fijo genera falsas alarmas todas las noches y mañanas o ignora caídas masivas en hora pico.
3. **Confiabilidad de IA sobre métricas operativas**: Pedirle a un LLM que sume, promedie o estime caídas directamente sobre decenas de miles de filas provoca errores aritméticos y alucinaciones.

**Nuestra solución** resuelve los tres problemas de raíz:
- Un pipeline determinístico (`scripts/prepare-data.ts`) audita y consolida **201 CSVs (`4.68 MiB`)** en un dataset inmutable y pre-indexado de **`655 KB`** (`src/data/availability-clean.json`) con **67,141 observaciones únicas sin pérdida de resolución (10s)** que carga en frío en **`< 4 ms`** en funciones Serverless.
- Un modelo estadístico de **Línea Base Esperada por Franja de 5 Minutos y Tipo de Día (Hábil vs. Fin de Semana)** junto con la **Razón de Salud Normalizada** $H(t) = \text{visible}(t)/\text{expected}(t)$ aísla **8 incidentes operativos reales** sin falsos positivos por cierres nocturnos.
- Un **Monolito en Next.js** donde tanto el **Dashboard Interactivo** (`GET /api/metrics`) como el **Chatbot Semántico impulsado por Vercel AI SDK y Google Gemini (`gemini-2.5-flash`)** (`POST /api/chat`) consumen exactamente la misma **Capa de Consultas en TypeScript (`src/lib/queries.ts`)**. El LLM nunca inventa cifras ni hace cálculo mental: selecciona herramientas validadas con **Zod**, ejecuta funciones determinísticas y redacta diagnósticos ejecutivos respaldados al 100% por datos verificados.

---

## 2. Arquitectura del Sistema (Vista de Componentes y Conectores)

> **Principio rector:** *"Monolito en Next.js: el dashboard y el chatbot comparten la misma capa de consultas"*.

### Diagrama de Componentes y Conectores (Mermaid)

```mermaid
flowchart TB
    User(["👤 Usuario / Analista SRE & Operaciones"])

    subgraph Browser["Navegador del Cliente"]
        UI["🖥️ Interfaz Web (Frontend)\nNext.js 15 App Router · React 19 · Tailwind · Recharts\nKPIs · Series 10s–1d · Curva Diurna · Zoom de Incidentes · Chatbot"]
    end

    subgraph NextMonolith["Monolito Next.js (Vercel Serverless Runtime)"]
        MetricsAPI["📊 API de Métricas\nGET /api/metrics\nFiltros, agregaciones y series temporales"]
        ChatAPI["🤖 API de Chat\nPOST /api/chat\nVercel AI SDK (ai + @ai-sdk/google + zod)\nServer-only API Key + Fallback Determinístico"]
        QueryLayer["⚙️ Capa de Consultas Compartida\nsrc/lib/queries.ts\nMotor analítico puro en TypeScript\n(Única Fuente de Verdad — Cero cálculo mental del LLM)"]
        CleanData[("🗄️ Datos Pre-indexados (Solo Lectura)\nsrc/data/availability-clean.json\n655 KB · 18 segmentos 10s · Cold load < 4 ms\nCaché en memoria a nivel de módulo")]
    end

    subgraph ExternalAI["Proveedor Externo de IA"]
        Gemini["✨ Google Gemini API\ngemini-2.5-flash\nMulti-step Tool Calling sobre HTTPS"]
    end

    subgraph BuildPrep["Pipeline Offline de Preparación (Build / Prep Time)"]
        RawCSVs[("📁 201 Archivos CSV Crudos\n4.68 MiB · Splunk SignalFx\nsynthetic_monitoring_visible_stores")]
        PrepScript["🧹 scripts/prepare-data.ts\nDeduplicación SHA-256 · Fusión 10s\nLínea Base 5m · Detección de Incidentes"]
    end

    RawCSVs -->|"Lectura local"| PrepScript
    PrepScript -->|"Genera JSON limpio"| CleanData

    User -->|"Explora gráficos y pregunta en español"| UI
    UI -->|"HTTPS GET (JSON)"| MetricsAPI
    UI -->|"HTTPS POST (JSON)"| ChatAPI

    MetricsAPI -->|"Invocación directa TS"| QueryLayer
    ChatAPI <-->|"HTTPS Tool Calling\n(tool schemas con Zod)"| Gemini
    ChatAPI -->|"execute() invoca funciones TS"| QueryLayer

    QueryLayer -->|"Lectura en memoria (< 4 ms)"| CleanData
```

### Mapa ASCII y Tabla de Responsabilidades

```text
+-----------------------------------------------------------------------------------+
|                               NAVEGADOR (CLIENTE)                                 |
|  [ Interfaz Web: Dashboard Recharts + Filtros Multi-Resolución + Chatbot UI ]     |
+-------------------+-------------------------------------------+-------------------+
                    | HTTPS GET /api/metrics                    | HTTPS POST /api/chat
                    v                                           v
+-----------------------------------------------------------------------------------+
|                        MONOLITO EN NEXT.JS 15 (SERVIDOR)                          |
|                                                                                   |
|  +-------------------------------+         +-----------------------------------+  |
|  | API de Métricas               |         | API de Chat (Vercel AI SDK)       |  |
|  | GET /api/metrics              |         | POST /api/chat                    |  |
|  +---------------+---------------+         +-----------------+-----------------+  |
|                  |                                           |                    |
|                  |         Invocación TS tipada              | HTTPS Tool Calling |
|                  |     (Única Fuente de Verdad)              +--------------> [ Google Gemini ]
|                  v                                           v                (gemini-2.5-flash)
|  +-----------------------------------------------------------------------------+  |
|  |                 CAPA DE CONSULTAS COMPARTIDA (src/lib/queries.ts)           |  |
|  |   KPIs · Series 10s..1d · Perfil Diurno · Incidentes · Brechas · Fechas     |  |
|  +--------------------------------------+--------------------------------------+  |
|                                         | Lectura in-memory (< 4 ms cold start)   |
|                                         v                                         |
|  +-----------------------------------------------------------------------------+  |
|  |          DATOS PRE-INDEXADOS (src/data/availability-clean.json · 655 KB)    |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

| Componente | Ruta / Tecnología | Responsabilidad Arquitectónica | Conector / Protocolo |
| :--- | :--- | :--- | :--- |
| **Interfaz Web (Frontend)** | `src/app/page.tsx`, `src/components/*` (React 19, Tailwind CSS, Recharts) | Renderiza KPIs ejecutivos, serie temporal multi-resolución (`10s` a `1d`) con banda esperada `P25–P75`, perfil diurno, tabla diaria, inspector/zoom de incidentes y el panel del Chatbot Semántico con trazas de herramientas ejecutadas. | Consume `GET /api/metrics` y `POST /api/chat` vía `fetch` HTTPS/JSON. |
| **API de Métricas** | `src/app/api/metrics/route.ts` | Valida parámetros de filtro (`startDate`, `endDate`, `timeSlot`, `dayType`, `resolution`, `severity`, `focusIncidentId`) y retorna el payload analítico sincronizado. | Invocación directa en proceso a `src/lib/queries.ts`. |
| **API de Chat (IA)** | `src/app/api/chat/route.ts` (**Vercel AI SDK**: `ai`, `@ai-sdk/google`, `zod`) | Orquesta el ciclo multi-paso de **Tool Calling** hacia `gemini-2.5-flash` usando esquemas Zod (`tool({ description, inputSchema, execute })` + `stopWhen: stepCountIs(...)`). Protege `GEMINI_API_KEY` exclusivamente en el servidor e incluye un **fallback determinístico local** si no se configura API key. | HTTPS saliente hacia Google Generative AI API + llamada local a `src/lib/queries.ts`. |
| **Capa de Consultas** | `src/lib/queries.ts` (TypeScript puro) | Motor analítico determinístico compartido entre dashboard y chatbot. Calcula agregaciones, comparativas, rankings diarios, ventanas exactas de 10s y diagnósticos de incidentes sin intervención aritmética del LLM. | Lectura síncrona cacheada a nivel de módulo sobre `availability-clean.json`. |
| **Datos Pre-indexados** | `src/data/availability-clean.json` (`655 KB`, solo lectura) | Almacena sin pérdida las **67,141 muestras de 10s** comprimidas en **18 segmentos contiguos**, junto con rollups de `5m` y `1h`, línea base diurna de `5m`, resúmenes diarios, brechas e incidentes pre-auditados. | Generado en build/prep time por `scripts/prepare-data.ts`. |

---

## 3. Pipeline de Datos y Hallazgos Estadísticos Reales (201 CSVs → JSON Pre-indexado)

El script `scripts/prepare-data.ts` (`npm run prepare-data`) procesa los archivos exportados desde **Splunk Observability Cloud / SignalFx** y ejecuta una auditoría forense completa antes de emitir `src/data/availability-clean.json`.

### Ficha Técnica del Dataset Auditado

| Dimensión | Valor Exacto Verificado | Detalle Técnico |
| :--- | :--- | :--- |
| **Fuente de telemetría** | `Splunk Observability Cloud / SignalFx` | Métrica `synthetic_monitoring_visible_stores` (`plot: NOW`) |
| **Archivos CSV escaneados** | **201 archivos CSV** (`4.68 MiB`) | Formato horizontal de SignalFx (metadatos + columnas por timestamp) |
| **Artefactos ignorados** | **201 archivos** en `data/__MACOSX` | Resource forks ocultos de macOS (`._*`) filtrados automáticamente |
| **Archivos duplicados SHA-256** | **4 pares idénticos byte-a-byte** | `(41)==(40)`, `(80)==(79)`, `T160224.727==T160010.761`, `T162838.106==T162528.931` |
| **Zona horaria** | `America/Bogota (GMT-05:00)` | UTC-5 fijo durante todo el año (Colombia no aplica horario de verano) |
| **Frecuencia de muestreo** | **10 segundos** | Resolución nativa preservada al 100% sin submuestreo destructivo |
| **Cobertura temporal** | **11 días calendario** | `2026-02-01 06:11:20 COT` → `2026-02-11 15:00:00 COT` (último día parcial hasta las 15:00) |
| **Celdas crudas leídas** | **69,128 observaciones** | Suma total de columnas temporales en los 201 CSVs |
| **Solapamientos deduplicados** | **1,987 observaciones** (**0 conflictos**) | Bordes de exportación horaria (`:59:40`, `:59:50`, `:00:00`) con coincidencia exacta de valores |
| **Muestras limpias únicas** | **67,141 observaciones de 10s** | Comprimidas en **18 segmentos contiguos** `[startEpochSec, number[]]` (`655 KB` total) |
| **Apagados nocturnos programados** | **10 ventanas nocturnas** | Silenciamiento regular del monitor sintético cada madrugada (`~00:06:30` a `~06:11:20 COT`) |
| **Brechas intradía no planificadas** | **7 brechas** (`507` puntos faltantes) | **99.25% de cobertura activa de telemetría**; incluye **1 hora faltante (`59m 40s`)** el `2026-02-08 19:00:00–19:59:40` justo después de una caída crítica |

### Compresión Sin Pérdida por Segmentos Contiguos (`segments10s`)

En lugar de repetir `67,141` objetos JSON verbosos con strings ISO (lo que superaría `8–12 MB`), `availability-clean.json` codifica cada bloque ininterrumpido de muestreo cada 10 segundos como una tupla `[startEpochSec, [v0, v1, v2, ...]]`. El timestamp exacto de la posición `i` se reconstruye en $O(1)$ mediante:

$$\text{epoch}_i = \text{startEpochSec} + 10 \cdot i$$

Esto reduce el archivo a **`655 KB`**, evita cualquier dependencia de base de datos externa y permite que las funciones Serverless de Vercel lo parseen en **`< 4 ms`** en arranque en frío y en **`< 0.1 ms`** en invocaciones calientes gracias al caché en memoria del módulo.

---

## 4. Ingeniería de Dominio: Por Qué Falla un Umbral Estático y Modelo de Línea Base Dinámica

### El Problema del Ciclo Diurno Comercial

El número de tiendas visibles en Rappi no es una constante plana de infraestructura; refleja la apertura y cierre real de comercios a lo largo del día:

- **`06:11 COT`**: Inicio del monitoreo matutino con **`~0` tiendas** (`37` tiendas visibles el `2026-02-01 06:11:20`).
- **`08:00 COT`**: Rampa temprana de desayuno/supermercados (**`~50,000` tiendas**).
- **`10:00 COT`**: Operación matutina saludable alrededor de **`~1.6M–1.7M` tiendas**.
- **`15:30 – 16:30 COT`**: Meseta máxima del día, alcanzando el récord del periodo de **`6,198,472` tiendas visibles** el viernes **`2026-02-06 16:01:10 COT`**.
- **`22:30 – 00:06 COT`**: Rampa natural de cierre comercial descendiendo hacia **`~1.0M–1.5M` tiendas**.

> **Conclusión clave de dominio:** Observar **`1,600,000` tiendas visibles a las `10:00 AM`** representa un sistema **100% saludable**. Observar esas mismas **`1,600,223` tiendas a las `4:17 PM`** (como ocurrió el martes `2026-02-10`) constituye un **apagón crítico de `-71.7%`** con más de **4.06 millones de tiendas invisibles**.

Un umbral estático (por ejemplo, `alerta si visible < 2,500,000`) fallaría doblemente:
1. Dispararía **falsos positivos diarios** todas las mañanas (`06:11–10:45`) y todas las noches (`22:30–00:06`).
2. Penalizaría erróneamente las mañanas de **domingo**, donde la apertura comercial es orgánicamente más lenta que entre lunes y viernes.

### Nuestra Solución Estadística

1. **Línea Base Esperada por Franja de 5 Minutos y Tipo de Día (`288` slots diarios)**:
   Para cada bloque de 5 minutos del día $s \in \{0, \dots, 287\}$ se calcula la media diaria por fecha y luego se extraen la **mediana global**, la banda intercuartílica **`P25–P75`**, la **mediana de días hábiles (`Lun–Vie`)** y la **mediana de fin de semana (`Sáb–Dom`)**.

2. **Razón de Salud Normalizada ($H(t)$)**:
   Cada observación de 10 segundos en horario comercial activo se evalúa contra la expectativa específica de su hora y tipo de día:

   $$H(t) = \frac{\text{visible}(t)}{\text{expected}_{\text{dayType}}(t)}$$

3. **Detección Dual (Desviación de Base + Caída Normalizada en Ventana Deslizante de 20 min)**:
   Comparando $H(t)$ contra el máximo reciente $H_{\max,[t-20\text{m}, t]}$ se capturan tanto **desplomes súbitos** en plena tarde como **degradaciones sostenidas**, ignorando por completo la pendiente normal de cierre nocturno (`22:30–23:30`) porque durante el cierre tanto $\text{visible}(t)$ como $\text{expected}(t)$ descienden al unísono ($H(t) \approx 1.0$).

---

## 5. Catálogo de Incidentes Operativos Detectados

El motor detecta automáticamente **8 incidentes reales** (`2` críticos, `3` mayores y `3` moderados) durante la ventana comercial activa:

| ID | Fecha (Día) | Ventana (COT) | Duración | Severidad | Valle Mínimo (`trough`) | Esperado en Valle | Caída vs. Base | Caída vs. Pico Previo | Tiendas Perdidas Est. |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: | ---: | ---: | ---: |
| **`inc-8`** | `2026-02-10` (Mar) | `15:25:00 – 16:39:50` | **75.0 min** | 🔴 **Crítico** | **`1,600,223`** (`16:17:50`) | `5,663,542` | **`-71.7%`** | `-71.5%` (desde `5,767,000`) | **`4,063,319`** |
| **`inc-6`** | `2026-02-08` (Dom) | `18:31:30 – 18:40:30` | **9.2 min** | 🔴 **Crítico** | **`2,277,694`** (`18:36:20`) | `4,724,992` | **`-51.8%`** | `-46.7%` (desde `4,271,296`) | **`2,447,298`** |
| **`inc-1`** | `2026-02-02` (Lun) | `09:00:00 – 15:03:10` | **363.3 min** | 🟠 **Mayor** | `430,126` (`09:00:10`) | `721,703` | **`-40.4%`** | `-1.8%` | `291,577` |
| **`inc-3`** | `2026-02-02` (Lun) | `15:31:50 – 22:59:50` | **448.2 min** | 🟠 **Mayor** | `3,651,855` (`19:04:50`) | `5,236,177` | **`-30.3%`** | `-15.9%` (desde `4,554,582`) | `1,584,322` |
| **`inc-5`** | `2026-02-05` (Jue) | `21:09:10 – 21:13:50` | **4.8 min** | 🟠 **Mayor** | `2,980,349` (`21:12:30`) | `4,042,401` | **`-26.3%`** | **`-39.1%`** (desde `4,903,173`) | `1,062,052` |
| **`inc-7`** | `2026-02-08` (Dom) | `18:53:30 – 18:58:20` | **5.0 min** | 🟡 **Moderado** | `3,609,053` (`18:57:40`) | `4,635,664` | **`-22.1%`** | `-8.0%` | `1,026,611` |
| **`inc-2`** | `2026-02-02` (Lun) | `15:15:00 – 15:19:50` | **5.0 min** | 🟡 **Moderado** | `4,507,086` (`15:16:00`) | `5,750,419` | **`-21.6%`** | `-0.2%` | `1,243,333` |
| **`inc-4`** | `2026-02-05` (Jue) | `10:02:00 – 10:06:00` | **4.2 min** | 🟡 **Moderado** | `1,433,779` (`10:02:20`) | `1,725,856` | **`-16.9%`** | `-19.6%` (desde `1,783,098`) | `292,077` |

> **Nota forense sobre el domingo `2026-02-08`:** Tras los incidentes `inc-6` (`18:31–18:40`) e `inc-7` (`18:53–18:58`), la telemetría presenta una **brecha exacta de exportación de `59m 40s` (`19:00:00` a `19:59:40 COT`, 357 muestras ausentes)**, reduciendo la cobertura de telemetría de ese día a `94.44%`.

---

## 6. Capa de Consultas Compartida y Tool Calling con Vercel AI SDK + Gemini

### ¿Por qué Vercel AI SDK (`ai` + `@ai-sdk/google` + `zod`) sobre una Capa de Consultas Compartida?

En `src/app/api/chat/route.ts` utilizamos el **Vercel AI SDK (`https://ai-sdk.dev/`)** junto con el proveedor oficial `@ai-sdk/google` (`gemini-2.5-flash`) y validación de esquemas con **`zod`**:

1. **Contratos de herramientas tipados de extremo a extremo (`tool` + `zod`)**: Cada función analítica expuesta al modelo declara su esquema exacto de entrada con Zod (`fechas YYYY-MM-DD`, `resolución`, `severidad`, `franja horaria`, `ID de incidente`). Si el LLM intenta pasar un parámetro fuera de rango, Zod lo valida antes de tocar la capa de datos.
2. **Orquestación multi-paso automática (`stopWhen: stepCountIs(...)`)**: Para preguntas compuestas (por ejemplo, *"Compara el martes 10 de febrero con el viernes 6 de febrero y dime si hubo brechas de monitoreo cerca de las caídas"*), Gemini puede encadenar múltiples llamadas a herramientas en una sola petición antes de sintetizar la respuesta final.
3. **Separación estricta Cálculo vs. Lenguaje**: `src/lib/queries.ts` ejecuta el 100% de la matemática en TypeScript sobre las 67,141 observaciones. Gemini recibe únicamente estructuras JSON determinísticas ya calculadas y actúa como **analista narrativo**.
4. **Seguridad Server-Side y Resiliencia**: La llave `GEMINI_API_KEY` (también compatible con `GOOGLE_GENERATIVE_AI_API_KEY`) vive únicamente en el servidor de Next.js; jamás llega al bundle del cliente. Además, si el entorno no tiene API key o la cuota externa falla, `/api/chat` conmuta limpiamente a un **modo de respaldo determinístico (`deterministic-fallback`)** que responde consultando la misma capa `src/lib/queries.ts`.

### Catálogo Exacto de Funciones (`src/lib/queries.ts`) y las 8 Herramientas Zod del Chatbot (`src/app/api/chat/route.ts`)

El endpoint `POST /api/chat` configura `generateText` del **Vercel AI SDK** con `createGoogleGenerativeAI`, `temperature: 0.15` y `stopWhen: stepCountIs(5)`, exponiendo **8 herramientas tipadas con Zod** conectadas directamente a `src/lib/queries.ts` (además de `getTimeSeries` y `getDashboardPayload`, usadas por `GET /api/metrics`):

| Herramienta Vercel AI SDK (`tool`) | Función en `src/lib/queries.ts` | Qué Calcula Determinísticamente | Uso en Dashboard y/o Chatbot |
| :--- | :--- | :--- | :--- |
| **`getOverviewMetrics`** | `getOverviewMetrics(filters)` | Muestras analizadas, horas activas, promedio y pico (`6,198,472`), disponibilidad relativa %, cumplimiento SLA (`>= 85%`), cobertura (`99.25%`) y conteo de incidentes. | KPIs superiores del dashboard y resúmenes ejecutivos del chat. |
| **`getIncidents`** | `getIncidents(filters)` | Catálogo filtrable de los **8 incidentes** con timestamps COT, duración, severidad (`critical`, `major`, `moderate`), valle, línea base esperada y tiendas perdidas estimadas. | Lista/inspector de incidentes en UI y diagnóstico de apagones en el chat. |
| **`getDailyBreakdown`** | `getDailyBreakdown(filters)` | Resumen estadístico día por día (`2026-02-01` a `2026-02-11`): promedio, mediana, pico, disponibilidad relativa, SLA, cobertura e incidentes por fecha. | Tabla comparativa diaria y consultas por día calendario. |
| **`comparePeriods`** | `comparePeriods({ periodA, periodB })` | Comparación lado a lado entre dos fechas, rangos, franjas (`morning`, `peak`, `evening`) o tipos de día (`weekday` vs. `weekend`) con deltas porcentuales exactos. | Preguntas comparativas compuestas en el chatbot. |
| **`inspectTimestampWindow`** | `inspectTimestampWindow({ date, timeHHMM, windowMinutes })` | Zoom forense a resolución nativa de **10 segundos** alrededor de cualquier fecha y hora en Colombia (`±15` a `±120` min). | Inspección minuto a minuto / cada 10s durante picos o caídas (`inc-8`, `inc-6`). |
| **`getExtremeRankings`** | `getExtremeRankings({ rankingType, limit })` | Top-N ordenado para `highest_peaks_by_day`, `most_stable_days`, `most_degraded_days`, `worst_hours` y `best_hours`. | Preguntas de ranking ("mejor día", "peor hora operativa", "picos más altos"). |
| **`getTelemetryGapsAndCleaningAudit`** | `getTelemetryGaps(...)` + `getDataset().meta.cleaningAudit` | Auditoría completa de los 201 CSVs (`4` duplicados SHA-256, `1,987` solapamientos con `0` conflictos) y separación entre los `10` silencios nocturnos y las `7` brechas intradía (`59m 40s` el `2026-02-08 19:00`). | Indicadores de calidad de datos en UI y preguntas de higiene/integridad. |
| **`getDiurnalProfile`** | `getDiurnalProfile({ timeSlot })` | Curva horaria esperada de `288` bloques de 5 minutos con mediana, `P25`, `P75` y comparación Día Hábil vs. Fin de Semana. | Gráfico de perfil diurno y consultas sobre estacionalidad intradía. |
| *(Exclusiva UI)* | `getTimeSeries(filters)` & `getDashboardPayload(filters)` | Serie multi-resolución (`10s`, `1m`, `5m`, `15m`, `1h`, `1d`) con bandas `P25–P75` y payload consolidado de `GET /api/metrics`. | Renderizado sincronizado del gráfico principal Recharts y tarjetas del dashboard. |

---

## 7. Instalación y Ejecución Local

### Requisitos Previos
- **Node.js** `>= 18.18.0` (recomendado Node `20 LTS` o `22 LTS`)
- **npm** `>= 9`
- Una API Key de **Google AI Studio (Gemini)**: puedes obtenerla gratis en [https://aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey) *(opcional para levantar la UI gracias al fallback determinístico, recomendada para habilitar el razonamiento multi-herramienta con `gemini-2.5-flash`)*.

### Pasos de Configuración

1. **Instalar dependencias:**
   ```bash
   npm install
   ```

2. **Configurar variables de entorno locales (`.env.local`):**
   Copia la plantilla `.env.example` a `.env.local` y agrega tu clave privada de Gemini:
   ```bash
   cp .env.example .env.local
   ```
   Edita `.env.local`:
   ```env
   # Llave privada en el servidor — NUNCA usar prefijo NEXT_PUBLIC_
   # El servidor acepta GEMINI_API_KEY o la convención de Vercel AI SDK GOOGLE_GENERATIVE_AI_API_KEY
   GEMINI_API_KEY=tu_api_key_real_de_google_ai_studio

   # Opcional: modelo por defecto gemini-2.5-flash (con fallback automático a gemini-2.0-flash)
   GEMINI_MODEL=gemini-2.5-flash
   ```

3. **(Opcional) Re-ejecutar el pipeline de auditoría y limpieza sobre los 201 CSVs:**
   El repositorio ya incluye `src/data/availability-clean.json` (`655 KB`) listo para producción. Si deseas regenerarlo desde `data/*.csv` y verificar la auditoría en consola:
   ```bash
   npm run prepare-data
   ```

4. **Iniciar el servidor de desarrollo:**
   ```bash
   npm run dev
   ```
   Abre [http://localhost:3000](http://localhost:3000) en tu navegador.

5. **Verificar build de producción localmente:**
   ```bash
   npm run build
   npm run start
   ```

---

## 8. Guía Paso a Paso de Despliegue en Vercel

La arquitectura fue diseñada específicamente para desplegarse en **Vercel** sin bases de datos externas ni pasos manuales complejos (`src/data/availability-clean.json` viaja versionado y tipado dentro del proyecto, evitando subir los `4.68 MiB` de CSVs crudos al runtime Serverless).

### Opción A: Despliegue desde Dashboard Web de Vercel (Recomendado)

1. Sube este repositorio a **GitHub** (asegúrate de que `.env.local` **no** esté en Git; `.gitignore` ya lo excluye y `src/data/availability-clean.json` sí está incluido).
2. Ingresa a [https://vercel.com/new](https://vercel.com/new) e importa tu repositorio de GitHub.
3. Verifica la configuración automática de **Next.js**:
   - **Framework Preset:** `Next.js`
   - **Build Command:** `npm run build`
   - **Install Command:** `npm install`
4. En la sección **Environment Variables**, añade:
   - `GEMINI_API_KEY` = `<tu_clave_de_google_ai_studio>` *(marca Production, Preview y Development)*
   - `GEMINI_MODEL` = `gemini-2.5-flash` *(opcional)*
5. Haz clic en **Deploy**. En ~45 segundos tendrás tu URL pública `https://<tu-proyecto>.vercel.app`.

### Opción B: Despliegue desde Terminal con Vercel CLI

```bash
npm i -g vercel
vercel login
vercel link
vercel env add GEMINI_API_KEY production
vercel --prod
```

---

## 9. Preguntas Semánticas de Prueba para el Chatbot

Prueba estas consultas en el panel del **Asistente IA** del dashboard para verificar cómo **Vercel AI SDK + Gemini `2.5-flash`** invoca herramientas de `src/lib/queries.ts` y responde con precisión exacta:

1. **Diagnóstico del peor apagón:**
   > *"¿Cuál fue el incidente más crítico de todo el periodo, a qué hora exacta ocurrió el punto más bajo y cuántas tiendas estimadas dejaron de ser visibles?"*
   *(Verifica: martes `2026-02-10`, `15:25:00–16:39:50 COT`, 75 min, caída de `-71.7%` hasta `1,600,223` tiendas a las `16:17:50`, ~`4,063,319` tiendas fuera de vista).*

2. **Razonamiento contextual sobre estacionalidad diurna:**
   > *"¿Por qué tener 1.6 millones de tiendas visibles a las 10:00 AM es normal, pero tener 1.6 millones a las 4:15 PM del 10 de febrero fue catastrófico?"*
   *(Verifica: contraste entre la línea base esperada de las `10:00` vs. los `5.66M` esperados a las `16:15`).*

3. **Correlación entre incidentes y brechas de telemetría:**
   > *"¿Qué ocurrió el domingo 8 de febrero por la tarde y qué anomalía hubo en la exportación de datos justo después?"*
   *(Verifica: caída crítica `inc-6` de `-51.8%` a las `18:31–18:40`, caída moderada `inc-7` a las `18:53–18:58`, seguida de la brecha sin datos de `59m 40s` entre `19:00:00` y `19:59:40`).*

4. **Ranking y comparación de días:**
   > *"Compara el día más estable del dataset contra el lunes 2 de febrero en términos de disponibilidad relativa, cumplimiento SLA y pico de tiendas."*
   *(Verifica: viernes `2026-02-06` con pico récord de `6,198,472`, disponibilidad `99.9%` y SLA `99.9%` vs. lunes `2026-02-02` con disponibilidad `78.1%`, SLA `4.4%` y 3 incidentes).*

5. **Auditoría e higiene de datos:**
   > *"¿Cuántos archivos CSV crudos se procesaron, qué duplicados o cortes nocturnos encontraron y cuál es el porcentaje real de cobertura activa?"*
   *(Verifica: `201` CSVs, `201` archivos `__MACOSX` ignorados, `4` duplicados SHA-256, `1,987` solapamientos sin conflictos, `67,141` muestras únicas, `10` silencios nocturnos programados, `7` brechas intradía y `99.25%` de cobertura activa).*

---

## 10. Estructura del Repositorio

```text
rappi_makers/
├── data/                                # 201 CSVs crudos de SignalFx (insumo local del pipeline)
├── scripts/
│   └── prepare-data.ts                  # Pipeline determinístico de auditoría, limpieza y baseline
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── chat/route.ts            # POST /api/chat (Vercel AI SDK + Gemini 2.5 Flash + Zod tools)
│   │   │   └── metrics/route.ts         # GET /api/metrics (agregaciones y filtros del dashboard)
│   │   ├── globals.css                  # Estilos globales Tailwind CSS
│   │   ├── layout.tsx                   # Layout raíz de la aplicación
│   │   └── page.tsx                     # Vista principal del Observatory Dashboard + Chatbot
│   ├── components/                      # Componentes visuales (KPIs, gráficos Recharts, tabla, chat)
│   ├── data/
│   │   └── availability-clean.json      # Dataset limpio pre-indexado (655 KB, 18 segmentos 10s)
│   └── lib/
│       ├── queries.ts                   # Capa de Consultas Compartida (Única Fuente de Verdad)
│       └── types.ts                     # Contratos TypeScript de extremo a extremo
├── .env.example                         # Plantilla de variables de entorno (GEMINI_API_KEY)
├── README.md                            # Documentación técnica integral y guía de despliegue
├── PRESENTACION.md                      # Guion de diapositivas, notas de orador y defensa técnica Q&A
└── package.json                         # Dependencias y scripts (prepare-data, dev, build, start)
```
