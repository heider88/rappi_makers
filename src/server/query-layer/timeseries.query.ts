import type {
  DailySummaryRecord,
  DashboardFilters,
  DiurnalSlotPoint,
  Resolution,
  TimeSeriesPoint,
} from "@/types/availability";
import {
  getBaselineLookup,
  getDataset,
  getLodoExpectedBy5mBucket,
} from "./dataset-loader";
import {
  classifyPointStatus,
  collectFiltered10sPoints,
  epochToColombia,
  matchesDayType,
  matchesTimeSlot,
  normalizeFilters,
  round1,
} from "./time-utils";

/**
 * Daily Breakdown (2026-02-01 to 2026-02-11)
 * Marks 2026-02-11 explicitly as a partial day (ends at 15:00:00 COT).
 */
export function getDailyBreakdown(
  filters?: DashboardFilters
): DailySummaryRecord[] {
  const ds = getDataset();
  const norm = normalizeFilters(filters);
  return ds.daily.filter(
    (d) =>
      d.date >= norm.startDate &&
      d.date <= norm.endDate &&
      matchesDayType(d.isWeekend, norm.dayType)
  );
}

/**
 * Typical 24h Diurnal Profile (Colombia time, Weekday vs Weekend vs Median)
 */
export function getDiurnalProfile(
  filters?: DashboardFilters
): DiurnalSlotPoint[] {
  const ds = getDataset();
  const norm = normalizeFilters(filters);

  const slotAgg = new Map<number, { weekday: number[]; weekend: number[] }>();

  for (const [bEpoch, , , avg] of ds.rollup5m) {
    const parts = epochToColombia(bEpoch);
    if (parts.date < norm.startDate || parts.date > norm.endDate) continue;
    if (!matchesTimeSlot(parts.hours, norm.timeSlot)) continue;

    let entry = slotAgg.get(parts.slot5m);
    if (!entry) {
      entry = { weekday: [], weekend: [] };
      slotAgg.set(parts.slot5m, entry);
    }
    if (parts.isWeekend) entry.weekend.push(avg);
    else entry.weekday.push(avg);
  }

  const step = norm.timeSlot === "all" ? 3 : 1;
  const out: DiurnalSlotPoint[] = [];

  for (let i = 0; i < ds.baseline5m.length; i += step) {
    const [slotIndex, timeHHMM, medianStores, p25Stores, p75Stores, meanStores] =
      ds.baseline5m[i];
    const hour = Math.floor((slotIndex * 5) / 60);
    if (!matchesTimeSlot(hour, norm.timeSlot)) continue;

    const agg = slotAgg.get(slotIndex);
    const weekdayAvg =
      agg && agg.weekday.length > 0
        ? Math.round(
            agg.weekday.reduce((a, b) => a + b, 0) / agg.weekday.length
          )
        : medianStores;
    const weekendAvg =
      agg && agg.weekend.length > 0
        ? Math.round(
            agg.weekend.reduce((a, b) => a + b, 0) / agg.weekend.length
          )
        : medianStores;

    out.push({
      slotIndex,
      timeHHMM,
      medianStores,
      p25Stores,
      p75Stores,
      meanStores,
      weekdayAvgStores: weekdayAvg,
      weekendAvgStores: weekendAvg,
    });
  }

  return out;
}

/**
 * Multi-resolution Time Series (10s, 1m, 5m, 15m, 1h, 1d)
 * Uses the Leave-One-Day-Out (LODO) same-day-type expected baseline.
 */
