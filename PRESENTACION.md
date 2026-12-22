# Presentación Técnica y Guía de Defensa — Rappi AI Interns Challenge
## Rappi Store Availability Observatory: Dashboard Analítico + Chatbot Semántico con IA

> **Propósito de este documento:**
> 1. Servir como **guion listo de 10 diapositivas** (puedes pasarlo a Google Slides, Pitch, Keynote o Gamma en 2 minutos) respondiendo explícitamente **qué herramientas de IA usamos, cómo las usamos y por qué tomamos cada decisión**.
> 2. Funcionar como **manual de dominio total y hoja de defensa Q&A** para cumplir al 100% la regla de oro del reto: *"Debes poder explicar todo lo que usas y por qué. Si no entendiste lo que construiste, no cuenta."*

---

## Estructura del Deck (10 Diapositivas + Notas de Orador)

---

### Diapositiva 1 — Portada y Propuesta de Valor
**Título:** Rappi Store Availability Observatory: Observabilidad Confiable con IA Determinística
**Subtítulo:** Prueba Técnica AI Interns — De 201 CSVs crudos de telemetría cada 10s a decisiones operativas sin alucinaciones

**Contenido Visual en Slide:**
- **Problema:** `69,128` celdas crudas en `201` archivos CSV de monitoreo sintético (`synthetic_monitoring_visible_stores`), con ruido de exportación y una variación natural diaria de `0` a `6.20 millones` de tiendas visibles.
- **Solución:** Monolito en **Next.js 15 + React 19 + Vercel AI SDK + Google Gemini (`gemini-2.5-flash`)** donde el Dashboard y el Chatbot Semántico comparten una única **Capa de Consultas Determinística en TypeScript**.
- **Resultado clave:** `67,141` muestras únicas de 10s auditadas sin pérdida (`655 KB`, carga `< 4 ms`), **8 incidentes reales** aislados sin falsas alarmas nocturnas y **0% de alucinación aritmética** en el chat.

**Notas del Orador (30 s):**
> "Hola equipo de Rappi. Construimos el *Store Availability Observatory* partiendo de una premisa de ingeniería: en monitoreo operativo, un dashboard confuso o un chatbot que inventa números es peor que no tener IA. Por eso diseñamos una arquitectura donde la inteligencia artificial interpreta la intención del usuario y redacta hallazgos ejecutivos, pero **jamás calcula números a ojo**: toda cifra proviene del mismo motor determinístico en TypeScript que alimenta los gráficos."

---

### Diapositiva 2 — Primero los Datos: Auditoría Forense de los 201 CSVs
**Título:** Qué Había Realmente en los Datos antes de Escribir una Sola Línea de UI

**Contenido Visual en Slide:**
- **Fuente:** `Splunk Observability Cloud / SignalFx` (`metric: synthetic_monitoring_visible_stores`, `plot: NOW`), muestreo cada **10 segundos** en hora de Colombia (`GMT-0500 / America/Bogota`), del **`1 de feb (06:11:20)` al `11 de feb de 2026 (15:00:00)`** (11 días calendario).
- **5 Hallazgos de Limpieza (`scripts/prepare-data.ts`):**
  1. `201` archivos basura de macOS en `data/__MACOSX` ignorados automáticamente.
  2. **4 archivos CSV duplicados idénticos byte-a-byte (SHA-256)**: `(41)==(40)`, `(80)==(79)`, `T160224==T160010`, `T162838==T162528`.
  3. **1,987 timestamps solapados** en bordes de hora (`:59:40`, `:59:50`, `:00:00`) fusionados con **0 conflictos de valor** → **67,141 observaciones únicas**.
  4. **10 silencios nocturnos programados** (`~00:06:30` a `~06:11:20 COT` cada madrugada) separados de las fallas reales.
  5. **7 brechas intradía no planificadas** (`507` muestras faltantes → **99.25% de cobertura activa**), destacando **1 hora completa sin exportación (`59m 40s`)** el domingo `2026-02-08 19:00:00–19:59:40` justo después de una caída crítica.

**Notas del Orador (45 s):**
> "Antes de diseñar pantallas hicimos una auditoría forense de los 201 CSVs. Si hubiéramos concatenado los archivos ingenuamente, habríamos contado doble 4 archivos clonados y 1,987 puntos superpuestos en los cambios de hora, o habríamos reportado 10 'caídas a cero' cada madrugada cuando en realidad el monitor sintético se apaga programadamente de 12:06 AM a 6:11 AM. Separar problemas de calidad del dato de problemas reales de plataforma fue nuestra primera decisión crítica."

