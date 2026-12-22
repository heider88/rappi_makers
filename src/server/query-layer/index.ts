import type { DashboardFilters, MetricsApiResponse } from "@/types/availability";
import { getDataset } from "./dataset-loader";
import {
  comparePeriods,
  getExtremeRankings,
  getIncidents,
  getTelemetryGaps,
  inspectTimestampWindow,
} from "./incidents.query";
import { getOverviewMetrics } from "./kpis.query";
import { normalizeFilters } from "./time-utils";
import {
  getDailyBreakdown,
  getDiurnalProfile,
  getTimeSeries,
} from "./timeseries.query";

export {
  getDataset,
  getOverviewMetrics,
  getTimeSeries,
  getDailyBreakdown,
  getDiurnalProfile,
  getIncidents,
  getTelemetryGaps,
  comparePeriods,
  inspectTimestampWindow,
  getExtremeRankings,
};

/**
 * Full Dashboard Payload assembled for GET /api/metrics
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
