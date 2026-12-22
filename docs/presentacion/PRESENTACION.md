# Presentación Técnica y Guía de Defensa — Rappi AI Interns Challenge
## Rappi Store Availability Observatory: Dashboard Analítico + Chatbot Semántico con IA

> **Propósito de este documento:**
> 1. Servir como **guion listo de 10 diapositivas** (puedes pasarlo a Google Slides, Pitch, Keynote o Gamma en pocos minutos) respondiendo explícitamente **qué herramientas de IA usamos, cómo las usamos y por qué tomamos cada decisión**.
> 2. Funcionar como **manual de dominio total y hoja de defensa Q&A** para cumplir al 100 % la regla de oro del reto: *"Debes poder explicar todo lo que usas y por qué. Si no entendiste lo que construiste, no cuenta."*
>
> **Documentación técnica de respaldo:**
> - Arquitectura de componentes y Vercel AI SDK: [`docs/arquitectura/ARQUITECTURA.md`](../arquitectura/ARQUITECTURA.md)
> - Auditoría forense de los 201 CSV y metodología LODO: [`docs/auditoria-datos/AUDITORIA_DATOS.md`](../auditoria-datos/AUDITORIA_DATOS.md)

---

## Estructura del Deck (10 Diapositivas + Notas de Orador)

---

### Diapositiva 1 — Portada y Propuesta de Valor
**Título:** Rappi Store Availability Observatory: Observabilidad Auditada con IA y Cálculos en Código
**Subtítulo:** Prueba Técnica AI Interns — De 201 CSV crudos cada 10s a exploración multi-resolución y consultas trazables

**Contenido Visual en Slide:**
- **Problema:** `69.128` celdas crudas en `201` archivos CSV (`database/raw/`) de monitoreo sintético (`synthetic_monitoring_visible_stores`), con duplicados de exportación y una variación diaria del **valor de la métrica de tiendas visibles** desde `0` hasta **`6.198.472`** *(el CSV no especifica si la métrica cuenta comercios físicos únicos o chequeos sintéticos agregados)*.
- **Solución:** Monolito modular en **Next.js 15 + React 19 + Vercel AI SDK + Google Gemini (`gemini-3.8-flash`)** donde el Dashboard y el Chatbot Semántico comparten una única **Capa de Consultas Determinística en TypeScript (`src/server/query-layer/`)**.
- **Resultado clave:** `67.141` muestras únicas de 10s auditadas sin pérdida (`database/clean/availability-clean.json`, `657 KB`, carga `< 4 ms`), **8 caídas anómalas** detectadas con línea base **Leave-One-Day-Out (LODO)** y **riesgo reducido: las cifras las calcula el código** (con respaldo explícito **`"Modo local, sin IA"`**).

**Notas del Orador (30 s):**
> "Hola equipo de Rappi. Construimos el *Store Availability Observatory* sobre una premisa clara: en observabilidad operativa, la IA debe ayudarnos a interrogar los datos con rapidez, pero no debe hacer aritmética mental ni inventar causas que no existen en la fuente. Por eso diseñamos un monolito modular donde **riesgo reducido: las cifras las calcula el código** en `src/server/query-layer/`, la misma capa TypeScript que alimenta cada gráfico del dashboard."

---

### Diapositiva 2 — Primero los Datos: Auditoría Forense de los 201 CSV
**Título:** Qué Había Realmente en los Datos antes de Escribir una Sola Línea de UI

**Contenido Visual en Slide:**
- **Fuente:** `Splunk Observability Cloud / SignalFx` (`metric: synthetic_monitoring_visible_stores`, `plot: NOW`), muestreo cada **10 segundos** en hora de Colombia (`GMT-05:00 / America/Bogota`), del **`2026-02-01 (06:11:20 COT)` al `2026-02-11 (15:00:00 COT)`** (11 días calendario; **`2026-02-11` es día parcial** hasta las `15:00:00 COT` y su promedio bruto no debe compararse con días completos).
- **Cifras Exactas de Limpieza (`database/pipeline/prepare-data.ts`):**
  1. **`201` CSV** escaneados y **`4` duplicados exactos** byte-a-byte (SHA-256): `(41)==(40)`, `(80)==(79)`, `T160224==T160010`, `T162838==T162528`.
  2. **`69.128` celdas** leídas, **`1.987` solapes** en bordes horarios fusionados con **`0` conflictos** → **`67.141` muestras únicas**.
  3. **`10` huecos nocturnos recurrentes** (`~00:06–06:11 COT`) y **`7` huecos intradía** (`507` puntos faltantes → `99,25 %` cobertura activa, incluyendo `59m 40s` el `2026-02-08 19:00:00–19:59:40 COT`), reportados descriptivamente **sin asumir su causa**.
  4. **Aclaración semántica:** los CSV muestran únicamente el **valor de la métrica de tiendas visibles**, sin indicar si cuenta tiendas físicas únicas o chequeos sintéticos agregados.

