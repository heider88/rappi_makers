import { NextRequest, NextResponse } from "next/server";
import { generateText, tool, stepCountIs } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import {
  comparePeriods,
  getDailyBreakdown,
  getDataset,
  getDiurnalProfile,
  getExtremeRankings,
  getIncidents,
  getOverviewMetrics,
  getTelemetryGaps,
  inspectTimestampWindow,
} from "@/lib/queries";
import type { DashboardFilters, ToolExecutionTrace } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface IncomingChatRequest {
  messages?: Array<{ role: "user" | "assistant"; content: string }>;
  activeFilters?: DashboardFilters;
}

const SYSTEM_PROMPT_BASE = `Eres el Asistente Analítico de Disponibilidad de Tiendas de Rappi (Rappi Store Availability AI Analyst).
Respondes preguntas operativas y de negocio sobre el monitoreo histórico de disponibilidad de tiendas visibles en Rappi.

CONTEXTO EXACTO DEL DATASET:
- Fuente: 201 archivos CSV de monitoreo sintético (Splunk Observability Cloud / SignalFx), métrica "synthetic_monitoring_visible_stores" (plot "NOW"), limpiados y consolidados en 67,141 observaciones únicas cada 10 segundos sin conflictos.
- Rango temporal: Del domingo 2026-02-01 06:11:20 al miércoles 2026-02-11 15:00:00 (11 días calendario, el 11 de febrero es día parcial hasta las 15:00).
- Zona horaria: Hora estándar de Colombia (GMT-05:00 / America/Bogota).
- Dinámica operativa clave: El conteo de tiendas visibles sigue una curva diurna natural (silencio programado del monitoreo sintético de ~00:06:30 a ~06:11:20 cada noche; rampa matutina desde las 06:11; pico comercial entre las 15:00 y 17:00 con ~5.0M a 6.20M; descenso nocturno por cierre natural de comercios hasta medianoche).
- Por eso, la salud/disponibilidad real (%) se evalúa comparando las tiendas visibles contra la LÍNEA BASE ESPERADA para esa misma hora del día y tipo de día (hábil vs fin de semana), nunca con un umbral estático fijo.
- Nota importante sobre granularidad: El dataset contiene la serie agregada global "synthetic_monitoring_visible_stores" (no desglosa columnas de país, ciudad o ID de tienda individual). Si el usuario pregunta por una tienda o ciudad específica, acláralo con transparencia e informa las métricas globales disponibles.

REGLAS ESTRICTAS:
1. NUNCA inventes cifras, fechas ni porcentajes. SIEMPRE invoca las herramientas (tools) conectadas a la Capa de Consultas en TypeScript antes de responder preguntas cuantitativas.
2. Puedes invocar múltiples herramientas en paralelo o en pasos sucesivos si la pregunta requiere cruzar incidentes, brechas, comparaciones o zoom de 10 segundos.
3. Responde siempre en español claro, ejecutivo y bien estructurado (usa **negritas** para cifras clave y listas con viñetas "-" cuando mejores la lectura).
4. Cita horas exactas en formato Colombia (COT / GMT-5) y cifras formateadas con separadores de miles.`;