---

### Diapositiva 3 — Ingeniería de Dominio: Por Qué Falla un Umbral Fijo
**Título:** `1.6M` de Tiendas a las 10:00 AM es Saludable; `1.6M` a las 4:15 PM es una Catástrofe

**Contenido Visual en Slide:**
- **Curva Diurna Natural:**
  - `06:11 COT`: `~0` tiendas → `08:00 COT`: `~50k` → **Pico récord: `6,198,472` tiendas (`Vie 2026-02-06 16:01:10`)** → Medianoche: `~1.0M–1.5M`.
- **Falla del umbral estático:** Dispara falsas alarmas todas las mañanas, todas las noches (`22:30–23:30`) y los domingos por apertura comercial tardía.
- **Nuestro Modelo Estadístico:**
  - **Línea Base Esperada Dinámica** cada **5 minutos (`288` slots/día)** diferenciada por **Día Hábil vs. Fin de Semana** (mediana + bandas `P25–P75`).
  - **Razón de Salud Normalizada:**
    $$H(t) = \frac{\text{visible}(t)}{\text{expected}_{\text{dayType}}(t)}$$
  - Detecta desviaciones contra la expectativa horaria y caídas súbitas en ventana móvil de 20 minutos.

**Notas del Orador (45 s):**
> "Este es el corazón analítico del proyecto. La serie tiene una estacionalidad diurna enorme porque los comercios abren y cierran. Con `1.6 millones` de tiendas visibles a las 10 de la mañana el sistema está al 100%, pero el martes 10 de febrero a las 4:17 de la tarde tuvimos `1.6 millones` y eso significó perder más de 4 millones de tiendas respecto a los `5.66 millones` esperados (`-71.7%`). Al normalizar con $H(t) = \text{visible}(t)/\text{expected}(t)$ diferenciando días hábiles de fines de semana, eliminamos todos los falsos positivos de cierre nocturno y aislamos únicamente los 8 incidentes reales."

---

### Diapositiva 4 — Hallazgos Operativos: Los 8 Incidentes Reales Detectados
**Título:** Radiografía Operativa del 1 al 11 de Febrero de 2026

**Contenido Visual en Slide:**
- **8 incidentes operativos reales** (`2` Críticos, `3` Mayores, `3` Moderados):
  - 🔴 **Martes `2026-02-10` (`15:25–16:39`, 75 min — `inc-8`):** El peor apagón del periodo. Caída de **`-71.7%`** hasta **`1,600,223`** tiendas (`~4.06M` de tiendas invisibles en hora pico).
  - 🔴 **Domingo `2026-02-08` (`18:31–18:40`, 9.2 min — `inc-6`):** Desplome súbito de **`-51.8%`** hasta **`2,277,694`** tiendas (`~2.45M` perdidas), seguido de réplica moderada (`18:53`) y **brecha de telemetría de `59m 40s`** a las `19:00`.
  - 🟠 **Lunes `2026-02-02` (`inc-1`, `inc-2`, `inc-3`):** Degradación crónica todo el día (disponibilidad relativa `78.1%`, cumplimiento SLA `4.4%`, caídas de `-40.4%` en mañana y `-30.3%` en tarde-noche).
  - 🟠 **Jueves `2026-02-05` (`21:09–21:13`, 4.8 min — `inc-5`):** Caída brusca nocturna de `-39.1%` desde pico previo (`-26.3%` vs. base).
- **Días ejemplares:** Miércoles `04`, Viernes `06` (pico récord `6.20M`) y Sábado `07` con **`>= 99.7%`** de disponibilidad relativa y **`>= 99.8%`** de SLA.

**Notas del Orador (40 s):**
> "Con la línea base dinámica, la historia operativa de esos 11 días queda clarísima: tuvimos días impecables como el viernes 6 con 6.2 millones de tiendas visibles y 99.9% de SLA, pero tres focos claros de atención para ingeniería: la degradación prolongada del lunes 2 de febrero, la caída doble del domingo 8 seguida de una hora sin datos exportados, y el incidente crítico de 75 minutos del martes 10 de febrero en plena hora pico."

---

