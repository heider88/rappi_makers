import type {
  AvailabilityIncidentRecord,
  DashboardFilters,
  TelemetryGapRecord,
} from "@/types/availability";
import {
  getBaselineLookup,
  getDataset,
  getLodoExpectedBy5mBucket,
} from "./dataset-loader";
import { getOverviewMetrics } from "./kpis.query";
import {
  epochToColombia,
  matchesDayType,
  matchesTimeSlot,
  normalizeFilters,
  round1,
} from "./time-utils";

/**
 * Detected Anomalous Metric Drops / Incidents
 */
export function getIncidents(
  filters?: DashboardFilters
): AvailabilityIncidentRecord[] {
  const ds = getDataset();
  const norm = normalizeFilters(filters);

  return ds.incidents
    .filter((inc) => {
      if (inc.date < norm.startDate || inc.date > norm.endDate) return false;
      if (norm.severity !== "all" && inc.severity !== norm.severity)
        return false;

      const troughParts = epochToColombia(inc.troughEpoch);
      if (!matchesDayType(troughParts.isWeekend, norm.dayType)) return false;
      if (!matchesTimeSlot(troughParts.hours, norm.timeSlot)) return false;
      return true;
    })
    .sort((a, b) => b.maxDropVsBaselinePct - a.maxDropVsBaselinePct);
}

/**
 * Timeline Gaps & Data Audit
 */
export function getTelemetryGaps(
  filters?: DashboardFilters & { includeScheduledOvernight?: boolean }
): TelemetryGapRecord[] {
  const ds = getDataset();
  const norm = normalizeFilters(filters);
  const includeOvernight = filters?.includeScheduledOvernight ?? true;

  return ds.gaps.filter((g) => {
    if (g.date < norm.startDate || g.date > norm.endDate) return false;
    if (!includeOvernight && g.type === "overnight_schedule") return false;
    return true;
  });
}

/**
 * Compare Two Periods or Day Types side-by-side.
 * Explicitly flags if either period includes the partial day 2026-02-11 (ends at 15:00 COT).
 */
export function comparePeriods(params: {
  periodA: DashboardFilters & { label?: string };
  periodB: DashboardFilters & { label?: string };
}) {
  const ds = getDataset();
  const normA = normalizeFilters(params.periodA);
  const normB = normalizeFilters(params.periodB);
  const maxDate = ds.meta.dates[ds.meta.dates.length - 1]; // 2026-02-11

  const aIncludesPartial =
    normA.startDate <= maxDate && normA.endDate >= maxDate;
  const bIncludesPartial =
    normB.startDate <= maxDate && normB.endDate >= maxDate;

  // Exclude partial day 2026-02-11 when comparing full-day averages if a single day is 2026-02-11 vs a full day
  const partialDayWarnings: string[] = [];
  if (aIncludesPartial || bIncludesPartial) {
    partialDayWarnings.push(
      "Nota metodológica: el 2026-02-11 es un día parcial que termina a las 15:00:00 COT; su promedio bruto no debe compararse directamente con días completos de 24 horas."
    );
  }

  const kpisA = getOverviewMetrics(params.periodA);
  const kpisB = getOverviewMetrics(params.periodB);

  const avgStoresDiff = kpisA.avgVisibleStores - kpisB.avgVisibleStores;
  const avgStoresDiffPct =
    kpisB.avgVisibleStores > 0
      ? round1((avgStoresDiff / kpisB.avgVisibleStores) * 100)
      : 0;

  return {
    periodA: {
      label:
        params.periodA.label ||
        `${params.periodA.startDate ?? "inicio"}..${params.periodA.endDate ?? "fin"}`,
      includesPartialDay20260211: aIncludesPartial,
      kpis: kpisA,
    },
    periodB: {
      label:
        params.periodB.label ||
        `${params.periodB.startDate ?? "inicio"}..${params.periodB.endDate ?? "fin"}`,
      includesPartialDay20260211: bIncludesPartial,
      kpis: kpisB,
    },
    comparison: {
      avgMetricValueDelta: avgStoresDiff,
      avgMetricValueDeltaPct: avgStoresDiffPct,
      peakMetricValueDelta: kpisA.peakVisibleStores - kpisB.peakVisibleStores,
      relativeAvailabilityDeltaPts: round1(
        kpisA.relativeAvailabilityPct - kpisB.relativeAvailabilityPct
      ),
      slaComplianceDeltaPts: round1(
        kpisA.slaCompliancePct - kpisB.slaCompliancePct
      ),
      incidentsDelta: kpisA.incidentsTotal - kpisB.incidentsTotal,
    },
    partialDayWarnings,
  };
}

/**
 * High-Resolution 10-Second Window Inspector around any timestamp
 */