**Notas del Orador (45 s):**
> "Antes de diseñar pantallas auditamos los `201` archivos CSV en `database/raw/`. Encontramos `4` duplicados exactos por SHA-256 y `1.987` solapes horarios con `0` conflictos, consolidando `67.141` muestras únicas de `69.128` celdas. Además documentamos dos límites clave de los datos: primero, que la serie muestra `10` huecos nocturnos recurrentes entre `00:06` y `06:11 COT` y `7` huecos intradía sin indicar su causa; y segundo, que el `2026-02-11` termina a las `15:00:00 COT`, por lo que lo marcamos como día parcial para no distorsionar comparaciones diarias."

---

### Diapositiva 3 — Metodología Estadística: Línea Base Leave-One-Day-Out (LODO)
**Título:** Un Valor de `1.600.000` a las 10:00 AM es Normal; `1.600.223` a las 16:17:50 COT es una Caída Anómala Crítica

**Contenido Visual en Slide:**
- **Curva Diurna del Valor de la Métrica de Tiendas Visibles:**
  - `06:11 COT`: `~0` → `08:00 COT`: `~50.000` → **Valor máximo: `6.198.472` el `2026-02-06 16:01:10 COT`** → Medianoche: descenso gradual antes del hueco nocturno recurrente.
- **Falla del umbral estático:** Dispara falsas alarmas todas las mañanas, todas las noches y en fines de semana.
- **Línea Base LODO (`Leave-One-Day-Out`) en Bloques de 5 Minutos:**
  - Cada día se divide en **`288` bloques de 5 minutos**.
  - Para cada bloque del día $d$, la línea base esperada es la **mediana de ese mismo bloque de 5 minutos en los OTROS días del mismo tipo** (excluyendo el propio día $d$; días hábiles contra otros días hábiles, fines de semana contra otros fines de semana):
    $$B_{\text{LODO}}(d, s) = \text{Mediana}\Big(\big\{\,\mu_{d', s} \;:\; d' \neq d \;\land\; \text{tipoDía}(d') = \text{tipoDía}(d)\,\big\}\Big)$$
  - **Transparencia estadística:** En días hábiles compara contra otros `6` días hábiles (`7` antes de las `15:00 COT`), mientras que en fin de semana advierte explícitamente que solo existen otros **`2` días de fin de semana comparables**.

**Notas del Orador (45 s):**
> "Un umbral fijo no sirve cuando la serie sube desde casi cero al amanecer hasta `6.198.472` a las cuatro de la tarde. Por eso implementamos una línea base *Leave-One-Day-Out* en bloques de 5 minutos: cada bloque de un día se compara contra la mediana de ese mismo bloque en los *otros* días del mismo tipo, excluyendo al propio día evaluado para que una caída prolongada no contamine su propia referencia. Y somos transparentes con el tamaño muestral: entre semana tenemos otros 6 días hábiles, pero en fin de semana solo hay otros 2 días comparables, así que marcamos esa advertencia explícitamente."

---

### Diapositiva 4 — Hallazgos Operativos: Las 8 Caídas Anómalas Detectadas (`inc-1` a `inc-8`)
**Título:** Radiografía Operativa del 1 al 11 de Febrero de 2026

**Contenido Visual en Slide:**
- **8 caídas anómalas detectadas con LODO 5m** (`2` Críticas, `2` Mayores, `4` Moderadas):
  - 🔴 **Martes `2026-02-10` (`15:25:00–16:39:50 COT`, `75 min` — `inc-8`):** La caída anómala más profunda del periodo, llegando a **`-70,1 %`** en bloques de 5 min con un valor mínimo de **`1.600.223` exactamente a las `16:17:50 COT`** (base LODO: `5.762.933`).
  - 🔴 **Domingo `2026-02-08` (`16:00:00–19:00:00 COT`, `180,2 min` — `inc-5`):** Caída anómala de hasta **`-41,9 %` (~ `-42 %`)** en bloques de 5 min (mínimo 10s: **`2.277.694` a las `18:36:20 COT`**), seguida por el hueco intradía `19:00:00–19:59:40 COT` (`59,7 min`) y `inc-6` (`19:59:40–20:24:50 COT`, `-18,8 %`). *(Advertencia: línea base de fin de semana calculada con solo otros `2` días de fin de semana comparables).*
  - 🟠 **Lunes `2026-02-02` (`08:10:00–22:39:50 COT`, `870 min` — `inc-2`):** Caída anómala prolongada casi todo el día (`14,5 h`), hasta **`-30,7 %` (~ `-31 %`)** en bloques de 5 min contra los otros `6` días hábiles (`75,4 %` de disponibilidad relativa diaria).
  - 🟠/🟡 **Otros episodios:** `inc-4` (`2026-02-08 09:00–09:54`, `-16,1 %` 5m / `-39,6 %` 10s), `inc-3` (`2026-02-05 21:10–21:14`, `-20,2 %`), `inc-1` (`2026-02-01 22:05–22:39`, `-18,1 %`) e `inc-7` (`2026-02-09 20:40–20:44`, `-15,0 %`).
- **Días completos más estables:** Miércoles `04`, Viernes `06` (máximo `6.198.472`) y Sábado `07` con **`>= 99,9 %`** de disponibilidad relativa.

**Notas del Orador (40 s):**
> "Con la metodología LODO emergen con nitidez tres episodios principales dentro de las 8 caídas anómalas: el lunes 2 de febrero con una caída anómala prolongada de 870 minutos hasta `-30,7 %`; el domingo 8 de febrero entre las 16:00 y las 19:00 con `-41,9 %` —seguido de casi una hora sin datos exportados y advirtiendo que la base de fin de semana solo cuenta con otros 2 días—; y el martes 10 de febrero con `-70,1 %` en bloques de 5 minutos, tocando `1.600.223` exactamente a las `16:17:50 COT`."

---

### Diapositiva 5 — Arquitectura del Sistema (Vista de Componentes y Conectores)
**Título:** Monolito Modular en Next.js: Dashboard y Chatbot Comparten la Misma Capa de Consultas

**Contenido Visual en Slide:**
- **Frontend (`src/components/<modulo>/`):** Next.js 15 + React 19 + Tailwind + Recharts en carpetas aisladas (`header/`, `architecture-modal/`, `filters/`, `kpis/`, `timeline-chart/`, `analytics-charts/`, `data-explorer/`, `chatbot/`).
- **API de Métricas (`GET /api/metrics` — `src/app/api/metrics/route.ts`):** Entrega métricas filtradas vía HTTPS/JSON invocando `src/server/query-layer/`.
- **API de Chat (`POST /api/chat` — `src/app/api/chat/route.ts`) + `src/server/chat-agent/`:** Construida con **Vercel AI SDK (`ai` + `@ai-sdk/google` + `zod`)** conectada a **Google Gemini (`gemini-3.8-flash`)** en el servidor (`GOOGLE_GENERATIVE_AI_API_KEY` oculta al navegador). Si falta la API key o falla la llamada al LLM, registra un error sanitizado sin exponer secretos y muestra **`"Modo local, sin IA"`**.
- **Capa de Consultas (`src/server/query-layer/`):** Motor TypeScript modular (`dataset-loader.ts`, `time-utils.ts`, `kpis.query.ts`, `timeseries.query.ts`, `incidents.query.ts`) — **Única Fuente de Verdad** para ambos canales.
- **Datos (`database/clean/availability-clean.json`):** `657 KB` pre-indexado en `18` segmentos contiguos de 10s, carga `< 4 ms` en Vercel Serverless (`outputFileTracingIncludes`).

**Notas del Orador (45 s):**
> "Elegimos un monolito modular en Next.js 15 donde tanto `GET /api/metrics` como `POST /api/chat` consultan `src/server/query-layer/`. Si el dashboard muestra que la caída anómala del 10 de febrero llegó a `-70,1 %` en bloques de 5 minutos con mínimo de `1.600.223` a las `16:17:50 COT`, el agente recibe exactamente ese objeto tipado desde TypeScript. Y si el entorno no tiene API key o la red externa falla, el servidor sanitiza el log y la interfaz informa con transparencia `'Modo local, sin IA'`."

---

### Diapositiva 6 — Qué Herramientas de IA Usamos (Desarrollo vs. Ejecución)
**Título:** Herramientas de IA Utilizadas: En Tiempo de Desarrollo y en Tiempo de Ejecución

**Contenido Visual en Slide:**

| Dimensión | Herramienta de IA | Rol Exacto en el Proyecto |
| :--- | :--- | :--- |
| **1. IA en Tiempo de Desarrollo (Dev-Time)** | **OpenCode (Agente de Ingeniería con Orquestación de Subagentes)** | Exploración programática de los `201` CSV en `database/raw/`, verificación estadística de la línea base LODO, arquitectura modular en `src/server/*` y componentes UI aislados en `src/components/*`. |
| **2. Framework de IA en Producción (Runtime SDK)** | **Vercel AI SDK v6 (`ai`, `@ai-sdk/google`, `zod`)** | Definición tipada de herramientas con esquemas **Zod** en `src/server/chat-agent/tools.ts` (`tool({ description, inputSchema, execute })`), bucle multi-paso (`stopWhen: stepCountIs(5)`) e integración nativa con rutas Serverless de Next.js/Vercel. |
| **3. Modelo Fundacional en Producción (Runtime LLM)** | **Google Gemini (`gemini-3.8-flash`)** | Comprensión semántica de preguntas abiertas en español, selección dinámica de herramientas analíticas y síntesis narrativa fundamentada exclusivamente en los resultados devueltos por `src/server/query-layer/`. |

**Notas del Orador (45 s):**
> "Distinguimos claramente la IA que usamos para construir el proyecto de la IA que corre en producción. En desarrollo usamos OpenCode para acelerar la auditoría de los 201 CSV y modularizar la aplicación, verificando cada cifra con código determinístico. En producción usamos **Vercel AI SDK v6** con esquemas **Zod** y **`gemini-3.8-flash`** en `src/server/chat-agent/` para ejecutar Tool Calling multi-paso del lado del servidor."

---

### Diapositiva 7 — Cómo Usamos la IA: Flujo Humano-IA y Control de Calidad
**Título:** Cómo Usamos la IA Manteniendo Rigor Estadístico y Trazabilidad

**Contenido Visual en Slide:**
1. **Datos antes que código (EDA determinístico primero):** Auditamos programáticamente los `201` CSV (`4` duplicados SHA-256, `69.128` celdas, `1.987` solapes, `0` conflictos, `67.141` muestras únicas) antes de diseñar las vistas.
2. **Validación metodológica de dominio:** Implementamos la línea base **Leave-One-Day-Out (LODO)** en bloques de 5 minutos por tipo de día, documentando límites reales del CSV (sin inventar causas de huecos ni afirmar que el valor de la métrica de tiendas visibles equivale a tiendas físicas únicas).
3. **Contrato estricto en Runtime (Patrón *LLM-as-Router & Narrator* — riesgo reducido: las cifras las calcula el código):**
   - Usuario pregunta en lenguaje natural → **`src/server/chat-agent/` (`generateText` + `createGoogleGenerativeAI`)** envía la consulta, los filtros activos (`system-prompt.ts`) y las **8 herramientas Zod** (`tools.ts`: `getOverviewMetrics`, `getIncidents`, `getDailyBreakdown`, `comparePeriods`, `inspectTimestampWindow`, `getExtremeRankings`, `getTelemetryGapsAndCleaningAudit`, `getDiurnalProfile`) a **`gemini-3.8-flash`** (`temperature: 0.1`, `stopWhen: stepCountIs(5)`).
   - Gemini elige qué herramienta(s) invocar → `execute()` corre en **`src/server/query-layer/`** (TypeScript puro).
   - Gemini redacta la respuesta citando únicamente los valores retornados.
4. **Trazabilidad visible en la UI (`src/components/chatbot/`):** Cada respuesta muestra el modo activo (`ai-sdk/google · gemini-3.8-flash` o **`"Modo local, sin IA"`**), las herramientas ejecutadas, sus argumentos y su latencia en ms.

**Notas del Orador (50 s):**
> "¿Cómo controlamos el riesgo al integrar un LLM? Nunca pasamos CSV crudos al prompt ni dejamos que el modelo estime promedios. Con Tool Calling tipado en Zod logramos un riesgo reducido: las cifras las calcula el código en `src/server/query-layer/`, y además exponemos en la interfaz las trazas exactas de cada herramienta ejecutada para que cualquier analista pueda verificar de dónde salió cada número."

---

### Diapositiva 8 — Por Qué Tomamos Cada Decisión Técnica (Trade-offs)
**Título:** Justificación de Decisiones Arquitectónicas (Trade-offs de Ingeniería)

**Contenido Visual en Slide:**

| Decisión Elegida | Alternativa Descartada | Por Qué Ganó Nuestra Decisión |
| :--- | :--- | :--- |
| **Monolito modular en Next.js 15 (`src/server/*`)** | Frontend + Backend Python/FastAPI separados | Cero latencia de red interna, tipos TypeScript compartidos (`src/types/availability.ts`), un solo despliegue en Vercel y **una sola `query-layer`** sin lógica duplicada. |
| **JSON pre-indexado por segmentos (`657 KB`, `< 4 ms`)** | Parsear 201 CSV (`4,68 MiB`) en runtime o Postgres externo | Sin costo ni latencia de red a BD externa para un dataset histórico inmutable; preserva el 100 % de las `67.141` muestras únicas de 10s vía Vercel NFT (`outputFileTracingIncludes`). |
| **Vercel AI SDK + Zod Tool Calling sobre `query-layer`** | RAG vectorial / Embeddings o Text-to-SQL libre | RAG destruye agregaciones exactas sobre series numéricas. Con Tool Calling sobre funciones puras mantenemos **riesgo reducido: las cifras las calcula el código**. |
| **`gemini-3.8-flash` Server-Side + `"Modo local, sin IA"`** | Llamar al LLM desde el navegador o devolver error `500` si falla el LLM | Protege `GOOGLE_GENERATIVE_AI_API_KEY` en servidor, sanitiza cualquier error en logs sin exponer secretos y muestra claramente **`"Modo local, sin IA"`** en la UI cuando opera el motor local. |
| **Línea Base LODO 5m (`Leave-One-Day-Out`)** | Umbral estático o mediana que incluye al propio día | Evita que un día degradado (`2026-02-02` o `2026-02-10`) contamine su propia línea base y explicita cuándo hay pocos días comparables (`2` otros días en fin de semana). |

**Notas del Orador (1 min):**
> "Cada decisión responde a un trade-off medible: monolito modular en Next.js para compartir tipos y `query-layer` sin salto de red; JSON comprimido en 18 segmentos contiguos de `657 KB` para leer `67.141` muestras en menos de 4 milisegundos sin base de datos externa; línea base Leave-One-Day-Out en bloques de 5 minutos para no auto-contaminar la mediana; y `gemini-3.8-flash` en servidor con degradación transparente a `'Modo local, sin IA'` y logs sanitizados."

---

### Diapositiva 9 — Seguridad, Resiliencia y Experiencia de Usuario (Demo Flow)
**Título:** Seguridad en Producción y Recorrido de Demostración en Vivo

**Contenido Visual en Slide:**
- **Seguridad y resiliencia por diseño:**
  - `GOOGLE_GENERATIVE_AI_API_KEY` confinada exclusivamente a `process.env` en el servidor (`src/server/chat-agent/`), nunca expuesta con `NEXT_PUBLIC_`.
  - **Logs sanitizados:** Si falta la API key o falla la llamada al LLM, `sanitizeErrorForServerLog` redacta claves/tokens en el log del servidor sin exponer secretos y la UI muestra claramente **`"Modo local, sin IA"`**.
  - Validación estricta con **Zod** sobre funciones de **solo lectura** en memoria (`database/clean/availability-clean.json`).
- **Guion sugerido de Demo en Vivo (90 segundos):**
  1. Mostrar vista general de 11 días (`99,25 %` cobertura activa, valor máximo `6.198.472`, `8` caídas anómalas, nota de **día parcial** en `2026-02-11`) y abrir el modal de arquitectura.
  2. Hacer clic en la caída anómala crítica **`inc-8` (`2026-02-10 15:25:00–16:39:50 COT`)** para activar el **Zoom a resolución de 10 segundos** hasta el valle `1.600.223` a las `16:17:50 COT` (`-70,1 %` en bloques de 5 min).
  3. Preguntar al Chatbot: *"¿Qué pasó el domingo 8 de febrero por la tarde, qué hueco intradía hubo a las 19:00 y cuántos días comparables usa la base de fin de semana?"* y abrir el inspector de trazas Zod.

**Notas del Orador (40 s):**
> "En seguridad cuidamos tanto el navegador como los logs del servidor: la API key jamás viaja al cliente, cualquier excepción del proveedor pasa por un sanitizador que redacta secretos antes de escribir en consola, y cuando el respaldo local entra en acción la interfaz indica expresamente `'Modo local, sin IA'`."

---

### Diapositiva 10 — Conclusiones y Evolución Futura hacia Producción en Rappi
**Título:** Qué Aprendimos y Cómo Escalaría Esto en Operación Real de Rappi

**Contenido Visual en Slide:**
- **Impacto logrado hoy:**
  - Exploración instantánea desde 11 días hasta resolución nativa de **10 segundos**.
  - Detección LODO auditable (**8 caídas anómalas**, separación explícita de **`10` huecos nocturnos recurrentes** y **`7` huecos intradía**, y advertencias claras en **día parcial** y **fin de semana**).
  - Chatbot con **Vercel AI SDK + `gemini-3.8-flash`** con trazas auditables y **riesgo reducido: las cifras las calcula el código**.
- **Siguientes pasos hacia tiempo real (Streaming Production):**
  1. Conectar ingesta directa desde **SignalFx / Splunk** hacia **ClickHouse / TimescaleDB** conservando intactos los contratos de `src/server/query-layer/` y acumulando múltiples semanas para ampliar la muestra LODO de fines de semana.
  2. Enriquecer la telemetría con metadatos del monitor sintético (aclarando definición exacta de conteo por país, ciudad y vertical, así como bitácoras de mantenimiento para explicar huecos).
  3. Alertamiento automático en Slack/PagerDuty cuando bloques consecutivos de 5 minutos caigan más de `20 %` bajo su línea base LODO multi-semana.

**Notas del Orador (35 s):**
> "Para cerrar: haber desacoplado `src/server/query-layer/` nos permite escalar a producción real en Rappi reemplazando únicamente `dataset-loader.ts` por ClickHouse o TimescaleDB conectado a SignalFx. Con varias semanas históricas además resolveríamos la limitación actual de tener solo otros 2 días de fin de semana en la línea base LODO y podríamos segmentar por país, ciudad y vertical."

---

## Hoja de Defensa Técnica Q&A (Cheat-Sheet para la Entrevista)

> Recuerda la regla de evaluación: ***"Debes poder explicar todo lo que usas y por qué. Si no entendiste lo que construiste, no cuenta."*** Aquí tienes las respuestas exactas a las preguntas más exigentes que puede hacer un evaluador.

### 1. "¿Cómo comprimiste `67.141` muestras únicas de 10 segundos en solo `657 KB` sin perder resolución?"
- **Respuesta exacta:** Aprovechamos que el muestreo de SignalFx es regular cada `10 segundos`. En lugar de guardar `67.141` objetos JSON con timestamps repetidos, `database/pipeline/prepare-data.ts` agrupa las secuencias ininterrumpidas donde `epoch[i] - epoch[i-1] === 10` en **18 segmentos contiguos** `[startEpochSec, [v0, v1, ...]]` dentro de `database/clean/availability-clean.json`. Para recuperar el timestamp exacto del índice `i`, `src/server/query-layer/dataset-loader.ts` calcula `startEpochSec + i * 10` en $O(1)$. Así conservamos el 100 % de las `67.141` muestras únicas junto con rollups, línea base LODO, `17` huecos y `8` caídas anómalas en `657 KB`.

### 2. "¿Cómo funciona exactamente la línea base Leave-One-Day-Out (LODO) y la detección de las 8 caídas anómalas en `database/pipeline/prepare-data.ts`?"
- **Respuesta exacta:**
  1. Convertimos cada timestamp a hora de Colombia (`UTC-5` fijo) y dividimos cada día en **`288` bloques de 5 minutos** (`slot5m = floor((HH*60 + mm)/5)`).
  2. Para cada bloque `slot5m` de un día $d$, calculamos su promedio $\mu_{d,s}$ y construimos la línea base esperada **Leave-One-Day-Out (`LODO`)**: tomamos la **mediana de ese mismo bloque de 5 minutos en los OTROS días del mismo tipo** (`otherDate !== d` y mismo `isWeekend`), excluyendo al propio día $d$. Así un día con caída anómala prolongada (como el lunes `2026-02-02`) no arrastra hacia abajo su propia línea base.
  3. Registramos cuántos días pares comparables existen (`peerDaysUsed`): entre semana hay otros `6` días hábiles (`7` antes de las `15:00 COT`), pero en fin de semana solo existen otros **`2` días de fin de semana comparables**, por lo que marcamos `lowBaselineConfidence: true`.
  4. En la ventana operativa (`08:00` a `22:35 COT` con base LODO `>= 200.000`), marcamos los bloques de 5 minutos cuyo promedio cae `>= 15 %` bajo la base LODO (o con caída puntual 10s `>= 25 %` y caída 5m `>= 10 %`), agrupamos bloques cercanos en la misma fecha (`<= 35 min`) para no fragmentar degradaciones de día completo, exigimos al menos `2` bloques (`10 min`, salvo caída 10s `>= 25 %`) con caída pico 5m `>= 18 %` (o 10s `>= 25 %`) y buscamos dentro del rango el mínimo exacto a resolución de 10 segundos.
  5. Clasificamos severidad en **Crítico** (caída 5m `>= 40 %` o 10s `>= 50 %`: `inc-8` con `-70,1 %` e `inc-5` con `-41,9 %`), **Mayor** (caída 5m `>= 25 %`, 10s `>= 30 %`, o `>= 60 min` con `>= 20 %`: `inc-2` con `-30,7 %` en `870 min` e `inc-4`) y **Moderado** (`inc-1`, `inc-3`, `inc-6`, `inc-7`).

### 3. "¿Qué representa exactamente `synthetic_monitoring_visible_stores` y qué cuidados metodológicos tomaron al reportar cifras?"
- **Respuesta exacta:** Tomamos tres recaudos clave de auditoría de datos:
  1. **Semántica de la métrica:** Nos referimos siempre al **valor de la métrica de tiendas visibles**, aclarando explícitamente que el CSV no especifica si contabiliza comercios físicos únicos o chequeos sintéticos agregados.
  2. **Día parcial (`2026-02-11`):** El miércoles `2026-02-11` termina a las `15:00:00 COT`, antes del pico vespertino; está marcado explícitamente como **día parcial** y nunca comparamos su promedio bruto con el de días completos.
  3. **No asumir causas no presentes en el CSV:** Documentamos los `10` huecos nocturnos recurrentes (`~00:06–06:11 COT`), los `7` huecos intradía y las `8` caídas anómalas sin inventar causas raíz (ni afirmar a qué se deben los huecos), porque los CSV solo contienen timestamps y enteros de la métrica.

### 4. "¿Por qué usaste Vercel AI SDK (`ai` + `@ai-sdk/google` + `zod`) con `gemini-3.8-flash` y qué pasa cuando no hay API key o falla el LLM?"
- **Respuesta exacta:**
  1. **Tool Calling tipado con Zod (`src/server/chat-agent/tools.ts`)**: valida argumentos antes de ejecutar `src/server/query-layer/`, manteniendo un **riesgo reducido: las cifras las calcula el código** en TypeScript y soportando hasta 5 pasos encadenados (`stopWhen: stepCountIs(5)`).
  2. **Manejo seguro de errores y `"Modo local, sin IA"` (`src/server/chat-agent/index.ts` + `fallback-engine.ts`)**: si la API key está ausente o la llamada a `gemini-3.8-flash` falla, el servidor registra un error sanitizado mediante `sanitizeErrorForServerLog` (redactando cualquier clave o token sin exponer secretos) y conmuta al motor determinístico local mientras la UI muestra claramente **`"Modo local, sin IA"`**.

### 5. "¿Por qué NO usaste RAG con base de datos vectorial (Pinecone / pgvector) para el chatbot?"
- **Respuesta exacta:** RAG vectorial sirve para recuperar fragmentos de texto no estructurado, pero es inadecuado para series temporales numéricas: recuperar `top-k` fragmentos por similitud semántica no permite agregar `67.141` muestras únicas ni comparar bloques LODO de 5 minutos. Con Tool Calling sobre `src/server/query-layer/`, TypeScript ejecuta las operaciones exactas en milisegundos y `gemini-3.8-flash` solo enruta la consulta y redacta la respuesta.

### 6. "¿Cómo diferenciaste los `10` huecos nocturnos recurrentes de los `7` huecos intradía y cómo se empaqueta el dataset en Vercel?"
- **Respuesta exacta:**
  - Al inspeccionar todo salto `curr.epoch - prev.epoch > 10s`, los CSV muestran **`10` huecos nocturnos recurrentes** de `~6 horas` (`~00:06` a `~06:11 COT`) y **`7` huecos intradía** (`507` puntos faltantes en horario activo, destacando `gap-11` de `59,7 min` el `2026-02-08 19:00:00–19:59:40 COT`), reportando ambos tipos sin asumir su causa.
  - En Vercel, `outputFileTracingIncludes: { "/api/**/*": ["./database/clean/**/*"] }` en `next.config.mjs` empaqueta solo `database/clean/availability-clean.json` (`657 KB`) excluyendo los `4,68 MiB` de CSV crudos, con carga singleton en memoria en `< 4 ms`.

---

## Lista de Verificación Final de Entrega (Checklist Oficial)

Antes de enviar el correo de entrega, verifica estos puntos uno por uno:

- [ ] **1. Aplicación desplegada y pública en Vercel:**
  - [ ] La URL `https://<tu-proyecto>.vercel.app` abre sin login requerido.
  - [ ] Variable `GOOGLE_GENERATIVE_AI_API_KEY` (y opcionalmente `GEMINI_MODEL=gemini-3.8-flash`) configurada en *Vercel → Project Settings → Environment Variables*.
  - [ ] El Dashboard carga KPIs, serie temporal con línea base LODO, filtros, zoom a 10s de caídas anómalas y el Chatbot responde mostrando `ai-sdk/google · gemini-3.8-flash` (o **`"Modo local, sin IA"`** si se prueba sin clave) y trazas de herramientas.
- [ ] **2. Repositorio público o accesible en GitHub:**
  - [ ] Estructura modular limpia (`docs/`, `database/`, `src/app/`, `src/server/query-layer/`, `src/server/chat-agent/`, `src/components/`, `README.md`).
  - [ ] **Seguridad verificada:** `.env.local` **NO** está subido al repositorio (ninguna API Key en el historial de commits ni en logs).
- [ ] **3. Presentación lista (PDF / Google Slides con acceso de lectura abierto / Link):**
  - [ ] Generada a partir de las 10 diapositivas de `docs/presentacion/PRESENTACION.md` explicando claramente **qué herramientas de IA usaste, cómo las usaste y por qué tomaste cada decisión**.
- [ ] **4. Envío del Correo Oficial:**
  - **Para:** `kiara.osorio@rappi.com`, `paula.rojas@rappi.com`
  - **Asunto exacto:** `AI Interns Prueba`
  - **Cuerpo del correo:** Incluir claramente los **3 enlaces verificados**:
    1. Link de la app desplegada en **Vercel**
    2. Link del repositorio en **GitHub**
    3. Link / adjunto de la **Presentación**