### Diapositiva 5 — Arquitectura del Sistema (Vista de Componentes y Conectores)
**Título:** Monolito en Next.js: Dashboard y Chatbot Comparten la Misma Capa de Consultas

**Contenido Visual en Slide:**
- **Frontend (`Interfaz Web`):** Next.js 15 + React 19 + Tailwind + Recharts (KPIs, serie multi-resolución `10s→1d`, curva diurna, zoom de incidentes y chat con trazas de herramientas).
- **API de Métricas (`GET /api/metrics`):** Entrega métricas filtradas vía HTTPS/JSON invocando `src/lib/queries.ts`.
- **API de Chat (`POST /api/chat`):** Construida con **Vercel AI SDK (`ai` + `@ai-sdk/google` + `zod`)** conectada a **Google Gemini (`gemini-2.5-flash`)** en el servidor (`GEMINI_API_KEY` oculta al navegador) + fallback determinístico local.
- **Capa de Consultas (`src/lib/queries.ts`):** Motor TypeScript puro — **Única Fuente de Verdad** para ambos canales.
- **Datos (`src/data/availability-clean.json`):** `655 KB` pre-indexado en 18 segmentos contiguos de 10s, carga `< 4 ms` en Vercel Serverless.

**Notas del Orador (45 s):**
> "Arquitectónicamente elegimos un monolito limpio en Next.js 15. Fíjense en la simetría central: tanto `GET /api/metrics` como `POST /api/chat` convergen en `src/lib/queries.ts`. Eso garantiza coherencia matemática absoluta: si el dashboard muestra que la caída del 10 de febrero fue de `-71.7%` y duró 75 minutos, el chatbot jamás dirá `-70%` ni `una hora más o menos`, porque ambos leen exactamente el mismo resultado de la misma función TypeScript."

---

### Diapositiva 6 — Qué Herramientas de IA Usamos (Desarrollo vs. Ejecución)
**Título:** Herramientas de IA Utilizadas: En Tiempo de Desarrollo y en Tiempo de Ejecución

**Contenido Visual en Slide:**

| Dimensión | Herramienta de IA | Rol Exacto en el Proyecto |
| :--- | :--- | :--- |
| **1. IA en Tiempo de Desarrollo (Dev-Time)** | **OpenCode (Agente de Ingeniería con Orquestación de Subagentes)** | Exploración programática de los 201 CSVs, verificación cruzada de hipótesis estadísticas, scaffolding tipado de Next.js 15 / TypeScript y diseño de componentes UI/UX de observabilidad. |
| **2. Framework de IA en Producción (Runtime SDK)** | **Vercel AI SDK v6 (`ai`, `@ai-sdk/google`, `zod`)** | Definición tipada de herramientas con esquemas **Zod** (`tool({ description, inputSchema, execute })`), bucle automático de ejecución multi-paso (`stopWhen: stepCountIs(...)`) e integración nativa con rutas Serverless de Next.js/Vercel. |
| **3. Modelo Fundacional en Producción (Runtime LLM)** | **Google Gemini (`gemini-2.5-flash`)** | Comprensión semántica de preguntas abiertas en español, selección dinámica de herramientas analíticas y síntesis narrativa fundamentada exclusivamente en los datos devueltos por `src/lib/queries.ts`. |

**Notas del Orador (45 s):**
> "Separamos con total transparencia la IA que usamos para *construir* el sistema de la IA que *vive dentro* del sistema en producción. En desarrollo usamos OpenCode con agentes especializados para acelerar la auditoría de datos y la escritura de código TypeScript, validando cada número con scripts determinísticos. En producción usamos el **Vercel AI SDK** junto con **Zod** y **Google Gemini 2.5 Flash** para ejecutar Tool Calling tipado del lado del servidor."

---

### Diapositiva 7 — Cómo Usamos la IA: Flujo Humano-IA y Control de Calidad
**Título:** Cómo Usamos la IA sin Perder el Control Técnico ni Rigor Matemático

