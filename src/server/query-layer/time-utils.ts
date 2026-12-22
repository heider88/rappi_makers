import type {
  DashboardFilters,
  DayTypeFilter,
  IncidentSeverity,
  Resolution,
  TimeSeriesPoint,
  TimeSlotFilter,
} from "@/types/availability";
import { getDataset } from "./dataset-loader";

const COLOMBIA_OFFSET_SEC = -5 * 3600;
const DAY_NAMES_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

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

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function matchesTimeSlot(hours: number, slot: TimeSlotFilter): boolean {
  if (slot === "all") return true;
  if (slot === "morning") return hours >= 6 && hours < 12;
  if (slot === "peak") return hours >= 12 && hours < 18;
  if (slot === "evening") return hours >= 18 || hours < 1;
  return true;
}

export function matchesDayType(
  isWeekend: boolean,
  dayType: DayTypeFilter
): boolean {
  if (dayType === "all") return true;
  if (dayType === "weekend") return isWeekend;
  return !isWeekend;
}

export function classifyPointStatus(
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

export function normalizeFilters(filters?: DashboardFilters) {
  const ds = getDataset();
  const minDate = ds.meta.dates[0];
  const maxDate = ds.meta.dates[ds.meta.dates.length - 1];

  let startDate =
    filters?.startDate &&
    filters.startDate >= minDate &&
    filters.startDate <= maxDate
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
 * Iterates lossless 10-second observations matching the normalized filters.
 */
export function collectFiltered10sPoints(
  norm: ReturnType<typeof normalizeFilters>,
  paddingMinutesForIncident = 20
): Array<{
  epoch: number;
  val: number;
  parts: ReturnType<typeof epochToColombia>;
}> {
  const ds = getDataset();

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