function buildQueryTools(traces: ToolExecutionTrace[]) {
  return {
    getOverviewMetrics: tool({
      description:
        "Obtiene los KPIs agregados de disponibilidad (promedio y pico de tiendas visibles, disponibilidad relativa vs curva esperada %, cumplimiento SLA >=85%, cobertura de telemetría %, total de incidentes y peor caída %) para un rango de fechas, franja horaria o tipo de día.",
      inputSchema: z.object({
        startDate: z
          .string()
          .optional()
          .describe("Fecha inicial YYYY-MM-DD (entre 2026-02-01 y 2026-02-11)"),
        endDate: z
          .string()
          .optional()
          .describe("Fecha final YYYY-MM-DD (entre 2026-02-01 y 2026-02-11)"),
        timeSlot: z
          .enum(["all", "morning", "peak", "evening"])
          .optional()
          .describe("Franja horaria: all, morning (06-12h), peak (12-18h), evening (18-24h)"),
        dayType: z
          .enum(["all", "weekday", "weekend"])
          .optional()
          .describe("Tipo de día: all, weekday (Lun-Vie), weekend (Sáb-Dom)"),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const res = getOverviewMetrics(input);
        traces.push({
          toolName: "getOverviewMetrics",
          args: input,
          summary: `${res.observationsCount.toLocaleString("en-US")} muestras · Disp. relativa ${res.relativeAvailabilityPct}% · Pico ${res.peakVisibleStores.toLocaleString("en-US")}`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return res;
      },
    }),

    getIncidents: tool({
      description:
        "Lista los incidentes y caídas anómalas de disponibilidad de tiendas detectados en el historial, incluyendo fecha, hora inicio/fin/valle (COT), duración en minutos, severidad (critical, major, moderate), tiendas visibles en el valle, tiendas perdidas estimadas y % de caída contra línea base y pico previo.",
      inputSchema: z.object({
        startDate: z
          .string()
          .optional()
          .describe("Fecha inicial YYYY-MM-DD"),
        endDate: z
          .string()
          .optional()
          .describe("Fecha final YYYY-MM-DD"),
        severity: z
          .enum(["all", "critical", "major", "moderate"])
          .optional()
          .describe("Filtrar por severidad del incidente"),
        dayType: z
          .enum(["all", "weekday", "weekend"])
          .optional()
          .describe("Filtrar por días entre semana o fin de semana"),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const list = getIncidents(input);
        traces.push({
          toolName: "getIncidents",
          args: input,
          summary: `${list.length} incidentes encontrados${list[0] ? ` (peor caída: -${list[0].maxDropVsBaselinePct}% el ${list[0].date})` : ""}`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return { count: list.length, incidents: list };
      },
    }),

    getDailyBreakdown: tool({
      description:
        "Devuelve el resumen estadístico día por día (del 2026-02-01 al 2026-02-11): promedio, mediana, pico y hora pico, mínimo activo, disponibilidad relativa %, cumplimiento SLA %, peor caída %, cobertura de telemetría % y cantidad de incidentes por día.",
      inputSchema: z.object({
        startDate: z.string().optional().describe("Fecha inicial YYYY-MM-DD"),
        endDate: z.string().optional().describe("Fecha final YYYY-MM-DD"),
        dayType: z
          .enum(["all", "weekday", "weekend"])
          .optional()
          .describe("Filtrar por all, weekday o weekend"),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const days = getDailyBreakdown(input);
        traces.push({
          toolName: "getDailyBreakdown",
          args: input,
          summary: `${days.length} días analizados (${days[0]?.date ?? ""} .. ${days[days.length - 1]?.date ?? ""})`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return { daysCount: days.length, days };
      },
    }),

    comparePeriods: tool({
      description:
        "Compara exactamente dos periodos, fechas, franjas horarias o tipos de día lado a lado (por ejemplo: entre semana vs fin de semana, martes 2026-02-10 vs viernes 2026-02-06, mañana vs tarde).",
      inputSchema: z.object({
        labelA: z.string().describe("Etiqueta descriptiva del Periodo A"),
        startDateA: z.string().optional().describe("YYYY-MM-DD inicio A"),
        endDateA: z.string().optional().describe("YYYY-MM-DD fin A"),
        dayTypeA: z.enum(["all", "weekday", "weekend"]).optional(),
        timeSlotA: z.enum(["all", "morning", "peak", "evening"]).optional(),
        labelB: z.string().describe("Etiqueta descriptiva del Periodo B"),
        startDateB: z.string().optional().describe("YYYY-MM-DD inicio B"),
        endDateB: z.string().optional().describe("YYYY-MM-DD fin B"),
        dayTypeB: z.enum(["all", "weekday", "weekend"]).optional(),
        timeSlotB: z.enum(["all", "morning", "peak", "evening"]).optional(),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const res = comparePeriods({
          periodA: {
            label: input.labelA,
            startDate: input.startDateA,
            endDate: input.endDateA,
            dayType: input.dayTypeA,
            timeSlot: input.timeSlotA,
          },
          periodB: {
            label: input.labelB,
            startDate: input.startDateB,
            endDate: input.endDateB,
            dayType: input.dayTypeB,
            timeSlot: input.timeSlotB,
          },
        });
        traces.push({
          toolName: "comparePeriods",
          args: { labelA: input.labelA, labelB: input.labelB },
          summary: `Comparado "${input.labelA}" vs "${input.labelB}" (Δ prom: ${res.comparison.avgVisibleStoresDeltaPct}%)`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return res;
      },
    }),

    inspectTimestampWindow: tool({
      description:
        "Inspecciona con precisión de 10 segundos una ventana alrededor de una fecha y hora específica en Colombia (ej. date='2026-02-10', timeHHMM='15:50', windowMinutes=20) para ver la evolución exacta minuto a minuto / cada 10s durante un incidente o pico.",
      inputSchema: z.object({
        date: z.string().describe("Fecha en formato YYYY-MM-DD"),
        timeHHMM: z
          .string()
          .describe("Hora en formato HH:mm o HH:mm:ss (Hora Colombia GMT-5)"),
        windowMinutes: z
          .number()
          .optional()
          .describe("Minutos hacia atrás y adelante (por defecto 15, máx 120)"),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const res = inspectTimestampWindow(input);
        traces.push({
          toolName: "inspectTimestampWindow",
          args: input,
          summary:
            "total10sSamplesInWindow" in res
              ? `${res.total10sSamplesInWindow} muestras de 10s inspeccionadas alrededor de ${input.date} ${input.timeHHMM}`
              : `Ventana sin muestras (${input.date} ${input.timeHHMM})`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return res;
      },
    }),

    getExtremeRankings: tool({
      description:
        "Obtiene rankings ordenados: días con picos más altos (highest_peaks_by_day), días más estables (most_stable_days), días con mayor degradación (most_degraded_days), peores horas operativas (worst_hours) o mejores horas pico (best_hours).",
      inputSchema: z.object({
        rankingType: z.enum([
          "highest_peaks_by_day",
          "most_stable_days",
          "most_degraded_days",
          "worst_hours",
          "best_hours",
        ]),
        limit: z.number().optional().describe("Cantidad de filas en el top (default 5)"),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const rows = getExtremeRankings(input);
        traces.push({
          toolName: "getExtremeRankings",
          args: input,
          summary: `Top ${rows.length} calculado para ${input.rankingType}`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return { rankingType: input.rankingType, results: rows };
      },
    }),

    getTelemetryGapsAndCleaningAudit: tool({
      description:
        "Consulta la auditoría de limpieza del dataset (201 CSVs originales, duplicados SHA-256 eliminados, solapamientos horarios fusionados) y las brechas temporales de telemetría (silencios nocturnos programados 00:06-06:11 vs cortes intradía no planificados como la hora faltante del 2026-02-08 19:00).",
      inputSchema: z.object({
        includeScheduledOvernight: z
          .boolean()
          .optional()
          .describe("Si es false, devuelve únicamente las 7 brechas intradía no planificadas"),
        startDate: z.string().optional().describe("Fecha inicial YYYY-MM-DD"),
        endDate: z.string().optional().describe("Fecha final YYYY-MM-DD"),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const ds = getDataset();
        const gaps = getTelemetryGaps({
          startDate: input.startDate,
          endDate: input.endDate,
          includeScheduledOvernight: input.includeScheduledOvernight ?? false,
        });
        traces.push({
          toolName: "getTelemetryGapsAndCleaningAudit",
          args: input,
          summary: `Auditoría (${ds.meta.cleaningAudit.cleanUniqueObservations.toLocaleString("en-US")} pts limpios) + ${gaps.length} brechas`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return {
          cleaningAudit: ds.meta.cleaningAudit,
          gapsReturned: gaps.length,
          gaps,
        };
      },
    }),

    getDiurnalProfile: tool({
      description:
        "Obtiene el perfil horario típico (curva diurna en hora de Colombia) con mediana, percentiles P25/P75 y comparación de promedio entre días hábiles vs fines de semana.",
      inputSchema: z.object({
        timeSlot: z.enum(["all", "morning", "peak", "evening"]).optional(),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const slots = getDiurnalProfile({ timeSlot: input.timeSlot });
        traces.push({
          toolName: "getDiurnalProfile",
          args: input,
          summary: `Perfil diurno calculado (${slots.length} franjas horarias COT)`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return { slots };
      },
    }),
  };
}

/**
 * Deterministic Zero-Hallucination Local Responder when GOOGLE_GENERATIVE_AI_API_KEY / GEMINI_API_KEY
 * is not configured yet in the server environment. Calls the exact same Query Layer functions!
 */
function runDeterministicLocalFallback(
  question: string,
  activeFilters?: DashboardFilters
): { reply: string; toolTraces: ToolExecutionTrace[] } {
  const q = question.toLowerCase();
  const traces: ToolExecutionTrace[] = [];

  // 1. Compare weekday vs weekend
  if (
    q.includes("semana") &&
    (q.includes("fin de semana") || q.includes("fines de semana") || q.includes("compara"))
  ) {
    const t0 = performance.now();
    const cmp = comparePeriods({
      periodA: { label: "Entre semana (Lun-Vie)", dayType: "weekday" },
      periodB: { label: "Fin de semana (Sáb-Dom)", dayType: "weekend" },
    });
    traces.push({
      toolName: "comparePeriods",
      args: { dayTypeA: "weekday", dayTypeB: "weekend" },
      summary: `Comparado Entre semana vs Fin de semana (Δ prom: ${cmp.comparison.avgVisibleStoresDeltaPct}%)`,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    });

    const a = cmp.periodA.kpis;
    const b = cmp.periodB.kpis;
    return {
      toolTraces: traces,
      reply: `### Comparativa: Entre Semana vs. Fin de Semana (Capa de Consultas)\n\n- **Promedio de tiendas visibles:** **${a.avgVisibleStores.toLocaleString("en-US")}** entre semana vs. **${b.avgVisibleStores.toLocaleString("en-US")}** en fin de semana (**${cmp.comparison.avgVisibleStoresDeltaPct > 0 ? "+" : ""}${cmp.comparison.avgVisibleStoresDeltaPct}%**).\n- **Pico máximo alcanzado:** **${a.peakVisibleStores.toLocaleString("en-US")}** (${a.peakTimestampColombia} COT) entre semana vs. **${b.peakVisibleStores.toLocaleString("en-US")}** (${b.peakTimestampColombia} COT) en fin de semana.\n- **Disponibilidad relativa frente a curva esperada:** **${a.relativeAvailabilityPct}%** (SLA: ${a.slaCompliancePct}%) entre semana vs. **${b.relativeAvailabilityPct}%** (SLA: ${b.slaCompliancePct}%) en fin de semana.\n- **Incidentes registrados:** **${a.incidentsTotal}** entre semana (${a.criticalIncidents} crítico) vs. **${b.incidentsTotal}** en fin de semana (${b.criticalIncidents} crítico).\n\n*Nota: Configura \`GOOGLE_GENERATIVE_AI_API_KEY\` en \`.env.local\` para activar respuestas conversacionales abiertas con Vercel AI SDK + Gemini.*`,
    };
  }

  // 2. Specific inquiry about Feb 08 / missing hour / gaps / limpieza
  if (
    q.includes("8 de febrero") ||
    q.includes("08-feb") ||
    q.includes("2026-02-08") ||
    q.includes("brecha") ||
    q.includes("falta") ||
    q.includes("limpieza") ||
    q.includes("duplicado")
  ) {
    const t0 = performance.now();
    const incs = getIncidents({ startDate: "2026-02-08", endDate: "2026-02-08" });
    const gaps = getTelemetryGaps({ includeScheduledOvernight: false });
    const audit = getDataset().meta.cleaningAudit;
    traces.push(
      {
        toolName: "getIncidents",
        args: { startDate: "2026-02-08", endDate: "2026-02-08" },
        summary: `${incs.length} incidentes el 2026-02-08`,
        durationMs: Math.round((performance.now() - t0) * 100) / 100,
      },
      {
        toolName: "getTelemetryGapsAndCleaningAudit",
        args: { includeScheduledOvernight: false },
        summary: `${gaps.length} brechas no planificadas auditadas`,
        durationMs: 0.4,
      }
    );

    const feb8Gap = gaps.find((g) => g.date === "2026-02-08");
    const mainInc = incs[0];
    return {
      toolTraces: traces,
      reply: `### Diagnóstico del Domingo 2026-02-08 y Auditoría de Telemetría\n\n- **Caída crítica vespertina:**${mainInc ? ` Entre **${mainInc.startColombia}** y **${mainInc.endColombia} COT** (${mainInc.durationMinutes} min), las tiendas visibles cayeron **-${mainInc.maxDropVsBaselinePct}%** bajo la línea base esperada de domingo, tocando un valle de **${mainInc.troughVisibleStores.toLocaleString("en-US")}** tiendas (pérdida estimada de **${mainInc.estimatedLostStoresAtTrough.toLocaleString("en-US")}** tiendas visibles).` : " Sin incidentes en el filtro."}\n- **Hora faltante de datos (19:00 a 19:59:40 COT):** ${feb8Gap ? `Exactamente al terminar esa ventana (**${feb8Gap.fromColombia} → ${feb8Gap.toColombia}**), existe una brecha de **${feb8Gap.durationMinutes} minutos** (${feb8Gap.missingPoints} muestras de 10s no exportadas). Al reanudarse a las 19:59:40 el conteo ya estaba en **${feb8Gap.valueAfter.toLocaleString("en-US")}** tiendas.` : ""}\n- **Auditoría global del pipeline (201 CSVs):** Se procesaron **${audit.rawObservationsTotal.toLocaleString("en-US")}** celdas crudas, eliminando **${audit.exactDuplicateFilesRemoved.length}** archivos duplicados SHA-256 y **${audit.overlappingObservationsDeduplicated.toLocaleString("en-US")}** puntos solapados (con **${audit.valueConflictsOnOverlap}** conflictos), obteniendo **${audit.cleanUniqueObservations.toLocaleString("en-US")}** muestras limpias (**${audit.activeTelemetryCoveragePct}%** de cobertura activa).`,
    };
  }

  // 3. Incidents / outages / worst drop
  if (
    q.includes("caída") ||
    q.includes("caida") ||
    q.includes("incidente") ||
    q.includes("outage") ||
    q.includes("grave") ||
    q.includes("crític") ||
    q.includes("critic") ||
    q.includes("10 de febrero") ||
    q.includes("2026-02-10")
  ) {
    const t0 = performance.now();
    const incs = getIncidents(activeFilters);
    traces.push({
      toolName: "getIncidents",
      args: activeFilters ? { ...activeFilters } : {},
      summary: `${incs.length} incidentes evaluados`,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    });

    if (incs.length === 0) {
      return {
        toolTraces: traces,
        reply: "No se detectaron incidentes de disponibilidad en el rango de filtros seleccionado actualmente.",
      };
    }

    const worst = incs[0];
    const topLines = incs
      .slice(0, 4)
      .map(
        (inc, idx) =>
          `${idx + 1}. **[${inc.severity.toUpperCase()}] ${inc.date} (${inc.dayOfWeek}) ${inc.startColombia.slice(11)}–${inc.endColombia.slice(11)} COT** (${inc.durationMinutes} min): caída de **-${inc.maxDropVsBaselinePct}%** vs línea base (valle: **${inc.troughVisibleStores.toLocaleString("en-US")}** tiendas; ~**${inc.estimatedLostStoresAtTrough.toLocaleString("en-US")}** tiendas afectadas).`
      )
      .join("\n");

    return {
      toolTraces: traces,
      reply: `### Análisis de Incidentes y Caídas de Disponibilidad\n\nEl incidente más severo ocurrió el **${worst.date} (${worst.dayOfWeek})** entre **${worst.startColombia.slice(11)}** y **${worst.endColombia.slice(11)} COT** (**${worst.durationMinutes} minutos** de duración), cuando las tiendas visibles se desplomaron **-${worst.maxDropVsBaselinePct}%** respecto a la línea base esperada (**${worst.expectedBaselineAtTrough.toLocaleString("en-US")}** → **${worst.troughVisibleStores.toLocaleString("en-US")}** tiendas visibles en el valle de las ${worst.troughColombia.slice(11)}, equivalente a **${worst.estimatedLostStoresAtTrough.toLocaleString("en-US")}** tiendas fuera de visibilidad).\n\n**Top incidentes en el periodo filtrado (${incs.length} total):**\n${topLines}`,
    };
  }

  // 4. Default / Overview / Best day / Peak
  const t0 = performance.now();
  const kpis = getOverviewMetrics(activeFilters);
  const mostStable = getExtremeRankings({ rankingType: "most_stable_days", limit: 3 });
  const highestPeaks = getExtremeRankings({ rankingType: "highest_peaks_by_day", limit: 3 });
  traces.push(
    {
      toolName: "getOverviewMetrics",
      args: activeFilters ? { ...activeFilters } : {},
      summary: `Disp. relativa ${kpis.relativeAvailabilityPct}% · Pico ${kpis.peakVisibleStores.toLocaleString("en-US")}`,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    },
    {
      toolName: "getExtremeRankings",
      args: { rankingType: "most_stable_days", limit: 3 },
      summary: `Top 3 días más estables y picos máximos calculados`,
      durationMs: 0.5,
    }
  );

  const bestDay = mostStable[0] as { date: string; dayOfWeek: string; slaCompliancePct: number; avgRelativeAvailabilityPct: number };
  const topPeakDay = highestPeaks[0] as { date: string; dayOfWeek: string; peakVisibleStores: number; peakTime: string };

  return {
    toolTraces: traces,
    reply: `### Resumen Ejecutivo de Disponibilidad (${activeFilters?.startDate ?? "2026-02-01"} a ${activeFilters?.endDate ?? "2026-02-11"})\n\n- **Disponibilidad relativa promedio:** **${kpis.relativeAvailabilityPct}%** frente a la curva esperada por hora del día (cumplimiento SLA ≥85%: **${kpis.slaCompliancePct}%**).\n- **Pico máximo registrado:** **${kpis.peakVisibleStores.toLocaleString("en-US")}** tiendas visibles el **${kpis.peakTimestampColombia} COT** (día récord: **${topPeakDay.date} ${topPeakDay.dayOfWeek}** a las ${topPeakDay.peakTime}).\n- **Promedio global monitoreado:** **${kpis.avgVisibleStores.toLocaleString("en-US")}** tiendas visibles a lo largo de **${kpis.observationsCount.toLocaleString("en-US")}** muestras cada 10s (**${kpis.activeHoursMonitored} h** activas, cobertura de telemetría **${kpis.telemetryCoveragePct}%**).\n- **Día más estable:** **${bestDay.date} (${bestDay.dayOfWeek})** con **${bestDay.slaCompliancePct}%** de cumplimiento SLA y **${bestDay.avgRelativeAvailabilityPct}%** de disponibilidad relativa.\n- **Incidentes detectados:** **${kpis.incidentsTotal}** eventos (${kpis.criticalIncidents} críticos, ${kpis.majorIncidents} mayores, ${kpis.moderateIncidents} moderados), con una caída máxima de **-${kpis.worstIncidentDropPct}%**.\n\n*Modo local determinístico activo: define \`GOOGLE_GENERATIVE_AI_API_KEY\` en \`.env.local\` para activar **Vercel AI SDK + Google Gemini Tool Calling**.*`,
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as IncomingChatRequest;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const activeFilters = body.activeFilters;

    const cleanedMessages = rawMessages
      .filter(
        (m) =>
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-12)
      .map((m) => ({
        role: m.role,
        content: m.content.trim(),
      }));

    if (cleanedMessages.length === 0) {
      return NextResponse.json(
        { error: "Debes enviar al menos un mensaje en 'messages'." },
        { status: 400 }
      );
    }

    const lastUserMsg =
      [...cleanedMessages].reverse().find((m) => m.role === "user")?.content ?? "";

    // Server-only API Key (supports AI SDK convention GOOGLE_GENERATIVE_AI_API_KEY or GEMINI_API_KEY)
    const apiKey = (
      process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
      process.env.GEMINI_API_KEY ||
      ""
    ).trim();

    const hasRealKey =
      apiKey.length > 10 &&
      apiKey !== "tu_api_key_de_gemini_aqui" &&
      !apiKey.startsWith("YOUR_");

    if (!hasRealKey) {
      const fallback = runDeterministicLocalFallback(lastUserMsg, activeFilters);
      return NextResponse.json({
        reply: fallback.reply,
        toolTraces: fallback.toolTraces,
        mode: "deterministic-fallback",
        modelUsed: "local-query-engine (set GOOGLE_GENERATIVE_AI_API_KEY for Gemini)",
      });
    }

    // Initialize Vercel AI SDK Google provider with server-side key
    const google = createGoogleGenerativeAI({ apiKey });
    const preferredModel = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
    const candidateModels = Array.from(
      new Set([preferredModel, "gemini-2.5-flash", "gemini-2.0-flash"])
    );

    const filterContextNote = activeFilters
      ? `\n\nFILTROS ACTIVOS ACTUALMENTE EN EL DASHBOARD DEL USUARIO: ${JSON.stringify(activeFilters)}. Si el usuario hace una pregunta general ("estos días", "lo que veo en pantalla"), usa estos filtros; si pregunta por todo el historial o una fecha específica, consulta las fechas correspondientes.`
      : "";

    let lastErr: unknown = null;
    for (const modelId of candidateModels) {
      const toolTraces: ToolExecutionTrace[] = [];
      const tools = buildQueryTools(toolTraces);

      try {
        const result = await generateText({
          model: google(modelId),
          system: SYSTEM_PROMPT_BASE + filterContextNote,
          messages: cleanedMessages,
          tools,
          stopWhen: stepCountIs(5),
          temperature: 0.15,
        });

        const replyText =
          result.text?.trim() ||
          "He consultado la capa de datos pero el modelo no devolvió texto adicional. Intenta reformular la pregunta.";

        return NextResponse.json({
          reply: replyText,
          toolTraces,
          mode: "gemini-tool-calling",
          modelUsed: `ai-sdk/google · ${modelId}`,
        });
      } catch (err) {
        console.warn(`[/api/chat] Model ${modelId} failed, trying next if available:`, err);
        lastErr = err;
      }
    }

    // If external Gemini call fails (e.g., invalid key / rate limit), fall back gracefully so UI never breaks
    console.error("[/api/chat] All Gemini models failed, using deterministic fallback:", lastErr);
    const fallback = runDeterministicLocalFallback(lastUserMsg, activeFilters);
    const errMsg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    return NextResponse.json({
      reply:
        fallback.reply +
        `\n\n*(Nota técnica: La llamada a Gemini devolvió \`${errMsg.slice(0, 140)}\`, por lo que respondió el motor determinístico local sobre la misma Capa de Consultas).*`,
      toolTraces: fallback.toolTraces,
      mode: "deterministic-fallback",
      modelUsed: "fallback-after-api-error",
    });
  } catch (error) {
    console.error("[/api/chat] Fatal Error:", error);
    return NextResponse.json(
      {
        error: "Error procesando la consulta en /api/chat.",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