**Contenido Visual en Slide:**
1. **Datos antes que código (EDA determinístico primero):** Usamos agentes para escribir scripts de inspección sobre los 201 CSVs y verificar hashes SHA-256, zonas horarias (`GMT-0500`) y solapamientos antes de diseñar la arquitectura.
2. **Validación humana de hipótesis de dominio:** Detectamos que un detector ingenuo marcaba falsos incidentes a las `23:00` y los domingos por la mañana; rediseñamos la fórmula con **mediana por tipo de día** y **razón de salud normalizada $H(t)$**.
3. **Contrato estricto en Runtime (Patrón *LLM-as-Router & Narrator*):**
   - Usuario pregunta en lenguaje natural → **Vercel AI SDK (`generateText` + `createGoogleGenerativeAI`)** envía la consulta, los filtros activos del dashboard y las **8 herramientas tipadas con Zod** (`getOverviewMetrics`, `getIncidents`, `getDailyBreakdown`, `comparePeriods`, `inspectTimestampWindow`, `getExtremeRankings`, `getTelemetryGapsAndCleaningAudit`, `getDiurnalProfile`) a **Gemini `2.5-flash`** (`temperature: 0.15`, `stopWhen: stepCountIs(5)`).
   - Gemini decide qué herramienta(s) llamar y con qué argumentos → `execute()` corre en **`src/lib/queries.ts`** (TypeScript puro).
   - Gemini recibe el JSON exacto y redacta la explicación citando cifras verificadas.
4. **Trazabilidad visible en la UI:** Cada respuesta del chatbot muestra qué herramientas ejecutó, con qué argumentos y en cuántos milisegundos.

**Notas del Orador (50 s):**
> "¿Cómo usamos la IA de forma responsable? Nunca le pedimos a un agente 'hazme un dashboard' a ciegas, ni le pasamos CSVs crudos al prompt de Gemini en producción. En desarrollo, cada hallazgo sugerido se verificó contra conteos exactos en Node/TypeScript. Y en producción aplicamos el patrón donde el LLM razona sobre el lenguaje y elige herramientas validadas por Zod, mientras TypeScript hace el 100% de la aritmética. Además, mostramos en la interfaz las trazas de cada herramienta invocada para que cualquier ingeniero pueda auditar de dónde salió cada cifra."

---

### Diapositiva 8 — Por Qué Tomamos Cada Decisión Técnica (Trade-offs)
**Título:** Justificación de Decisiones Arquitectónicas (Trade-offs de Ingeniería)

**Contenido Visual en Slide:**

| Decisión Elegida | Alternativa Descartada | Por Qué Ganó Nuestra Decisión |
| :--- | :--- | :--- |
| **Monolito en Next.js 15** | Frontend + Backend Python/FastAPI separados | Cero latencia de red interna, tipos TypeScript compartidos de punta a punta, un solo despliegue atómico en Vercel y **una sola capa de consultas** sin lógica duplicada. |
| **JSON pre-indexado por segmentos (`655 KB`, `< 4 ms`)** | Parsear 201 CSVs (`4.68 MiB`) en runtime o Postgres externo | Sin costo ni latencia de red a BD externa para un dataset histórico inmutable; preserva el 100% de las `67,141` muestras de 10s y cabe en memoria Serverless instantáneamente. |
| **Vercel AI SDK + Zod Tool Calling sobre `queries.ts`** | RAG vectorial / Embeddings o Text-to-SQL libre | RAG destruye agregaciones exactas sobre series numéricas; Text-to-SQL puede inventar filtros o fallar con la curva diurna. Tool Calling tipado con Zod garantiza **cero alucinaciones aritméticas** y ejecución multi-paso segura. |
| **`gemini-2.5-flash` Server-Side + Fallback Local** | Llamar al LLM desde el navegador o depender 100% de red externa | `gemini-2.5-flash` ofrece excelente velocidad/precisión en Tool Calling; mantener `GEMINI_API_KEY` solo en servidor protege credenciales, y el fallback determinístico evita caída total si falla la API externa. |
| **Línea Base Dinámica 5m (Hábil vs. Fin de Semana)** | Umbral estático o media móvil simple | Elimina falsas alarmas en cierres nocturnos (`22:30–23:30`) y domingos por la mañana, detectando con precisión quirúrgica caídas reales como el `-71.7%` del `2026-02-10`. |

**Notas del Orador (1 min):**
> "Cada pieza tecnológica responde a un trade-off concreto. Elegimos un monolito Next.js en vez de microservicios porque desplegar dos servicios para un mismo dominio duplica contratos y latencia sin aportar valor. Elegimos un JSON pre-indexado por segmentos contiguos de `655 KB` en lugar de Postgres o leer 201 CSVs en vivo porque el dataset es de solo lectura y logramos lecturas en menos de 4 milisegundos sin infraestructura externa. Y elegimos **Vercel AI SDK con Zod + Gemini 2.5 Flash sobre funciones TypeScript** en lugar de RAG vectorial porque los embeddings no saben sumar ni comparar curvas diurnas de 67 mil puntos."

