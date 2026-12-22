import type { DashboardFilters, OverviewKpis } from "@/types/availability";
import {
  getBaselineLookup,
  getDataset,
  getLodoExpectedBy5mBucket,
} from "./dataset-loader";
import { getIncidents } from "./incidents.query";
import {
  collectFiltered10sPoints,
  matchesDayType,
  normalizeFilters,
  round1,
  round2,
} from "./time-utils";

/**
 * Computes aggregated KPIs for any date range, time-of-day slot, or day type
 * using the Leave-One-Day-Out (LODO) same-day-type 5-minute baseline.
 */
export function getOverviewMetrics(filters?: DashboardFilters): OverviewKpis {
  const ds = getDataset();
  const norm = normalizeFilters(filters);
  const baselineMap = getBaselineLookup(ds);
  const lodoMap = getLodoExpectedBy5mBucket(ds);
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

    const isActive =
      p.parts.minutesOfDay >= 500 && p.parts.minutesOfDay <= 1350;
    if (isActive) {
      const b5 = Math.floor(p.epoch / 300) * 300;
      const base =
        lodoMap.get(b5) ?? baselineMap.get(p.parts.slot5m)?.median ?? 0;
      if (base >= 200000) {
        activeCount++;
        if (!minActivePt || p.val < minActivePt.val) minActivePt = p;
        const pct = (p.val / base) * 100;
        relAvailSum += Math.min(100, pct);
        if (pct >= 85) slaCompliant++;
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