export function getTimeSeries(
  filters?: DashboardFilters,
  maxPointsCap = 1600
): { resolution: Resolution; points: TimeSeriesPoint[] } {
  const ds = getDataset();
  const norm = normalizeFilters(filters);
  const baselineMap = getBaselineLookup(ds);
  const lodoMap = getLodoExpectedBy5mBucket(ds);
  const rawPts = collectFiltered10sPoints(norm);

  if (rawPts.length === 0) {
    return { resolution: norm.effectiveResolution, points: [] };
  }

  let res = norm.effectiveResolution;
  if (res === "10s" && rawPts.length > maxPointsCap && !norm.focusIncidentId) {
    res = rawPts.length > 15000 ? "5m" : "1m";
  }

  if (res === "10s") {
    const step =
      rawPts.length > maxPointsCap
        ? Math.ceil(rawPts.length / maxPointsCap)
        : 1;
    const series: TimeSeriesPoint[] = [];
    for (let i = 0; i < rawPts.length; i += step) {
      const p = rawPts[i];
      const b5 = Math.floor(p.epoch / 300) * 300;
      const baseInfo = baselineMap.get(p.parts.slot5m);
      const expected = lodoMap.get(b5) ?? baseInfo?.median ?? 0;
      const availPct =
        expected > 0 ? round1(Math.min(100, (p.val / expected) * 100)) : 100;
      const deltaPct =
        expected > 0 ? round1(((p.val - expected) / expected) * 100) : 0;

      series.push({
        epoch: p.epoch,
        timestampColombia: p.parts.readable,
        date: p.parts.date,
        timeLabel: p.parts.time,
        visibleStores: p.val,
        minStores: p.val,
        maxStores: p.val,
        expectedBaseline: expected,
        bandP25: baseInfo?.p25 ?? expected,
        bandP75: baseInfo?.p75 ?? expected,
        availabilityPct: availPct,
        deltaVsBaselinePct: deltaPct,
        status: classifyPointStatus(availPct, expected, p.parts.minutesOfDay),
      });
    }
    return { resolution: "10s", points: series };
  }

  if (res === "1d") {
    const days = getDailyBreakdown(filters);
    const points: TimeSeriesPoint[] = days.map((d) => {
      const ep = Date.parse(`${d.date}T12:00:00-05:00`) / 1000;
      return {
        epoch: ep,
        timestampColombia: d.isPartialDay
          ? `${d.date} (${d.dayOfWeek} · Día parcial hasta 15:00)`
          : `${d.date} (${d.dayOfWeek})`,
        date: d.date,
        timeLabel: d.isPartialDay
          ? `${d.date.slice(5)} ${d.dayOfWeek}*`
          : `${d.date.slice(5)} ${d.dayOfWeek}`,
        visibleStores: d.avgVisibleStores,
        minStores: d.minActiveVisibleStores,
        maxStores: d.peakVisibleStores,
        expectedBaseline: Math.round(
          (d.avgVisibleStores / Math.max(1, d.avgRelativeAvailabilityPct)) * 100
        ),
        bandP25: d.minActiveVisibleStores,
        bandP75: d.peakVisibleStores,
        availabilityPct: d.avgRelativeAvailabilityPct,
        deltaVsBaselinePct: round1(d.avgRelativeAvailabilityPct - 100),
        status:
          d.avgRelativeAvailabilityPct < 80
            ? "critical"
            : d.avgRelativeAvailabilityPct < 92
              ? "warning"
              : "healthy",
      };
    });
    return { resolution: "1d", points };
  }

  const bucketSec =
    res === "1m" ? 60 : res === "5m" ? 300 : res === "15m" ? 900 : 3600;

  const buckets = new Map<
    number,
    {
      vals: number[];
      expectedVals: number[];
      p25Vals: number[];
      p75Vals: number[];
    }
  >();

  for (const p of rawPts) {
    const bEpoch = Math.floor(p.epoch / bucketSec) * bucketSec;
    let b = buckets.get(bEpoch);
    if (!b) {
      b = { vals: [], expectedVals: [], p25Vals: [], p75Vals: [] };
      buckets.set(bEpoch, b);
    }
    b.vals.push(p.val);
    const b5 = Math.floor(p.epoch / 300) * 300;
    const base = baselineMap.get(p.parts.slot5m);
    const lodoExp = lodoMap.get(b5) ?? base?.median;
    if (lodoExp !== undefined) {
      b.expectedVals.push(lodoExp);
      b.p25Vals.push(base?.p25 ?? lodoExp);
      b.p75Vals.push(base?.p75 ?? lodoExp);
    }
  }

  const isSingleDay = norm.startDate === norm.endDate;
  const sortedKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
  const points: TimeSeriesPoint[] = sortedKeys.map((bEpoch) => {
    const b = buckets.get(bEpoch)!;
    let minV = b.vals[0];
    let maxV = b.vals[0];
    let sum = 0;
    for (const v of b.vals) {
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      sum += v;
    }
    const avg = Math.round(sum / b.vals.length);
    const expected =
      b.expectedVals.length > 0
        ? Math.round(
            b.expectedVals.reduce((a, c) => a + c, 0) / b.expectedVals.length
          )
        : 0;
    const p25 =
      b.p25Vals.length > 0
        ? Math.round(b.p25Vals.reduce((a, c) => a + c, 0) / b.p25Vals.length)
        : expected;
    const p75 =
      b.p75Vals.length > 0
        ? Math.round(b.p75Vals.reduce((a, c) => a + c, 0) / b.p75Vals.length)
        : expected;

    const availPct =
      expected > 0 ? round1(Math.min(100, (avg / expected) * 100)) : 100;
    const deltaPct =
      expected > 0 ? round1(((avg - expected) / expected) * 100) : 0;
    const parts = epochToColombia(bEpoch);

    return {
      epoch: bEpoch,
      timestampColombia: parts.readable,
      date: parts.date,
      timeLabel: isSingleDay
        ? parts.hhmm
        : `${parts.date.slice(5)} ${parts.hhmm}`,
      visibleStores: avg,
      minStores: minV,
      maxStores: maxV,
      expectedBaseline: expected,
      bandP25: p25,
      bandP75: p75,
      availabilityPct: availPct,
      deltaVsBaselinePct: deltaPct,
      status: classifyPointStatus(availPct, expected, parts.minutesOfDay),
    };
  });

  return { resolution: res, points };
}
