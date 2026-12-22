export type Resolution = "10s" | "1m" | "5m" | "15m" | "1h" | "1d";
export type IncidentSeverity = "critical" | "major" | "moderate";
export type TimeSlotFilter = "all" | "morning" | "peak" | "evening";
export type DayTypeFilter = "all" | "weekday" | "weekend";
export type GapType = "overnight_schedule" | "missing_export_hour" | "intraday_dropout";

/**
 * Compact read-only JSON structure stored in src/data/availability-clean.json
 * Combines lossless 10-second contiguous segments with precomputed baselines,
 * 5-minute rollups, daily summaries, gaps, and detected incidents.
 */
export interface CleanAvailabilityDataset {
  meta: {
    metricName: string;
    plotName: string;
    timezone: string;
    utcOffsetHours: number;
    sampleIntervalSec: number;
    minEpoch: number;
    maxEpoch: number;
    minIsoColombia: string;
    maxIsoColombia: string;
    calendarDaysCount: number;
    dates: string[]; // YYYY-MM-DD in Colombia time
    cleaningAudit: {
      rawCsvFilesScanned: number;
      ignoredMacosxFiles: number;
      exactDuplicateFilesRemoved: string[];
      rawObservationsTotal: number;
      overlappingObservationsDeduplicated: number;
      valueConflictsOnOverlap: number;
      cleanUniqueObservations: number;
      contiguous10sSegmentsCount: number;
      scheduledOvernightBlackouts: number;
      unplannedTelemetryGaps: number;
      missingActivePointsEstimate: number;
      activeTelemetryCoveragePct: number;
    };
  };
  /**
   * 18 lossless contiguous 10-second segments: [startEpochSec, [v0, v1, v2, ...]]
   * Value at index i corresponds to epoch = startEpochSec + i * 10
   */
  segments10s: Array<[number, number[]]>;
  /**
   * Time-of-day baseline by 5-minute slot index (0..287, where slot = floor((HH*60 + mm)/5)).
   * Tuple: [slotIndex, labelHHMM, median, p25, p75, mean, sampleDays]
   */
  baseline5m: Array<[number, string, number, number, number, number, number]>;
  /**
   * Precomputed 5-minute buckets across the 11-day timeline:
   * [bucketStartEpoch, minVal, maxVal, avgVal, sampleCount, expectedMedian, availabilityPct]
   */
  rollup5m: Array<[number, number, number, number, number, number, number]>;
  /**
   * Precomputed 1-hour buckets across the timeline:
   * [hourStartEpoch, minVal, maxVal, avgVal, sampleCount, expectedMedian, availabilityPct]
   */
  rollup1h: Array<[number, number, number, number, number, number, number]>;
  /**
   * Daily summaries (YYYY-MM-DD in Colombia time)
   */
  daily: DailySummaryRecord[];
  /**
   * Timeline gaps > 10s
   */
  gaps: TelemetryGapRecord[];
  /**
   * Automatically detected store availability drop incidents
   */
  incidents: AvailabilityIncidentRecord[];
}

export interface DailySummaryRecord {
  date: string; // YYYY-MM-DD
  dayOfWeek: string; // Dom, Lun, Mar...
  isWeekend: boolean;
  isPartialDay: boolean;
  partialDayNote?: string | null;
  peerDaysCount?: number;
  firstTime: string; // HH:mm:ss
  lastTime: string; // HH:mm:ss
  observationsCount: number;
  expectedObservationsCount: number;
  telemetryCoveragePct: number;
  avgVisibleStores: number;
  medianVisibleStores: number;
  peakVisibleStores: number;
  peakTime: string; // HH:mm:ss
  minActiveVisibleStores: number; // during active hours 08:30-23:00
  minActiveTime: string;
  avgRelativeAvailabilityPct: number; // mean of min(100, val/expected * 100) during active hours
  slaCompliancePct: number; // % of active observations >= 85% of time-of-day baseline
  worstDropPct: number; // negative % vs baseline during active hours
  incidentCount: number;
}

export interface TelemetryGapRecord {
  id: string;
  fromEpoch: number;
  toEpoch: number;
  fromColombia: string;
  toColombia: string;
  date: string;
  durationSec: number;
  durationMinutes: number;
  missingPoints: number;
  valueBefore: number;
  valueAfter: number;
  type: GapType;
  explanation: string;
}

export interface AvailabilityIncidentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: string;
  isWeekend?: boolean;
  peerDaysUsed?: number;
  lowBaselineConfidence?: boolean;
  startEpoch: number;
  endEpoch: number;
  troughEpoch: number;
  startColombia: string;
  endColombia: string;
  troughColombia: string;
  durationMinutes: number;
  severity: IncidentSeverity;
  preIncidentPeak: number;
  troughVisibleStores: number;
  expectedBaselineAtTrough: number;
  estimatedLostStoresAtTrough: number;
  maxDropVsBaselinePct: number; // 5-min block max drop % vs LODO same-day-type baseline
  maxDrop10sPct?: number; // 10s point max drop % vs LODO baseline
  maxDropVsPrePeakPct: number;
  avgAvailabilityDuringIncidentPct: number;
  recovered: boolean;
  notes: string;
}

export interface DashboardFilters {
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  timeSlot?: TimeSlotFilter; // all | morning (06-12) | peak (12-18) | evening (18-24)
  dayType?: DayTypeFilter; // all | weekday | weekend
  resolution?: "auto" | Resolution;
  severity?: "all" | IncidentSeverity;
  focusIncidentId?: string;
}

export interface TimeSeriesPoint {
  epoch: number;
  timestampColombia: string;
  date: string;
  timeLabel: string;
  visibleStores: number;
  minStores: number;
  maxStores: number;
  expectedBaseline: number;
  bandP25: number;
  bandP75: number;
  availabilityPct: number;
  deltaVsBaselinePct: number;
  status: "healthy" | "warning" | "critical" | "ramp";
}

export interface OverviewKpis {
  observationsCount: number;
  activeHoursMonitored: number;
  avgVisibleStores: number;
  peakVisibleStores: number;
  peakTimestampColombia: string;
  minActiveVisibleStores: number;
  minActiveTimestampColombia: string;
  relativeAvailabilityPct: number;
  slaCompliancePct: number;
  telemetryCoveragePct: number;
  incidentsTotal: number;
  criticalIncidents: number;
  majorIncidents: number;
  moderateIncidents: number;
  worstIncidentDropPct: number;
  totalDegradedMinutes: number;
  maxEstimatedStoresOfflineAtOnce: number;
}

export interface DiurnalSlotPoint {
  slotIndex: number;
  timeHHMM: string;
  medianStores: number;
  p25Stores: number;
  p75Stores: number;
  meanStores: number;
  weekdayAvgStores: number;
  weekendAvgStores: number;
}

export interface MetricsApiResponse {
  appliedFilters: Required<Omit<DashboardFilters, "focusIncidentId">> & {
    focusIncidentId: string | null;
    effectiveResolution: Resolution;
  };
  meta: CleanAvailabilityDataset["meta"];
  kpis: OverviewKpis;
  timeSeries: TimeSeriesPoint[];
  diurnalProfile: DiurnalSlotPoint[];
  dailyBreakdown: DailySummaryRecord[];
  incidents: AvailabilityIncidentRecord[];
  gaps: TelemetryGapRecord[];
}

export interface ToolExecutionTrace {
  toolName: string;
  args: Record<string, unknown>;
  summary: string;
  durationMs: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  toolTraces?: ToolExecutionTrace[];
  mode?: "gemini-tool-calling" | "deterministic-fallback";
}
