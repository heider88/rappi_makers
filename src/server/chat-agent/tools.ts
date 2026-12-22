import { tool } from "ai";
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
} from "@/server/query-layer";
import type { ToolExecutionTrace } from "@/types/availability";

/**
 * Builds the 8 Vercel AI SDK Zod-typed tools backed directly by src/server/query-layer.
 */
export function buildQueryTools(traces: ToolExecutionTrace[]) {
  return {
    getOverviewMetrics: tool({
      description:
        "Obtiene los KPIs agregados del valor de la métrica de tiendas visibles (promedio, máximo exacto y su fecha/hora HH:mm:ss COT, mínimo activo, disponibilidad relativa comparando con los otros días similares %, tiempo sobre el 85 % de lo esperado %, cobertura de telemetría % y conteo de caídas anómalas) para todo el dataset o un rango filtrado.",
      inputSchema: z.object({
        startDate: z
          .string()
          .optional()
          .describe("Fecha inicial YYYY-MM-DD (entre 2026-02-01 y 2026-02-11). Omitir para consultar todo el historial."),
        endDate: z
          .string()
          .optional()
          .describe("Fecha final YYYY-MM-DD (entre 2026-02-01 y 2026-02-11). Omitir para consultar todo el historial."),
        timeSlot: z
          .enum(["all", "morning", "peak", "evening"])
          .optional()
          .describe(
            "Franja horaria: all, morning (06-12h), peak (12-18h), evening (18-24h)"
          ),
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
          summary: `${res.observationsCount.toLocaleString("es-CO")} muestras · Máx ${res.peakVisibleStores.toLocaleString("es-CO")} (${res.peakTimestampColombia})`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return {
          ...res,
          metricDisclaimer:
            "Los valores corresponden al valor de la métrica synthetic_monitoring_visible_stores; el CSV no especifica si son tiendas únicas.",
          datasetHasRootCauseColumns: false,
        };
      },
    }),

    getIncidents: tool({
      description:
        "Lista las caídas anómalas detectadas por bloques de 5 minutos comparando con los otros días similares, incluyendo fecha, hora exacta de inicio/fin, valor mínimo exacto de la métrica (troughVisibleStores) y su hora exacta al segundo (troughColombia), duración en minutos, % de caída en bloque de 5 min (maxDropVsBaselinePct), días similares usados en la línea base (peerDaysUsed) y advertencias de baja muestra en fin de semana.",
      inputSchema: z.object({
        startDate: z
          .string()
          .optional()
          .describe("Fecha inicial YYYY-MM-DD (opcional)"),
        endDate: z
          .string()
          .optional()
          .describe("Fecha final YYYY-MM-DD (opcional)"),
        severity: z
          .enum(["all", "critical", "major", "moderate"])
          .optional()
          .describe("Filtrar por severidad de la caída anómala"),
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
          summary: `${list.length} caídas anómalas encontradas${list[0] ? ` (mayor caída 5m: -${list[0].maxDropVsBaselinePct}% el ${list[0].date})` : ""}`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return {
          count: list.length,
          incidents: list,
          rootCauseAvailableInDataset: false,
          rootCauseNote:
            "El dataset solo contiene timestamps y el valor numérico de synthetic_monitoring_visible_stores; no contiene logs ni causas de las caídas anómalas.",
        };
      },
    }),

    getDailyBreakdown: tool({
      description:
        "Devuelve el resumen estadístico día por día (2026-02-01 al 2026-02-11): valor promedio, mediana, máximo y hora del máximo, mínimo activo, disponibilidad relativa comparando con los otros días similares %, tiempo sobre el 85 % de lo esperado %, peor caída 5m %, cobertura de telemetría %, cantidad de caídas anómalas y marca de día parcial (2026-02-11 termina a las 15:00:00 COT).",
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
          summary: `${days.length} días consultados (${days[0]?.date ?? ""} .. ${days[days.length - 1]?.date ?? ""})`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return {
          daysCount: days.length,
          partialDayWarning:
            "2026-02-11 es un día parcial (termina a las 15:00:00 COT); no comparar su promedio bruto con días completos.",
          days,
        };
      },
    }),

    comparePeriods: tool({
      description:
        "Compara exactamente dos periodos, fechas, franjas horarias o tipos de día lado a lado. Advierte automáticamente si alguno incluye el día parcial 2026-02-11.",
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
          summary: `Comparado "${input.labelA}" vs "${input.labelB}" (Δ prom: ${res.comparison.avgMetricValueDeltaPct}%)`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return res;
      },
    }),

    inspectTimestampWindow: tool({
      description:
        "Inspecciona con resolución exacta de 10 segundos una ventana alrededor de una fecha y hora en Colombia (ej. date='2026-02-10', timeHHMM='16:15', windowMinutes=30), devolviendo el valor mínimo y máximo exactos al segundo dentro de esa ventana.",
      inputSchema: z.object({
        date: z.string().describe("Fecha en formato YYYY-MM-DD"),
        timeHHMM: z
          .string()
          .describe("Hora en formato HH:mm o HH:mm:ss (Hora Colombia GMT-5)"),
        windowMinutes: z
          .number()
          .optional()
          .describe(
            "Minutos hacia atrás y adelante (por defecto 15, máx 120)"
          ),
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
        "Obtiene rankings ordenados excluyendo el día parcial 2026-02-11 en comparaciones de días completos: días con valores máximos más altos (highest_peaks_by_day), días completos más estables (most_stable_days), días completos con mayor degradación (most_degraded_days), peores horas (worst_hours) o horas de mayor valor (best_hours).",
      inputSchema: z.object({
        rankingType: z.enum([
          "highest_peaks_by_day",
          "most_stable_days",
          "most_degraded_days",
          "worst_hours",
          "best_hours",
        ]),
        limit: z
          .number()
          .optional()
          .describe("Cantidad de filas en el top (default 5)"),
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
        return {
          rankingType: input.rankingType,
          excludedPartialDaysNote:
            "El día parcial 2026-02-11 (corte 15:00:00 COT) se excluye de rankings de estabilidad/degradación diaria.",
          results: rows,
        };
      },
    }),

    getTelemetryGapsAndCleaningAudit: tool({
      description:
        "Consulta la auditoría de limpieza del dataset (201 CSVs, 4 duplicados exactos eliminados, 69.128 celdas, 1.987 solapes, 0 conflictos, 67.141 muestras únicas) y los huecos de la serie (10 huecos nocturnos recurrentes ~00:06-06:11 y 7 huecos intradía, incluyendo los 59m 40s sin datos del 2026-02-08 19:00).",
      inputSchema: z.object({
        includeRecurringOvernightGaps: z
          .boolean()
          .optional()
          .describe(
            "Si es false, devuelve únicamente los 7 huecos intradía; si es true, incluye también los 10 huecos nocturnos recurrentes."
          ),
        startDate: z.string().optional().describe("Fecha inicial YYYY-MM-DD"),
        endDate: z.string().optional().describe("Fecha final YYYY-MM-DD"),
      }),
      execute: async (input) => {
        const t0 = performance.now();
        const ds = getDataset();
        const gaps = getTelemetryGaps({
          startDate: input.startDate,
          endDate: input.endDate,
          includeScheduledOvernight:
            input.includeRecurringOvernightGaps ?? false,
        });
        traces.push({
          toolName: "getTelemetryGapsAndCleaningAudit",
          args: input,
          summary: `Auditoría (${ds.meta.cleaningAudit.cleanUniqueObservations.toLocaleString("es-CO")} muestras únicas) + ${gaps.length} huecos`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        });
        return {
          cleaningAudit: ds.meta.cleaningAudit,
          gapsReturned: gaps.length,
          gaps,
          causeDisclaimer:
            "El CSV no registra la causa técnica de los huecos nocturnos recurrentes ni de los huecos intradía.",
        };
      },
    }),

    getDiurnalProfile: tool({
      description:
        "Obtiene el perfil horario típico en hora de Colombia (GMT-5) del valor de la métrica de tiendas visibles (mediana, P25, P75 y comparación días hábiles vs fines de semana).",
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
        return {
          slots,
          weekendSampleNote:
            "La muestra contiene solo 3 días de fin de semana (y al evaluar comparando con los otros días similares de fin de semana quedan solo otros 2 días).",
        };
      },
    }),
  };
}