---

### Diapositiva 9 — Seguridad, Resiliencia y Experiencia de Usuario (Demo Flow)
**Título:** Seguridad en Producción y Recorrido de Demostración en Vivo

**Contenido Visual en Slide:**
- **Seguridad por diseño:**
  - `GEMINI_API_KEY` confinada exclusivamente a `process.env` en el servidor (`src/app/api/chat/route.ts`), nunca expuesta con `NEXT_PUBLIC_`.
  - Validación estricta de argumentos con **Zod** tanto en herramientas del LLM como en parámetros de API.
  - Dataset abierto en modo **solo lectura** (ningún prompt puede mutar estado ni ejecutar código arbitrario — prevención de Prompt Injection destructivo).
- **Guion sugerido de Demo en Vivo (90 segundos):**
  1. Mostrar vista general de 11 días (`99.25%` cobertura activa, pico `6.20M`, `8` incidentes).
  2. Hacer clic en el incidente crítico **`inc-8` (`2026-02-10 15:25`)** para activar el **Zoom a resolución de 10 segundos** contra la banda esperada `P25–P75`.
  3. Preguntar al Chatbot: *"¿Qué pasó el domingo 8 de febrero por la tarde y por qué falta una hora de datos después?"* y mostrar la traza de herramientas del **Vercel AI SDK**.

**Notas del Orador (40 s):**
> "En seguridad y resiliencia cuidamos tres frentes: la API Key jamás sale del servidor de Vercel; los parámetros que propone el LLM pasan por esquemas estrictos de Zod sobre funciones puras de solo lectura —así que ningún prompt injection puede ejecutar código ni alterar datos—; y si la API externa no está disponible, el sistema responde con un motor determinístico de respaldo."

---

### Diapositiva 10 — Conclusiones y Evolución Futura hacia Producción en Rappi
**Título:** Qué Aprendimos y Cómo Escalaría Esto en Operación Real de Rappi

**Contenido Visual en Slide:**
- **Impacto logrado hoy:**
  - Visibilidad instantánea desde vista macro de 11 días hasta grano fino de **10 segundos**.
  - Detección libre de ruido estacional (**8 incidentes reales**, cero falsas alarmas por cierre comercial nocturno).
  - Chatbot auditable con **Vercel AI SDK + Gemini 2.5 Flash** que combina fluidez en español con exactitud matemática del 100%.
- **Siguientes pasos hacia tiempo real (Streaming Production):**
  1. Conectar ingesta directa por webhook/stream desde **SignalFx / Splunk** hacia una tabla particionada en **ClickHouse / TimescaleDB** manteniendo exactamente la misma interfaz de `src/lib/queries.ts`.
  2. Desagregar la línea base dinámica por **país, ciudad y vertical** (Restaurantes, Turbo, Supermercados, Farmacia) para aislar si una caída de `-71.7%` es global o de un microservicio regional.
  3. Alertamiento proactivo en Slack/PagerDuty cuando $H(t) < 0.80$ durante más de 3 minutos consecutivos (`18` muestras de 10s).

**Notas del Orador (35 s):**
> "Para cerrar: como desacoplamos la Capa de Consultas (`queries.ts`) tanto de la interfaz como del LLM, llevar este prototipo a tiempo real dentro de Rappi no requiere reescribir ni el dashboard ni el chatbot: bastaría cambiar la fuente debajo de `queries.ts` del JSON pre-indexado a TimescaleDB o ClickHouse alimentado por SignalFx, y segmentar la línea base $H(t)$ por país, ciudad y vertical."

---

## Hoja de Defensa Técnica Q&A (Cheat-Sheet para la Entrevista)

> Recuerda la regla de evaluación: ***"Debes poder explicar todo lo que usas y por qué. Si no entendiste lo que construiste, no cuenta."*** Aquí tienes las respuestas exactas a las preguntas más exigentes que puede hacer un ingeniero senior o evaluador.

