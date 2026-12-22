import fs from "node:fs";
import path from "node:path";
import type {
  AvailabilityIncidentRecord,
  CleanAvailabilityDataset,
  DailySummaryRecord,
  DashboardFilters,
  DayTypeFilter,
  DiurnalSlotPoint,
  IncidentSeverity,
  MetricsApiResponse,
  OverviewKpis,
  Resolution,
  TelemetryGapRecord,
  TimeSeriesPoint,
  TimeSlotFilter,
} from "./types";

const COLOMBIA_OFFSET_SEC = -5 * 3600;
const DAY_NAMES_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

let cachedDataset: CleanAvailabilityDataset | null = null;

/**
 * Loads the read-only cleaned JSON dataset (singleton cached in serverless memory).
 */
export function getDataset(): CleanAvailabilityDataset {
  if (cachedDataset) return cachedDataset;
  const filePath = path.join(process.cwd(), "src/data/availability-clean.json");
  const raw = fs.readFileSync(filePath, "utf8");
  cachedDataset = JSON.parse(raw) as CleanAvailabilityDataset;
  return cachedDataset;
}

export function epochToColombia(epochSec: number) {
  const localMs = (epochSec + COLOMBIA_OFFSET_SEC) * 1000;
  const d = new Date(localMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const hours = d.getUTCHours();
  const minutes = d.getUTCMinutes();
  const seconds = d.getUTCSeconds();
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  const dowIdx = d.getUTCDay();

  return {
    date: `${year}-${month}-${day}`,
    time: `${hh}:${mm}:${ss}`,
    hhmm: `${hh}:${mm}`,
    readable: `${year}-${month}-${day} ${hh}:${mm}:${ss}`,
    hours,
    minutes,
    seconds,
    minutesOfDay: hours * 60 + minutes,
    slot5m: Math.floor((hours * 60 + minutes) / 5),
    dayOfWeek: DAY_NAMES_ES[dowIdx],
    isWeekend: dowIdx === 0 || dowIdx === 6,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function matchesTimeSlot(hours: number, slot: TimeSlotFilter): boolean {
  if (slot === "all") return true;
  if (slot === "morning") return hours >= 6 && hours < 12;
  if (slot === "peak") return hours >= 12 && hours < 18;
  if (slot === "evening") return hours >= 18 || hours < 1;
  return true;
}

function matchesDayType(isWeekend: boolean, dayType: DayTypeFilter): boolean {
  if (dayType === "all") return true;
  if (dayType === "weekend") return isWeekend;
  return !isWeekend;
}

function getBaselineLookup(ds: CleanAvailabilityDataset) {
  const map = new Map<
    number,
    { label: string; median: number; p25: number; p75: number; mean: number }
  >();
  for (const [slot, label, median, p25, p75, mean] of ds.baseline5m) {
    map.set(slot, { label, median, p25, p75, mean });
  }
  return map;
}

export function normalizeFilters(filters?: DashboardFilters) {
  const ds = getDataset();
  const minDate = ds.meta.dates[0];
  const maxDate = ds.meta.dates[ds.meta.dates.length - 1];

  let startDate =
    filters?.startDate && filters.startDate >= minDate && filters.startDate <= maxDate
      ? filters.startDate
      : minDate;
  let endDate =
    filters?.endDate && filters.endDate >= minDate && filters.endDate <= maxDate
      ? filters.endDate
      : maxDate;

  if (startDate > endDate) {
    const tmp = startDate;
    startDate = endDate;
    endDate = tmp;
  }

  const timeSlot: TimeSlotFilter = filters?.timeSlot ?? "all";
  const dayType: DayTypeFilter = filters?.dayType ?? "all";
  const severity: "all" | IncidentSeverity = filters?.severity ?? "all";
  const focusIncidentId = filters?.focusIncidentId || null;

  let effectiveResolution: Resolution = "15m";
  if (focusIncidentId) {
    effectiveResolution =
      filters?.resolution && filters.resolution !== "auto"
        ? filters.resolution
        : "10s";
  } else if (filters?.resolution && filters.resolution !== "auto") {
    effectiveResolution = filters.resolution;
  } else {
    // Auto resolution based on number of selected days
    const startIdx = ds.meta.dates.indexOf(startDate);
    const endIdx = ds.meta.dates.indexOf(endDate);
    const dayCount = Math.max(1, endIdx - startIdx + 1);
    if (dayCount <= 1) {
      effectiveResolution = timeSlot !== "all" ? "1m" : "5m";
    } else if (dayCount <= 3) {
      effectiveResolution = "5m";
    } else if (dayCount <= 7) {
      effectiveResolution = "15m";
    } else {
      effectiveResolution = "1h";
    }
  }

  return {
    startDate,
    endDate,
    timeSlot,
    dayType,
    resolution: filters?.resolution ?? "auto",
    severity,
    focusIncidentId,
    effectiveResolution,
  };
}

/**
 * Iterates lossless 10-second observations matching the given filters (or focused incident window).
 */
function collectFiltered10sPoints(
  norm: ReturnType<typeof normalizeFilters>,
  paddingMinutesForIncident = 20
): Array<{
  epoch: number;
  val: number;
  parts: ReturnType<typeof epochToColombia>;
}> {
  const ds = getDataset();

  // If focusing on a specific incident, return +/- paddingMinutes around that incident
  if (norm.focusIncidentId) {
    const inc = ds.incidents.find((i) => i.id === norm.focusIncidentId);
    if (inc) {
      const minEp = inc.startEpoch - paddingMinutesForIncident * 60;
      const maxEp = inc.endEpoch + paddingMinutesForIncident * 60;
      const out: Array<{
        epoch: number;
        val: number;
        parts: ReturnType<typeof epochToColombia>;
      }> = [];
      for (const [segStart, vals] of ds.segments10s) {
        const segEnd = segStart + (vals.length - 1) * 10;
        if (segEnd < minEp || segStart > maxEp) continue;
        const startIdx = Math.max(0, Math.ceil((minEp - segStart) / 10));
        const endIdx = Math.min(
          vals.length - 1,
          Math.floor((maxEp - segStart) / 10)
        );
        for (let i = startIdx; i <= endIdx; i++) {
          const ep = segStart + i * 10;
          out.push({ epoch: ep, val: vals[i], parts: epochToColombia(ep) });
        }
      }
      return out;
    }
  }

  const out: Array<{
    epoch: number;
    val: number;
    parts: ReturnType<typeof epochToColombia>;
  }> = [];

  for (const [segStart, vals] of ds.segments10s) {
    for (let i = 0; i < vals.length; i++) {
      const ep = segStart + i * 10;
      const parts = epochToColombia(ep);
      if (parts.date < norm.startDate || parts.date > norm.endDate) continue;
      if (!matchesDayType(parts.isWeekend, norm.dayType)) continue;
      if (!matchesTimeSlot(parts.hours, norm.timeSlot)) continue;
      out.push({ epoch: ep, val: vals[i], parts });
    }
  }

  return out;
}

function classifyPointStatus(
  availabilityPct: number,
  expectedBaseline: number,
  minutesOfDay: number
): TimeSeriesPoint["status"] {
  if (minutesOfDay < 510 || minutesOfDay > 1400 || expectedBaseline < 250000) {
    return "ramp";
  }
  if (availabilityPct < 60) return "critical";
  if (availabilityPct < 85) return "warning";
  return "healthy";
}

/**
 * 1. Overview KPIs for any filter combination
 */
export function getOverviewMetrics(filters?: DashboardFilters): OverviewKpis {
  const ds = getDataset();
  const norm = normalizeFilters(filters);
  const baselineMap = getBaselineLookup(ds);
  const pts = collectFiltered10sPoints(norm);

  const matchingIncidents = getIncidents(filters);

  if (pts.length === 0) {
    return {
      observationsCount: 0,
      activeHoursMonitored: 0,
      avgVisibleStores: 0,
      peakVisibleStores: 0,
      peakTimestampColombia: "N/A",
      minActiveVisibleStores: 0,
      minActiveTimestampColombia: "N/A",
      relativeAvailabilityPct: 0,
      slaCompliancePct: 0,
      telemetryCoveragePct: 0,
      incidentsTotal: 0,
      criticalIncidents: 0,
      majorIncidents: 0,
      moderateIncidents: 0,
      worstIncidentDropPct: 0,
      totalDegradedMinutes: 0,
      maxEstimatedStoresOfflineAtOnce: 0,
    };
  }

  let sum = 0;
  let peakPt = pts[0];
  let minActivePt: (typeof pts)[0] | null = null;
  let activeCount = 0;
  let relAvailSum = 0;
  let slaCompliant = 0;

  for (const p of pts) {
    sum += p.val;
    if (p.val > peakPt.val) peakPt = p;

    const isActive = p.parts.minutesOfDay >= 510 && p.parts.minutesOfDay <= 1380;
    if (isActive) {
      activeCount++;
      if (!minActivePt || p.val < minActivePt.val) minActivePt = p;
      const base = baselineMap.get(p.parts.slot5m)?.median ?? 0;
      if (base > 0) {
        const pct = (p.val / base) * 100;
        relAvailSum += Math.min(100, pct);
        if (pct >= 85) slaCompliant++;
      } else {
        relAvailSum += 100;
        slaCompliant++;
      }
    }
  }

  const chosenDays = ds.daily.filter(
    (d) =>
      d.date >= norm.startDate &&
      d.date <= norm.endDate &&
      matchesDayType(d.isWeekend, norm.dayType)
  );
  const expectedPtsSum = chosenDays.reduce(
    (acc, d) => acc + d.expectedObservationsCount,
    0
  );
  const actualDaysPtsSum = chosenDays.reduce(
    (acc, d) => acc + d.observationsCount,
    0
  );

  const criticalIncidents = matchingIncidents.filter(
    (i) => i.severity === "critical"
  ).length;
  const majorIncidents = matchingIncidents.filter(
    (i) => i.severity === "major"
  ).length;
  const moderateIncidents = matchingIncidents.filter(
    (i) => i.severity === "moderate"
  ).length;

  let worstDrop = 0;
  let degradedMinutes = 0;
  let maxLost = 0;
  for (const inc of matchingIncidents) {
    if (inc.maxDropVsBaselinePct > worstDrop)
      worstDrop = inc.maxDropVsBaselinePct;
    degradedMinutes += inc.durationMinutes;
    if (inc.estimatedLostStoresAtTrough > maxLost)
      maxLost = inc.estimatedLostStoresAtTrough;
  }

  const fallbackMin = minActivePt ?? pts[0];

  return {
    observationsCount: pts.length,
    activeHoursMonitored: round1((pts.length * 10) / 3600),
    avgVisibleStores: Math.round(sum / pts.length),
    peakVisibleStores: peakPt.val,
    peakTimestampColombia: peakPt.parts.readable,
    minActiveVisibleStores: fallbackMin.val,
    minActiveTimestampColombia: fallbackMin.parts.readable,
    relativeAvailabilityPct:
      activeCount > 0 ? round1(relAvailSum / activeCount) : 100,
    slaCompliancePct:
      activeCount > 0 ? round1((slaCompliant / activeCount) * 100) : 100,
    telemetryCoveragePct:
      expectedPtsSum > 0
        ? round2(Math.min(100, (actualDaysPtsSum / expectedPtsSum) * 100))
        : ds.meta.cleaningAudit.activeTelemetryCoveragePct,
    incidentsTotal: matchingIncidents.length,
    criticalIncidents,
    majorIncidents,
    moderateIncidents,
    worstIncidentDropPct: round1(worstDrop),
    totalDegradedMinutes: round1(degradedMinutes),
    maxEstimatedStoresOfflineAtOnce: maxLost,
  };
}

/**
 * 2. Multi-resolution Time Series (10s, 1m, 5m, 15m, 1h, 1d)
 */
export function getTimeSeries(
  filters?: DashboardFilters,
  maxPointsCap = 1600
): { resolution: Resolution; points: TimeSeriesPoint[] } {
  const ds = getDataset();
  const norm = normalizeFilters(filters);
  const baselineMap = getBaselineLookup(ds);
  const rawPts = collectFiltered10sPoints(norm);

  if (rawPts.length === 0) {
    return { resolution: norm.effectiveResolution, points: [] };
  }

  let res = norm.effectiveResolution;
  // Guard against overly huge 10s payload if someone picks 11 days + 10s
  if (res === "10s" && rawPts.length > maxPointsCap && !norm.focusIncidentId) {
    res = rawPts.length > 15000 ? "5m" : "1m";
  }

  if (res === "10s") {
    const step =
      rawPts.length > maxPointsCap ? Math.ceil(rawPts.length / maxPointsCap) : 1;
    const series: TimeSeriesPoint[] = [];
    for (let i = 0; i < rawPts.length; i += step) {
      const p = rawPts[i];
      const baseInfo = baselineMap.get(p.parts.slot5m);
      const expected = baseInfo?.median ?? 0;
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
        timestampColombia: `${d.date} (${d.dayOfWeek})`,
        date: d.date,
        timeLabel: `${d.date.slice(5)} ${d.dayOfWeek}`,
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
    const base = baselineMap.get(p.parts.slot5m);
    if (base) {
      b.expectedVals.push(base.median);
      b.p25Vals.push(base.p25);
      b.p75Vals.push(base.p75);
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

/**
 * 3. Daily Breakdown (Feb 01 to Feb 11)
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
 * 4. Typical 24h Diurnal Profile (Colombia time, Weekday vs Weekend vs Median)
 */
export function getDiurnalProfile(
  filters?: DashboardFilters
): DiurnalSlotPoint[] {
  const ds = getDataset();
  const norm = normalizeFilters(filters);

  // Aggregate across selected dates for weekday vs weekend comparison
  const slotAgg = new Map<
    number,
    { weekday: number[]; weekend: number[] }
  >();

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

  // Sample every 15 minutes (every 3rd 5m slot) for ultra-clean chart rendering, or 5m if filtered to one slot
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
 * 5. Detected Store Availability Incidents / Outages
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
 * 6. Timeline Gaps & Data Audit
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
 * 7. Compare Two Periods or Day Types (ideal for semantic chatbot comparative questions)
 */
export function comparePeriods(params: {
  periodA: DashboardFilters & { label?: string };
  periodB: DashboardFilters & { label?: string };
}) {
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
      kpis: kpisA,
    },
    periodB: {
      label:
        params.periodB.label ||
        `${params.periodB.startDate ?? "inicio"}..${params.periodB.endDate ?? "fin"}`,
      kpis: kpisB,
    },
    comparison: {
      avgVisibleStoresDelta: avgStoresDiff,
      avgVisibleStoresDeltaPct: avgStoresDiffPct,
      peakVisibleStoresDelta: kpisA.peakVisibleStores - kpisB.peakVisibleStores,
      relativeAvailabilityDeltaPts: round1(
        kpisA.relativeAvailabilityPct - kpisB.relativeAvailabilityPct
      ),
      slaComplianceDeltaPts: round1(
        kpisA.slaCompliancePct - kpisB.slaCompliancePct
      ),
      incidentsDelta: kpisA.incidentsTotal - kpisB.incidentsTotal,
    },
  };
}

/**
 * 8. High-Resolution 10-Second Window Inspector around any timestamp ("YYYY-MM-DD HH:mm" or "YYYY-MM-DDTHH:mm:ss")
 */
export function inspectTimestampWindow(params: {
  date: string; // YYYY-MM-DD
  timeHHMM: string; // HH:mm or HH:mm:ss
  windowMinutes?: number; // default 15 (+/- 15m)
}) {
  const ds = getDataset();
  const baselineMap = getBaselineLookup(ds);
  const cleanTime =
    params.timeHHMM.length === 5 ? `${params.timeHHMM}:00` : params.timeHHMM;
  const targetMs = Date.parse(`${params.date}T${cleanTime}-05:00`);
  if (Number.isNaN(targetMs)) {
    return {
      error: `Formato de fecha/hora inválido: ${params.date} ${params.timeHHMM}. Usa YYYY-MM-DD y HH:mm.`,
    };
  }

  const targetEpoch = Math.floor(targetMs / 1000);
  const halfWinSec = Math.min(120, Math.max(2, params.windowMinutes ?? 15)) * 60;
  const minEp = targetEpoch - halfWinSec;
  const maxEp = targetEpoch + halfWinSec;

  const samples: Array<{
    timestampColombia: string;
    visibleStores: number;
    expectedBaseline: number;
    availabilityPct: number;
  }> = [];

  for (const [segStart, vals] of ds.segments10s) {
    const segEnd = segStart + (vals.length - 1) * 10;
    if (segEnd < minEp || segStart > maxEp) continue;
    const sIdx = Math.max(0, Math.ceil((minEp - segStart) / 10));
    const eIdx = Math.min(vals.length - 1, Math.floor((maxEp - segStart) / 10));
    for (let i = sIdx; i <= eIdx; i++) {
      const ep = segStart + i * 10;
      const parts = epochToColombia(ep);
      const exp = baselineMap.get(parts.slot5m)?.median ?? 0;
      const avail = exp > 0 ? round1(Math.min(100, (vals[i] / exp) * 100)) : 100;
      samples.push({
        timestampColombia: parts.readable,
        visibleStores: vals[i],
        expectedBaseline: exp,
        availabilityPct: avail,
      });
    }
  }

  if (samples.length === 0) {
    return {
      requestedCenterColombia: `${params.date} ${cleanTime}`,
      samplesFound: 0,
      note: "No hay muestras en esa ventana (posible ventana nocturna 00:06-06:11 o brecha de exportación).",
    };
  }

  let minS = samples[0];
  let maxS = samples[0];
  let closest = samples[0];
  let minDist = Infinity;

  for (const s of samples) {
    if (s.visibleStores < minS.visibleStores) minS = s;
    if (s.visibleStores > maxS.visibleStores) maxS = s;
    const ep = Math.floor(
      Date.parse(s.timestampColombia.replace(" ", "T") + "-05:00") / 1000
    );
    const dist = Math.abs(ep - targetEpoch);
    if (dist < minDist) {
      minDist = dist;
      closest = s;
    }
  }

  // Subsample up to 25 representative rows so LLM context stays compact & exact
  const step = Math.max(1, Math.floor(samples.length / 24));
  const representativeTimeline = samples.filter((_, idx) => idx % step === 0);

  return {
    requestedCenterColombia: `${params.date} ${cleanTime}`,
    windowMinutesEachSide: halfWinSec / 60,
    total10sSamplesInWindow: samples.length,
    closestSample: closest,
    peakInWindow: maxS,
    troughInWindow: minS,
    swingStores: maxS.visibleStores - minS.visibleStores,
    representativeTimeline,
  };
}

/**
 * 9. Extreme Rankings (best/worst days, highest peaks, lowest active hours)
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

  if (params.rankingType === "highest_peaks_by_day") {
    return [...ds.daily]
      .sort((a, b) => b.peakVisibleStores - a.peakVisibleStores)
      .slice(0, limit);
  }
  if (params.rankingType === "most_stable_days") {
    return [...ds.daily]
      .sort(
        (a, b) =>
          b.slaCompliancePct - a.slaCompliancePct ||
          b.avgRelativeAvailabilityPct - a.avgRelativeAvailabilityPct
      )
      .slice(0, limit);
  }
  if (params.rankingType === "most_degraded_days") {
    return [...ds.daily]
      .sort(
        (a, b) =>
          a.avgRelativeAvailabilityPct - b.avgRelativeAvailabilityPct ||
          b.worstDropPct - a.worstDropPct
      )
      .slice(0, limit);
  }

  // Hourly rankings during active commercial hours (09:00 - 23:00)
  const activeHours = ds.rollup1h
    .map(([ep, minV, maxV, avgV, count, exp, avail]) => {
      const parts = epochToColombia(ep);
      return {
        hourColombia: `${parts.date} ${String(parts.hours).padStart(2, "0")}:00 (${parts.dayOfWeek})`,
        hoursNum: parts.hours,
        avgVisibleStores: avgV,
        minVisibleStores: minV,
        maxVisibleStores: maxV,
        expectedBaseline: exp,
        availabilityPct: avail,
        samplesCount: count,
      };
    })
    .filter((h) => h.hoursNum >= 9 && h.hoursNum <= 22 && h.expectedBaseline >= 500000);

  if (params.rankingType === "worst_hours") {
    return activeHours
      .sort((a, b) => a.availabilityPct - b.availabilityPct)
      .slice(0, limit);
  }

  return activeHours
    .sort((a, b) => b.avgVisibleStores - a.avgVisibleStores)
    .slice(0, limit);
}

/**
 * 10. Full Dashboard Payload assembled for GET /api/metrics
 */
export function getDashboardPayload(
  filters?: DashboardFilters
): MetricsApiResponse {
  const ds = getDataset();
  const norm = normalizeFilters(filters);
  const kpis = getOverviewMetrics(filters);
  const ts = getTimeSeries(filters);
  const diurnalProfile = getDiurnalProfile(filters);
  const dailyBreakdown = getDailyBreakdown(filters);
  const incidents = getIncidents(filters);
  const gaps = getTelemetryGaps(filters);

  return {
    appliedFilters: {
      startDate: norm.startDate,
      endDate: norm.endDate,
      timeSlot: norm.timeSlot,
      dayType: norm.dayType,
      resolution: norm.resolution,
      severity: norm.severity,
      focusIncidentId: norm.focusIncidentId,
      effectiveResolution: ts.resolution,
    },
    meta: ds.meta,
    kpis,
    timeSeries: ts.points,
    diurnalProfile,
    dailyBreakdown,
    incidents,
    gaps,
  };
}