export function inspectTimestampWindow(params: {
  date: string;
  timeHHMM: string;
  windowMinutes?: number;
}) {
  const ds = getDataset();
  const baselineMap = getBaselineLookup(ds);
  const lodoMap = getLodoExpectedBy5mBucket(ds);
  const cleanTime =
    params.timeHHMM.length === 5 ? `${params.timeHHMM}:00` : params.timeHHMM;
  const targetMs = Date.parse(`${params.date}T${cleanTime}-05:00`);
  if (Number.isNaN(targetMs)) {
    return {
      error: `Formato de fecha/hora inválido: ${params.date} ${params.timeHHMM}. Usa YYYY-MM-DD y HH:mm.`,
    };
  }

  const targetEpoch = Math.floor(targetMs / 1000);
  const halfWinSec =
    Math.min(120, Math.max(2, params.windowMinutes ?? 15)) * 60;
  const minEp = targetEpoch - halfWinSec;
  const maxEp = targetEpoch + halfWinSec;

  const samples: Array<{
    timestampColombia: string;
    metricValue: number;
    expectedBaseline: number;
    availabilityPct: number;
  }> = [];

  for (const [segStart, vals] of ds.segments10s) {
    const segEnd = segStart + (vals.length - 1) * 10;
    if (segEnd < minEp || segStart > maxEp) continue;
    const sIdx = Math.max(0, Math.ceil((minEp - segStart) / 10));
    const eIdx = Math.min(
      vals.length - 1,
      Math.floor((maxEp - segStart) / 10)
    );
    for (let i = sIdx; i <= eIdx; i++) {
      const ep = segStart + i * 10;
      const b5 = Math.floor(ep / 300) * 300;
      const parts = epochToColombia(ep);
      const exp =
        lodoMap.get(b5) ?? baselineMap.get(parts.slot5m)?.median ?? 0;
      const avail =
        exp > 0 ? round1(Math.min(100, (vals[i] / exp) * 100)) : 100;
      samples.push({
        timestampColombia: parts.readable,
        metricValue: vals[i],
        expectedBaseline: exp,
        availabilityPct: avail,
      });
    }
  }

  if (samples.length === 0) {
    return {
      requestedCenterColombia: `${params.date} ${cleanTime}`,
      samplesFound: 0,
      note: "No hay muestras en esa ventana (posible hueco nocturno recurrente 00:06-06:11 o hueco intradía de exportación).",
    };
  }

  let minS = samples[0];
  let maxS = samples[0];
  let closest = samples[0];
  let minDist = Infinity;

  for (const s of samples) {
    if (s.metricValue < minS.metricValue) minS = s;
    if (s.metricValue > maxS.metricValue) maxS = s;
    const ep = Math.floor(
      Date.parse(s.timestampColombia.replace(" ", "T") + "-05:00") / 1000
    );
    const dist = Math.abs(ep - targetEpoch);
    if (dist < minDist) {
      minDist = dist;
      closest = s;
    }
  }

  const step = Math.max(1, Math.floor(samples.length / 24));
  const representativeTimeline = samples.filter((_, idx) => idx % step === 0);

  return {
    requestedCenterColombia: `${params.date} ${cleanTime}`,
    windowMinutesEachSide: halfWinSec / 60,
    total10sSamplesInWindow: samples.length,
    closestSample: closest,
    peakInWindow: maxS,
    troughInWindow: minS,
    swingMetricValue: maxS.metricValue - minS.metricValue,
    representativeTimeline,
  };
}

/**
 * Extreme Rankings (best/worst full days, highest daily peaks, worst/best active hours).
 * Excludes partial day 2026-02-11 from full-day comparisons!
 */
export function getExtremeRankings(params: {
  rankingType:
    | "highest_peaks_by_day"
    | "most_stable_days"
    | "most_degraded_days"
    | "worst_hours"
    | "best_hours";
  limit?: number;
}) {
  const ds = getDataset();
  const limit = Math.min(15, Math.max(1, params.limit ?? 5));
  const fullDays = ds.daily.filter((d) => !d.isPartialDay);

  if (params.rankingType === "highest_peaks_by_day") {
    // Peak check across all days (noting partial status if present), though fullDays covers the true max (2026-02-06)
    return [...ds.daily]
      .sort((a, b) => b.peakVisibleStores - a.peakVisibleStores)
      .slice(0, limit);
  }
  if (params.rankingType === "most_stable_days") {
    return [...fullDays]
      .sort(
        (a, b) =>
          b.slaCompliancePct - a.slaCompliancePct ||
          b.avgRelativeAvailabilityPct - a.avgRelativeAvailabilityPct
      )
      .slice(0, limit);
  }
  if (params.rankingType === "most_degraded_days") {
    return [...fullDays]
      .sort(
        (a, b) =>
          a.avgRelativeAvailabilityPct - b.avgRelativeAvailabilityPct ||
          b.worstDropPct - a.worstDropPct
      )
      .slice(0, limit);
  }

  const activeHours = ds.rollup1h
    .map(([ep, minV, maxV, avgV, count, exp, avail]) => {
      const parts = epochToColombia(ep);
      return {
        hourColombia: `${parts.date} ${String(parts.hours).padStart(2, "0")}:00 (${parts.dayOfWeek})`,
        hoursNum: parts.hours,
        avgMetricValue: avgV,
        minMetricValue: minV,
        maxMetricValue: maxV,
        expectedBaseline: exp,
        availabilityPct: avail,
        samplesCount: count,
      };
    })
    .filter(
      (h) => h.hoursNum >= 9 && h.hoursNum <= 22 && h.expectedBaseline >= 200000
    );

  if (params.rankingType === "worst_hours") {
    return activeHours
      .sort((a, b) => a.availabilityPct - b.availabilityPct)
      .slice(0, limit);
  }

  return activeHours
    .sort((a, b) => b.avgMetricValue - a.avgMetricValue)
    .slice(0, limit);
}