### 1. "¿Cómo comprimiste 67,141 muestras de 10 segundos en solo `655 KB` sin perder resolución?"
- **Respuesta exacta:** Aprovechamos que el muestreo de SignalFx es regular cada `10 segundos`. En lugar de guardar `67,141` objetos `{"timestamp": "2026-02-01T06:11:20-05:00", "value": 37}` (lo cual ocuparía varios megabytes de llaves repetidas), agrupamos las secuencias ininterrumpidas donde `epoch[i] - epoch[i-1] === 10` en **18 segmentos contiguos** con formato `[startEpochSec, [v0, v1, v2, ...]]`. Para recuperar el timestamp exacto del elemento `i`, basta calcular `startEpochSec + i * 10`. Así conservamos **el 100% de los 67,141 puntos originales** junto con los rollups de `5m` y `1h`, la línea base de `288` slots, brechas e incidentes en apenas `655 KB`.

### 2. "¿Cómo funciona exactamente la fórmula de detección de incidentes en `scripts/prepare-data.ts`?"
- **Respuesta exacta:**
  1. Primero convertimos cada timestamp a hora de Colombia (`UTC-5` fijo) y agrupamos los 11 días en `288` bloques de 5 minutos (`slot5m = floor((HH*60 + mm)/5)`).
  2. Para cada slot calculamos el promedio de cada día y luego la **mediana separada para Días Hábiles (`Lun–Vie`) y Fines de Semana (`Sáb–Dom`)**. Usamos la **mediana** en lugar del promedio para que un día con apagón grave (como el martes 10 de febrero) no arrastre hacia abajo la expectativa normal.
  3. En la ventana comercial activa (`09:00` a `23:00 COT`, siempre que `expected >= 500,000`), calculamos para cada punto de 10s la **Razón de Salud Normalizada**:
     $$H(t) = \frac{\text{visible}(t)}{\text{expected}_{\text{dayType}}(t)}$$
     y mantenemos una ventana deslizante de los últimos **20 minutos (`1,200 s`)** para conocer el máximo reciente de salud $H_{\max}$.
  4. Marcamos un punto como degradado si cae **`>= 20%` por debajo de la línea base esperada**, o si sufre una **caída normalizada súbita `>= 15%`** respecto a $H_{\max}$ estando al menos `12%` bajo la línea base.
  5. Finalmente agrupamos puntos cercanos (separados por `<= 10 min` en la misma fecha), descartamos micro-fluctuaciones menores a **3 minutos (`180 s` / `15` muestras)** para evitar ruido, y clasificamos la severidad:
     - **Crítico (`critical`)**: caída `>= 45%` (`inc-8` con `-71.7%` e `inc-6` con `-51.8%`).
     - **Mayor (`major`)**: caída `>= 26%`, o duración `>= 60 min` con caída `>= 22%` (`inc-1`, `inc-3`, `inc-5`).
     - **Moderado (`moderate`)**: caídas sostenidas entre `16%` y `26%` (`inc-2`, `inc-4`, `inc-7`).

### 3. "¿Por qué usaste Vercel AI SDK (`ai` + `@ai-sdk/google` + `zod`) en lugar de llamar a la REST API cruda de Gemini con `fetch`?"
- **Respuesta exacta:** Tres razones de ingeniería en producción:
  1. **Validación tipada con Zod (`tool({ description, inputSchema, execute })`)**: un solo esquema Zod genera automáticamente el JSON Schema que entiende Gemini *y* valida en tiempo de ejecución los parámetros en TypeScript antes de invocar `src/lib/queries.ts`.
  2. **Ejecución multi-paso declarativa (`stopWhen: stepCountIs(...)`)**: si el usuario hace una pregunta comparativa que requiere consultar primero la lista de incidentes y luego la serie de 10 segundos de dos fechas distintas, el Vercel AI SDK gestiona el bucle `toolCall -> toolResult -> siguiente paso -> respuesta final` limpiamente y nos entrega todos los `steps` para renderizar las trazas de auditoría en la UI.
  3. **Desacoplamiento de proveedor**: si mañana Rappi quisiera cambiar `gemini-2.5-flash` por otro modelo corporativo (OpenAI, Anthropic o Vertex AI), toda la definición de herramientas Zod y la conexión con `src/lib/queries.ts` permanecen intactas cambiando una sola línea del modelo.

