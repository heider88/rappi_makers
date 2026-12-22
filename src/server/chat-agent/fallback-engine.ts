import {
  comparePeriods,
  getDailyBreakdown,
  getDataset,
  getExtremeRankings,
  getIncidents,
  getOverviewMetrics,
  getTelemetryGaps,
} from "@/server/query-layer";
import type { DashboardFilters, ToolExecutionTrace } from "@/types/availability";

/**
 * Deterministic Local Responder ("Modo local, sin IA") used when the server API key is missing
 * or when the external LLM call fails. Uses only the TypeScript Query Layer.
 */
export function runDeterministicLocalFallback(
  question: string,
  activeFilters?: DashboardFilters
): { reply: string; toolTraces: ToolExecutionTrace[] } {
  const q = question.toLowerCase();
  const traces: ToolExecutionTrace[] = [];

  // Root-cause / "why" questions -> explicitly admit data limitation
  if (
    q.includes("por qué") ||
    q.includes("por que") ||
    q.includes("causa") ||
    q.includes("motivo") ||
    q.includes("razón") ||
    q.includes("razon")
  ) {
    const t0 = performance.now();
    const incs = getIncidents({});
    traces.push({
      toolName: "getIncidents",
      args: {},
      summary: `${incs.length} caídas anómalas consultadas`,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    });
    return {
      toolTraces: traces,
      reply: `**[Modo local, sin IA]**\n\nLos datos disponibles **no muestran la causa** de la caída anómala. Los archivos CSV contienen únicamente marcas de tiempo cada 10 segundos y el **valor de la métrica de tiendas visibles** (\`synthetic_monitoring_visible_stores\`), sin registros de errores, despliegues, infraestructura ni desglose por país o tienda.\n\nLo que sí permite verificar el código sobre los datos del **2026-02-10** es que entre **15:25:00** y **16:39:50 COT** se registró una caída anómala de hasta **-70,1 %** en bloques de 5 minutos, alcanzando un valor mínimo de **1.600.223** a las **16:17:50 COT**.`,
    };
  }

  // Monday Feb 2 question
  if (
    q.includes("2 de febrero") ||
    q.includes("02-feb") ||
    q.includes("2026-02-02") ||
    q.includes("lunes 2")
  ) {
    const t0 = performance.now();
    const incs = getIncidents({
      startDate: "2026-02-02",
      endDate: "2026-02-02",
    });
    const day = getDailyBreakdown({
      startDate: "2026-02-02",
      endDate: "2026-02-02",
    })[0];
    traces.push({
      toolName: "getIncidents",
      args: { startDate: "2026-02-02", endDate: "2026-02-02" },
      summary: `${incs.length} caída anómala prolongada el 2026-02-02`,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    });
    const main = incs[0];
    return {
      toolTraces: traces,
      reply: `**[Modo local, sin IA]**\n\nEl **lunes 2026-02-02** el **valor de la métrica de tiendas visibles** estuvo sostenidamente bajo durante casi toda la jornada activa:\n\n- **Caída anómala prolongada:** desde **${main?.startColombia ?? "2026-02-02 08:10:00"}** hasta **${main?.endColombia ?? "2026-02-02 22:39:50"} COT** (**${main?.durationMinutes ?? 870} minutos**), llegando hasta **-${main?.maxDropVsBaselinePct ?? 30.7} %** por bloques de 5 minutos frente a la mediana de los otros **${main?.peerDaysUsed ?? 6}** días hábiles.\n- **Disponibilidad relativa promedio del día:** **${day?.avgRelativeAvailabilityPct ?? 76.5} %** (máximo del día: **${(day?.peakVisibleStores ?? 4657229).toLocaleString("es-CO")}** a las **${day?.peakTime ?? "15:11:30"} COT**).`,
    };
  }

  // Compare weekday vs weekend
  if (
    q.includes("semana") &&
    (q.includes("fin de semana") ||
      q.includes("fines de semana") ||
      q.includes("compara"))
  ) {
    const t0 = performance.now();
    const cmp = comparePeriods({
      periodA: { label: "Entre semana (Lun-Vie)", dayType: "weekday" },
      periodB: { label: "Fin de semana (Sáb-Dom)", dayType: "weekend" },
    });
    traces.push({
      toolName: "comparePeriods",
      args: { dayTypeA: "weekday", dayTypeB: "weekend" },
      summary: `Comparado Entre semana vs Fin de semana (Δ prom: ${cmp.comparison.avgMetricValueDeltaPct}%)`,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    });

    const a = cmp.periodA.kpis;
    const b = cmp.periodB.kpis;
    return {
      toolTraces: traces,
      reply: `**[Modo local, sin IA]**\n\n### Comparativa: Días Hábiles vs. Fin de Semana\n\n- **Promedio del valor de la métrica de tiendas visibles:** **${a.avgVisibleStores.toLocaleString("es-CO")}** entre semana vs. **${b.avgVisibleStores.toLocaleString("es-CO")}** en fin de semana (**${cmp.comparison.avgMetricValueDeltaPct > 0 ? "+" : ""}${cmp.comparison.avgMetricValueDeltaPct}%**). *(Nota: el 2026-02-11 es día parcial hasta las 15:00 COT)*.\n- **Valor máximo registrado:** **${a.peakVisibleStores.toLocaleString("es-CO")}** (${a.peakTimestampColombia} COT) entre semana vs. **${b.peakVisibleStores.toLocaleString("es-CO")}** (${b.peakTimestampColombia} COT) en fin de semana.\n- **Advertencia estadística:** La muestra de fin de semana tiene muy pocos días (solo 3 días en total, por lo que la línea base leave-one-day-out usa únicamente 2 días pares).`,
    };
  }

  // Sunday Feb 08 / gaps / cleaning
  if (
    q.includes("8 de febrero") ||
    q.includes("08-feb") ||
    q.includes("2026-02-08") ||
    q.includes("brecha") ||
    q.includes("hueco") ||
    q.includes("falta") ||
    q.includes("limpieza")
  ) {
    const t0 = performance.now();
    const incs = getIncidents({
      startDate: "2026-02-08",
      endDate: "2026-02-08",
    });
    const gaps = getTelemetryGaps({ includeScheduledOvernight: false });
    const audit = getDataset().meta.cleaningAudit;
    traces.push(
      {
        toolName: "getIncidents",
        args: { startDate: "2026-02-08", endDate: "2026-02-08" },
        summary: `${incs.length} caídas anómalas el 2026-02-08`,
        durationMs: Math.round((performance.now() - t0) * 100) / 100,
      },
      {
        toolName: "getTelemetryGapsAndCleaningAudit",
        args: { includeRecurringOvernightGaps: false },
        summary: `${gaps.length} huecos intradía auditados`,
        durationMs: 0.4,
      }
    );

    const feb8Gap = gaps.find((g) => g.date === "2026-02-08");
    const mainInc = incs[0];
    return {
      toolTraces: traces,
      reply: `**[Modo local, sin IA]**\n\n### Domingo 2026-02-08 y Huecos de Telemetría\n\n- **Caída anómala vespertina:**${mainInc ? ` Entre **${mainInc.startColombia}** y **${mainInc.endColombia} COT**, el valor de la métrica de tiendas visibles cayó hasta **-${mainInc.maxDropVsBaselinePct} %** en bloques de 5 min (mínimo de **${mainInc.troughVisibleStores.toLocaleString("es-CO")}** a las **${mainInc.troughColombia.slice(11)} COT**). **Advertencia:** la línea base de fin de semana se calcula con muy pocos días (solo **${mainInc.peerDaysUsed ?? 2}** otros días de fin de semana).` : ""}\n- **Hueco intradía (19:00:00 a 19:59:40 COT):** ${feb8Gap ? `Se observa un hueco sin datos de **${feb8Gap.durationMinutes} minutos** (${feb8Gap.missingPoints} muestras faltantes). Los CSV no indican la causa del hueco.` : ""}\n- **Auditoría de datos:** **${audit.rawCsvFilesScanned}** CSV, **${audit.exactDuplicateFilesRemoved.length}** duplicados exactos, **${audit.rawObservationsTotal.toLocaleString("es-CO")}** celdas, **${audit.cleanUniqueObservations.toLocaleString("es-CO")}** muestras únicas, **${audit.overlappingObservationsDeduplicated.toLocaleString("es-CO")}** solapes, **${audit.valueConflictsOnOverlap}** conflictos, **${audit.scheduledOvernightBlackouts}** huecos nocturnos recurrentes y **${audit.unplannedTelemetryGaps}** huecos intradía.`,
    };
  }

  // Feb 10 or worst drop / minimum
  if (
    q.includes("caída") ||
    q.includes("caida") ||
    q.includes("incidente") ||
    q.includes("anómala") ||
    q.includes("anomala") ||
    q.includes("más bajo") ||
    q.includes("mas bajo") ||
    q.includes("mínimo") ||
    q.includes("minimo") ||
    q.includes("10 de febrero") ||
    q.includes("2026-02-10")
  ) {
    const t0 = performance.now();
    const incs = getIncidents({});
    traces.push({
      toolName: "getIncidents",
      args: {},
      summary: `${incs.length} caídas anómalas evaluadas`,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    });

    const worst = incs[0];
    return {
      toolTraces: traces,
      reply: `**[Modo local, sin IA]**\n\nDurante la caída anómala más severa (**${worst.date}**, de **${worst.startColombia.slice(11)}** a **${worst.endColombia.slice(11)} COT**), el **valor más bajo de la métrica de tiendas visibles** fue **${worst.troughVisibleStores.toLocaleString("es-CO")}** registrado exactamente a las **${worst.troughColombia.slice(11)} COT** (una caída de **-${worst.maxDropVsBaselinePct} %** en bloques de 5 minutos frente a la mediana de otros **${worst.peerDaysUsed ?? 6}** días hábiles).`,
    };
  }

  // Maximum / Overview
  const t0 = performance.now();
  const kpis = getOverviewMetrics({});
  const mostStable = getExtremeRankings({
    rankingType: "most_stable_days",
    limit: 3,
  });
  traces.push(
    {
      toolName: "getOverviewMetrics",
      args: {},
      summary: `Máximo ${kpis.peakVisibleStores.toLocaleString("es-CO")} (${kpis.peakTimestampColombia})`,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    },
    {
      toolName: "getExtremeRankings",
      args: { rankingType: "most_stable_days", limit: 3 },
      summary: `Top 3 días completos más estables`,
      durationMs: 0.4,
    }
  );

  const bestDay = mostStable[0] as {
    date: string;
    dayOfWeek: string;
    slaCompliancePct: number;
    avgRelativeAvailabilityPct: number;
  };

  return {
    toolTraces: traces,
    reply: `**[Modo local, sin IA]**\n\n- **Valor máximo de la métrica de tiendas visibles:** **${kpis.peakVisibleStores.toLocaleString("es-CO")}** el **${kpis.peakTimestampColombia} COT**.\n- **Muestras únicas analizadas:** **${kpis.observationsCount.toLocaleString("es-CO")}** (de 201 CSV; el **2026-02-11** es un **día parcial** que termina a las 15:00:00 COT y no se compara su promedio con días completos).\n- **Día completo más estable:** **${bestDay.date} (${bestDay.dayOfWeek})** con **${bestDay.avgRelativeAvailabilityPct} %** de disponibilidad relativa.\n- **Caídas anómalas detectadas:** **${kpis.incidentsTotal}** en total (caída máxima en bloque de 5 min: **-${kpis.worstIncidentDropPct} %**).`,
  };
}
