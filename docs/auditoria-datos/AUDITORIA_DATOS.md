# Auditoría Forense de Datos y Modelo Estadístico — Telemetría de Tiendas Visibles

Este documento detalla la ingeniería de datos, los hallazgos de higiene de telemetría y la metodología **Leave-One-Day-Out (LODO)** implementada en `database/pipeline/prepare-data.ts` (`npm run prepare-data`) para transformar los **201 archivos CSV originales** (`database/raw/`) en el dataset pre-indexado de producción `database/clean/availability-clean.json` (`657 KB`).

---

## 1. Ficha Técnica, Alcance Semántico e Higiene de los 201 CSV Crudos

Los insumos en `database/raw/` provienen de exportaciones horarias manuales desde **Splunk Observability Cloud / SignalFx** en formato horizontal (una fila de encabezados con metadatos seguidos de columnas por timestamp cada 10 segundos y una fila con enteros del **valor de la métrica de tiendas visibles**).

> **Aclaración semántica obligatoria sobre la métrica:** El archivo CSV reporta el nombre de serie `synthetic_monitoring_visible_stores` (`plot: NOW`), pero **no especifica si el valor de la métrica de tiendas visibles contabiliza comercios físicos únicos o chequeos sintéticos agregados**, ni incluye registros de infraestructura, despliegues o causas de huecos y caídas anómalas. Por rigor analítico, toda la documentación e interfaz se refiere estrictamente al **valor de la métrica de tiendas visibles**.

> **Resumen verificado de limpieza:** **`201` CSV, `4` duplicados exactos, `69.128` celdas, `67.141` muestras únicas, `1.987` solapes, `0` conflictos. `10` huecos nocturnos recurrentes y `7` huecos intradía.**

| Dimensión Auditada | Valor Exacto Verificado | Evidencia / Detalle Técnico |
| :--- | :--- | :--- |
| **Métrica monitoreada** | `synthetic_monitoring_visible_stores` | Serie `plot: NOW` (**valor de la métrica de tiendas visibles**; el CSV no especifica si son tiendas únicas o chequeos sintéticos agregados) |
| **Zona horaria nativa** | `America/Bogota (GMT-05:00)` | `UTC-5` fijo todo el año (Colombia no utiliza horario de verano) |
| **Frecuencia nativa** | **Cada 10 segundos (`10s`)** | Preservada al 100 % sin submuestreo destructivo |
| **Ventana temporal cubierta** | **11 días calendario** | `2026-02-01 06:11:20 COT` → `2026-02-11 15:00:00 COT` *(miércoles `2026-02-11` es **día parcial** hasta las `15:00:00 COT`)* |
| **Archivos CSV válidos leídos** | **`201` archivos CSV** (`4,68 MiB`) | Escaneados y verificados criptográficamente en `database/raw/` (ignorando carpeta residual `__MACOSX` si existe) |
| **Archivos duplicados exactos (SHA-256)** | **`4` duplicados exactos** | Idénticos byte-a-byte detectados mediante hash SHA-256 del buffer binario |
| **Celdas crudas procesadas** | **`69.128` celdas** | Suma de todas las columnas temporales en los `201` archivos CSV |
| **Solapes en bordes horarios** | **`1.987` solapes** | Timestamps repetidos entre exportaciones contiguas (`:59:40`, `:59:50`, `:00:00`) |
| **Conflictos de valor en solapes** | **`0` conflictos** | Coincidencia matemática del 100 % en todos los timestamps repetidos |
| **Muestras limpias únicas** | **`67.141` muestras únicas** | Serie canónica consolidada cada 10s en `database/clean/availability-clean.json` |
| **Segmentos contiguos (`10s`)** | **`18` segmentos ininterrumpidos** | Separados por `17` discontinuidades temporales (`10` huecos nocturnos recurrentes + `7` huecos intradía) |
| **Cobertura activa de telemetría** | **`99,25 %`** | Solo `507` muestras intradía ausentes sobre `67.648` puntos activos esperados |

### Los 4 Archivos Duplicados Exactos (SHA-256)

Durante la descarga manual por lotes desde SignalFx se generaron `4` archivos repetidos byte-a-byte que habrían sesgado promedios y conteos si se concatenaran sin deduplicación:

1. `AVAILABILITY-data (41).csv` == duplicado exacto de `AVAILABILITY-data (40).csv`
2. `AVAILABILITY-data (80).csv` == duplicado exacto de `AVAILABILITY-data (79).csv`
3. `AVAILABILITY-data - 2026-02-11T160224.727.csv` == duplicado exacto de `AVAILABILITY-data - 2026-02-11T160010.761.csv`
4. `AVAILABILITY-data - 2026-02-11T162838.106.csv` == duplicado exacto de `AVAILABILITY-data - 2026-02-11T162528.931.csv`

---

## 2. Compresión Sin Pérdida por Segmentos Contiguos (`segments10s`)

Almacenar `67.141` objetos JSON verbosos con llaves repetidas y fechas ISO superaría `8–12 MB`. Aprovechando que el paso de muestreo dentro de cada bloque continuo es exactamente $\Delta t = 10\text{ s}$, `database/clean/availability-clean.json` codifica la serie de alta resolución en **18 tuplas compactas**:

$$\text{segment}_k = \big[\,\text{startEpochSec}_k,\; [v_0, v_1, v_2, \dots, v_{n_k - 1}]\,\big]$$

El timestamp exacto del índice $i$ se recupera en tiempo constante $O(1)$:

$$\text{epoch}_i = \text{startEpochSec}_k + 10 \cdot i$$

Gracias a esta representación, el archivo completo —incluyendo las `67.141` muestras únicas de 10s, `baseline5m` (`288` bloques), `rollup5m`, `rollup1h`, `daily` (`11` días), `gaps` (`17` huecos) e `incidents` (`8` caídas anómalas)— pesa únicamente **`657 KB`** y carga en memoria en **`< 4 ms`**.

---

## 3. Metodología Estadística: Línea Base Leave-One-Day-Out (LODO) en Bloques de 5 Minutos

### ¿Por qué falla cualquier umbral estático?

El **valor de la métrica de tiendas visibles** (`synthetic_monitoring_visible_stores`) describe una curva intradía pronunciada todos los días:
- **`06:11 COT`**: Reanudación matutina de muestras cerca de **`0`** (`37` el `2026-02-01 06:11:20 COT`).
- **`08:00 COT`**: Rampa temprana (`~50.000` en el valor de la métrica de tiendas visibles).
- **`10:00 COT`**: Operación matutina habitual con el valor de la métrica alrededor de **`1.600.000 – 1.730.000`**.
- **`15:30 – 16:30 COT`**: Franja pico vespertina, registrando el **valor máximo de la métrica de tiendas visibles de `6.198.472` el `2026-02-06 16:01:10 COT`**.
- **`22:30 – 00:06 COT`**: Descenso progresivo nocturno antes del hueco nocturno recurrente (`~00:06–06:11 COT`).

> **Contraste horario clave:** Un **valor de la métrica de tiendas visibles de `1.600.000` a las `10:00 AM`** corresponde al comportamiento normal esperado para esa hora, mientras que registrar un mínimo de **`1.600.223` exactamente a las `16:17:50 COT`** durante la caída anómala del martes `2026-02-10` (`15:25:00–16:39:50 COT`) representa una **caída anómala de `-70,1 %` en bloques de 5 minutos** frente a la línea base esperada (`5.762.933`).

### Formulación Matemática de la Línea Base LODO (`database/pipeline/prepare-data.ts`)

1. **Partición Diaria en 288 Bloques de 5 Minutos**:
   Cada día calendario $d$ en hora de Colombia (`UTC-5`) se divide en `288` bloques de 5 minutos $s \in \{0, \dots, 287\}$:
   $$s(t) = \left\lfloor \frac{60 \cdot \text{HH}_{\text{COT}}(t) + \text{mm}_{\text{COT}}(t)}{5} \right\rfloor$$
   Para cada par $(d, s)$ con muestras disponibles, se calcula el promedio del bloque de 5 minutos $\mu_{d,s}$ junto con su mínimo de 10 segundos $\min_{d,s}$.