### 4. "¿Por qué NO usaste RAG con base de datos vectorial (Pinecone / pgvector) para el chatbot?"
- **Respuesta exacta:** RAG semántico sirve para recuperar fragmentos de texto no estructurado (documentos, manuales, políticas), pero es **antipatrón para series temporales cuantitativas**. Si conviertes 67,141 filas numéricas en chunks de texto y recuperas el `top-k = 5` por similitud coseno, jamás podrás calcular el promedio de una semana, comparar el cumplimiento SLA de 11 días ni medir la duración exacta de un apagón de 75 minutos. En cambio, con **Tool Calling sobre una Capa de Consultas Determinística (`src/lib/queries.ts`)**, TypeScript procesa las 67,141 muestras con precisión exacta en milisegundos y el LLM solo interpreta la pregunta y redacta el análisis.

### 5. "¿Qué pasa con las brechas de datos? ¿Cómo diferenciaste el silencio de madrugada de la hora perdida del 8 de febrero?"
- **Respuesta exacta:** Analizando la distribución de diferencias temporales `diff = curr.epoch - prev.epoch` cuando `diff > 10s`:
  - Encontramos **10 brechas recurrentes de ~6 horas (`diff >= 18,000 s`)** que inician invariablemente alrededor de las `00:06:30 COT` (cuando las tiendas bajan de ~1M) y reanudan a las `06:11:20 COT` cerca de `0` tiendas. Esa periodicidad exacta confirma una ventana programada del job sintético (`overnight_schedule`), por lo que **no** la penalizamos como caída de disponibilidad ni de cobertura.
  - En cambio, encontramos **7 brechas intradía** en pleno horario activo (`507` puntos faltantes en total → `99.25%` de cobertura activa). Seis son micro-cortes de `1.3` a `8.8` minutos cerca de cambios de hora, y una es una **ventana completa de `59m 40s` (`357` muestras)** el domingo `2026-02-08` entre `19:00:00` y `19:59:40 COT` (`missing_export_hour`), justo dos minutos después del incidente `inc-7`. Probablemente ese archivo CSV horario de las 7 PM no se exportó desde SignalFx.

### 6. "¿Qué ocurre en Vercel si mil usuarios consultan `/api/metrics` al mismo tiempo?"
- **Respuesta exacta:** `availability-clean.json` pesa solo `655 KB` y se carga una sola vez por instancia cálida de función Serverless en una variable cacheada a nivel de módulo (`module-scope singleton cache`). El arranque en frío toma `< 4 ms` y las consultas subsecuentes corren en memoria en `< 1 ms` sin conexiones TCP ni bloqueos de pool de base de datos, escalando horizontalmente de forma nativa en Vercel.

---

## Lista de Verificación Final de Entrega (Checklist Oficial)

Antes de enviar el correo de entrega, verifica estos puntos uno por uno:

- [ ] **1. Aplicación desplegada y pública en Vercel:**
  - [ ] La URL `https://<tu-proyecto>.vercel.app` abre sin login requerido.
  - [ ] Variable `GEMINI_API_KEY` configurada en *Vercel → Project Settings → Environment Variables* (y re-desplegada si se agregó después del primer deploy).
  - [ ] El Dashboard carga KPIs, serie temporal, filtros, zoom de incidentes y el Chatbot responde preguntas reales mostrando modo `gemini-tool-calling` y trazas de herramientas.
- [ ] **2. Repositorio público o accesible en GitHub:**
  - [ ] Contiene el código fuente limpio (`src/`, `scripts/prepare-data.ts`, `package.json`, `README.md`, `PRESENTACION.md`).
  - [ ] **Seguridad verificada:** `.env.local` **NO** está subido al repositorio (verificar que ninguna API Key aparezca en el historial de commits).
- [ ] **3. Presentación lista (PDF / Google Slides con acceso de lectura abierto / Link):**
  - [ ] Generada a partir de las 10 diapositivas de este `PRESENTACION.md` explicando claramente **qué herramientas de IA usaste, cómo las usaste y por qué tomaste cada decisión**.
- [ ] **4. Envío del Correo Oficial:**
  - **Para:** `kiara.osorio@rappi.com`, `paula.rojas@rappi.com`
  - **Asunto exacto:** `AI Interns Prueba`
  - **Cuerpo del correo:** Incluir claramente los **3 enlaces verificados**:
    1. Link de la app desplegada en **Vercel**
    2. Link del repositorio en **GitHub**
    3. Link / adjunto de la **Presentación**