2. **Línea Base Leave-One-Day-Out (`LODO`) por Tipo de Día**:
   Para cada bloque $s$ del día $d$, la línea base esperada $B_{\text{LODO}}(d, s)$ es la **mediana de ese mismo bloque de 5 minutos en los OTROS días del mismo tipo**, excluyendo explícitamente al propio día $d$ (días hábiles contra otros días hábiles; fines de semana contra otros fines de semana):
   $$B_{\text{LODO}}(d, s) = \text{Mediana}\Big(\big\{\,\mu_{d', s} \;:\; d' \neq d \;\land\; \text{tipoDía}(d') = \text{tipoDía}(d)\,\big\}\Big)$$
   - **Por qué excluir el propio día $d$ (`Leave-One-Day-Out`)**: Evita que un día con degradación sostenida (como el lunes `2026-02-02`) o una caída anómala profunda (como el martes `2026-02-10`) contamine su propia referencia esperada.
   - **Tamaño muestral de pares (`peerDaysUsed`) y limitación en fin de semana**:
     - Para **días hábiles (`Lun–Vie`)**, cada bloque de la tarde compara contra otros **`6` días hábiles** (o `7` antes de las `15:00 COT`, dado que el miércoles `2026-02-11` llega hasta las `15:00:00 COT`).
     - Para **fines de semana (`Sáb–Dom`)**, el dataset completo solo abarca `3` días de fin de semana (`2026-02-01`, `2026-02-07` y `2026-02-08`), por lo que al excluir el día evaluado **la línea base de fin de semana tiene muy pocos días (solo otros `2` días de fin de semana comparables)**. Todos los registros de fin de semana marcan explícitamente `lowBaselineConfidence: true`.

3. **Detección de Caídas Anómalas en Bloques de 5 Minutos y Valle Exacto a 10 Segundos**:
   En la ventana operativa activa (`08:00` a `22:35 COT` donde $B_{\text{LODO}}(d, s) \ge 200.000$), se calculan para cada bloque de 5 minutos:
   $$\Delta_{5\text{m}}(d, s) = \frac{B_{\text{LODO}}(d, s) - \mu_{d,s}}{B_{\text{LODO}}(d, s)} \times 100\%, \qquad \Delta_{10\text{s}}(d, s) = \frac{B_{\text{LODO}}(d, s) - \min_{d,s}}{B_{\text{LODO}}(d, s)} \times 100\%$$
   - Un bloque de 5 minutos se señala si $\Delta_{5\text{m}} \ge 15\%$ o si presenta un desplome puntual intra-bloque $\Delta_{10\text{s}} \ge 25\%$ con $\Delta_{5\text{m}} \ge 10\%$.
   - Bloques señalados en la misma fecha separados por $\le 35\text{ min}$ (`2.100 s`) se agrupan en un mismo episodio para no fragmentar degradaciones prolongadas como la del lunes `2026-02-02`.
   - Para confirmar una caída anómala se exige al menos `2` bloques (`10 min`, salvo caída puntual $\Delta_{10\text{s}} \ge 25\%$) y una caída pico $\Delta_{5\text{m}} \ge 18\%$ (o $\Delta_{10\text{s}} \ge 25\%$). Dentro de la ventana resultante se identifica a resolución nativa de **10 segundos** el valor mínimo exacto y su segundo exacto.
   - Clasificación de severidad:
     - 🔴 **Crítico (`critical`)**: caída en bloques de 5 min $\ge 40\%$ o caída 10s $\ge 50\%$.
     - 🟠 **Mayor (`major`)**: caída en bloques de 5 min $\ge 25\%$, caída 10s $\ge 30\%$, o duración $\ge 60\text{ min}$ con caída 5m $\ge 20\%$.
     - 🟡 **Moderado (`moderate`)**: caídas anómalas sostenidas restantes que superan el filtro de detección.

---

## 4. Resumen Operativo Diario con Línea Base LODO (11 Días Calendario)

| Fecha | Día | Pares LODO | Ventana COT | Muestras (`10s`) | Cobertura | Promedio Métrica | Valor Máximo (Hora COT) | Disp. Relativa | SLA (`>=85%`) | Peor Caída 5m | Caídas Anómalas |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| `2026-02-01` | Dom† | `2` | `06:11:20 – 23:59:50` | `6.412` | `100,00 %` | `3.022.546` | `5.280.107` (`17:01:00`) | `94,0 %` | `95,3 %` | `-18,1 %` | `1` |
| `2026-02-02` | Lun | `6` | `00:00:00 – 23:59:50` | `6.399` | `99,18 %` | `2.620.567` | `4.554.582` (`15:21:00`) | **`75,4 %`** | **`0,0 %`** | **`-30,7 %`** | **`1`** |
| `2026-02-03` | Mar | `6` | `00:00:00 – 23:59:50` | `6.413` | `99,40 %` | `3.379.388` | `5.708.166` (`15:52:30`) | `96,1 %` | `100,0 %` | `-10,7 %` | `0` |
| `2026-02-04` | Mié | `6` | `00:00:00 – 23:59:50` | `6.451` | `99,98 %` | `3.524.982` | `5.917.626` (`15:43:20`) | `99,9 %` | `100,0 %` | `-2,0 %` | `0` |
| `2026-02-05` | Jue | `6` | `00:00:00 – 23:59:50` | `6.413` | `99,40 %` | `3.663.628` | `6.107.574` (`16:01:10`) | `99,8 %` | `99,4 %` | `-20,2 %` | `1` |
| `2026-02-06` | Vie | `6` | `00:00:00 – 23:59:50` | `6.429` | `99,64 %` | **`3.722.633`** | **`6.198.472`** (`16:01:10`) | **`100,0 %`** | **`100,0 %`** | `-1,4 %` | `0` |
| `2026-02-07` | Sáb† | `2` | `00:00:00 – 23:59:50` | `6.450` | `99,97 %` | `3.480.623` | `5.738.300` (`15:43:10`) | `100,0 %` | `100,0 %` | `0,0 %` | `0` |
| `2026-02-08` | Dom† | `2` | `00:00:00 – 23:59:50` | `6.093` | **`94,44 %`** | `2.741.441` | `4.969.210` (`15:31:10`) | `86,8 %` | `70,8 %` | **`-41,9 %`** | **`3`** |
| `2026-02-09` | Lun | `6` | `00:00:00 – 23:59:50` | `6.432` | `99,69 %` | `3.067.439` | `5.122.526` (`16:44:00`) | `88,3 %` | `97,1 %` | `-16,1 %` | `1` |
| `2026-02-10` | Mar | `6` | `00:00:00 – 23:59:50` | `6.436` | `99,75 %` | `3.209.286` | `5.767.000` (`15:18:40`) | `93,0 %` | `91,2 %` | **`-70,1 %`** | **`1`** |
| `2026-02-11` | **Mié (día parcial)\*** | `7` | `00:00:00 – 15:00:00` | `3.213` | `100,00 %` | `2.462.669`* | `5.710.374` (`14:45:40`) | `100,0 %` | `100,0 %` | `0,0 %` | `0` |

*\*Nota crítica sobre **día parcial** (`2026-02-11`): El miércoles **`2026-02-11`** termina exactamente a las **`15:00:00 COT`** (`3.213` muestras, ausente toda la franja pico de la tarde y noche). Está marcado explícitamente como **`día parcial`** (`isPartialDay: true`) y **su promedio bruto (`2.462.669`) no debe compararse con días completos**.*

*†Advertencia estadística de fin de semana (`2026-02-01`, `2026-02-07`, `2026-02-08`): La línea base LODO de fin de semana cuenta con muy pocos días (**solo otros `2` días de fin de semana comparables**).*

---

## 5. Catálogo Completo de las 8 Caídas Anómalas Detectadas (`inc-1` a `inc-8`)

El detector LODO en bloques de 5 minutos identifica exactamente **8 caídas anómalas** en `database/clean/availability-clean.json` (`2` Críticas, `2` Mayores y `4` Moderadas):

| ID | Fecha (Día) | Pares LODO | Inicio – Fin (COT) | Duración | Severidad | Mínimo 10s de la Métrica (Hora COT) | Base LODO en Valle | Caída Máx. Bloque 5m | Caída Máx. 10s | Diferencia Métrica en Valle | Observación Verificada |
| :--- | :--- | :---: | :--- | ---: | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| **`inc-1`** | `2026-02-01` (Dom) | `2` ⚠️ | `22:05:00 – 22:39:50` | **35,0 min** | 🟡 **Moderado** | `2.223.444` (`22:39:30`) | `2.681.248` | **`-18,1 %`** | `-22,1 %` | `457.804` | Fin de semana (solo otros `2` días comparables). |
| **`inc-2`** | `2026-02-02` (Lun) | `6` | `08:10:00 – 22:39:50` | **870,0 min** | 🟠 **Mayor** | `260.885` (`08:10:00`) | `313.627` | **`-30,7 %`** (~`-31 %`) | `-40,8 %` | `52.742` | Caída anómala prolongada casi todo el día (`14,5 h`) contra los otros `6` días hábiles. |
| **`inc-3`** | `2026-02-05` (Jue) | `6` | `21:10:00 – 21:14:50` | **5,0 min** | 🟡 **Moderado** | `2.980.349` (`21:12:30`) | `4.095.803` | **`-20,2 %`** | `-27,2 %` | `1.115.454` | Caída anómala breve nocturna recuperada en 5 min. |
| **`inc-4`** | `2026-02-08` (Dom) | `2` ⚠️ | `09:00:00 – 09:54:50` | **55,0 min** | 🟠 **Mayor** | `396.432` (`09:00:00`) | `656.356` | **`-16,1 %`** | `-39,6 %` | `259.924` | Mañana de domingo; línea base con solo otros `2` días de fin de semana. |
| **`inc-5`** | `2026-02-08` (Dom) | `2` ⚠️ | `16:00:00 – 19:00:00` | **180,2 min** | 🔴 **Crítico** | **`2.277.694`** (`18:36:20`) | `4.962.683` | **`-41,9 %`** (~`-42 %`) | `-54,1 %` | `2.684.989` | Seguida por hueco intradía `19:00:00–19:59:40` (`gap-11`). Base con solo otros `2` días de fin de semana. |
| **`inc-6`** | `2026-02-08` (Dom) | `2` ⚠️ | `19:59:40 – 20:24:50` | **25,3 min** | 🟡 **Moderado** | `3.699.348` (`20:21:20`) | `4.552.361` | **`-18,8 %`** | `-18,8 %` | `853.013` | Continuación tras el hueco intradía `19:00:00–19:59:40`. Base con solo otros `2` días de fin de semana. |
| **`inc-7`** | `2026-02-09` (Lun) | `6` | `20:40:00 – 20:44:50` | **5,0 min** | 🟡 **Moderado** | `3.504.370` (`20:40:30`) | `4.694.116` | **`-15,0 %`** | `-25,3 %` | `1.189.746` | Caída puntual de 5 min frente a otros `6` días hábiles. |
| **`inc-8`** | `2026-02-10` (Mar) | `6` | `15:25:00 – 16:39:50` | **75,0 min** | 🔴 **Crítico** | **`1.600.223`** (`16:17:50`) | `5.762.933` | **`-70,1 %`** | `-72,2 %` | `4.162.710` | Caída anómala más severa del dataset en hora pico frente a otros `6` días hábiles. |

### Lectura Ejecutiva de los 3 Episodios Principales
1. **Martes `2026-02-10` (`inc-8`, `15:25:00–16:39:50 COT`, `75 min`) — Caída anómala más profunda**: Tras alcanzar un valor de `5.767.000` a las `15:18:40 COT`, el valor de la métrica de tiendas visibles cayó hasta un mínimo de **`1.600.223` exactamente a las `16:17:50 COT`** (**`-70,1 %`** en bloques de 5 min frente a la mediana de los otros `6` días hábiles), recuperándose a las `16:39:50 COT`.
2. **Domingo `2026-02-08` (`inc-5`, `16:00:00–19:00:00 COT`, `180,2 min`) — Caída anómala vespertina seguida de hueco intradía**: El valor de la métrica de tiendas visibles descendió hasta **`-41,9 %` (~ `-42 %`)** en bloques de 5 min, con mínimo a 10s de **`2.277.694` a las `18:36:20 COT`**. Inmediatamente después se registra el hueco intradía `gap-11` (`19:00:00–19:59:40 COT`, `59,7 min` sin datos) y luego `inc-6` (`19:59:40–20:24:50 COT`, `-18,8 %`). **Advertencia estadística:** la línea base de fin de semana tiene muy pocos días (solo otros **`2` días de fin de semana comparables**).
3. **Lunes `2026-02-02` (`inc-2`, `08:10:00–22:39:50 COT`, `870 min`) — Caída anómala prolongada casi todo el día**: Durante `14,5 horas` el valor de la métrica de tiendas visibles permaneció sostenidamente por debajo de la mediana de los otros `6` días hábiles, llegando hasta **`-30,7 %` (~ `-31 %`)** en bloques de 5 min (`75,4 %` de disponibilidad relativa promedio en el día y `0,0 %` de bloques dentro del umbral SLA `>= 85 %`).

---

## 6. Auditoría de Discontinuidades: `10` Huecos Nocturnos Recurrentes y `7` Huecos Intradía

Entre los **18 segmentos contiguos de 10 segundos** existen exactamente **17 huecos sin muestras** ($\Delta t > 10\text{ s}$). Los archivos CSV muestran **`10` huecos nocturnos recurrentes** (`~00:06–06:11 COT`) y **`7` huecos intradía**, **sin asumir su causa**, dado que los CSV exportados contienen únicamente timestamps y valores numéricos sin bitácoras del monitor ni motivo de interrupción.

### A. `10` Huecos Nocturnos Recurrentes (`~00:06–06:11 COT`)
En cada una de las 10 madrugadas contenidas en el rango (`gap-1`, `gap-3`, `gap-5`, `gap-6`, `gap-7`, `gap-9`, `gap-10`, `gap-12`, `gap-15`, `gap-17`), los CSV dejan de registrar muestras alrededor de las **`00:06:20–00:06:30 COT`** *(el `2026-02-05` desde `00:00:00 COT`)* y retoman muestras a las **`06:11:20–06:11:30 COT`** (~`365 min` / ~`6,08 h`). El pipeline registra estos `10` huecos nocturnos recurrentes por separado sin atribuirles una causa no presente en el CSV y sin mezclarlos con caídas anómalas de la franja comercial activa.

### B. Catálogo Exacto de los `7` Huecos Intradía (`507` muestras ausentes)

| Gap ID | Fecha | Ventana Sin Datos (COT) | Duración | Puntos 10s Faltantes | Valor Antes → Después | Clasificación en Dataset | Observación Descriptiva (sin asumir causa) |
| :--- | :--- | :--- | ---: | ---: | :--- | :--- | :--- |
| **`gap-11`** | `2026-02-08` | **`19:00:00 – 19:59:40`** | **`59,7 min`** | **`357`** | `3.749.183 → 3.840.303` | `missing_export_hour` | **Hueco intradía de 59m 40s** inmediatamente posterior a `inc-5` y previo a `inc-6`. Reduce la cobertura activa del `2026-02-08` a `94,44 %`. El CSV no indica la causa del hueco. |
| `gap-2` | `2026-02-02` | `23:00:00 – 23:08:50` | `8,8 min` | `52` | `1.878.499 → 1.479.469` | `intraday_dropout` | Hueco intradía de `8,8 min` a partir de las `23:00:00 COT` (causa no especificada en CSV). |
| `gap-4` | `2026-02-03` | `07:00:00 – 07:06:40` | `6,7 min` | `39` | `18.920 → 31.809` | `intraday_dropout` | Hueco intradía matutino de `6,7 min` a partir de las `07:00:00 COT` (causa no especificada en CSV). |
| `gap-8` | `2026-02-06` | `08:00:00 – 08:04:00` | `4,0 min` | `23` | `49.512 → 237.035` | `intraday_dropout` | Hueco intradía matutino de `4,0 min` a partir de las `08:00:00 COT` (causa no especificada en CSV). |
| `gap-16` | `2026-02-10` | `08:00:00 – 08:02:50` | `2,8 min` | `16` | `48.910 → 172.862` | `intraday_dropout` | Hueco intradía matutino de `2,8 min` a partir de las `08:00:00 COT` (causa no especificada en CSV). |
| `gap-13` | `2026-02-09` | `08:00:00 – 08:02:20` | `2,3 min` | `13` | `51.211 → 145.092` | `intraday_dropout` | Hueco intradía matutino de `2,3 min` a partir de las `08:00:00 COT` (causa no especificada en CSV). |
| `gap-14` | `2026-02-09` | `19:00:00 – 19:01:20` | `1,3 min` | `7` | `4.644.964 → 4.665.047` | `intraday_dropout` | Hueco intradía vespertino de `1,3 min` a partir de las `19:00:00 COT` (causa no especificada en CSV). |
