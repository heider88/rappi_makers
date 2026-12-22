import { NextRequest, NextResponse } from "next/server";
import { getDashboardPayload } from "@/server/query-layer";
import type {
  DashboardFilters,
  DayTypeFilter,
  IncidentSeverity,
  Resolution,
  TimeSlotFilter,
} from "@/types/availability";

export const runtime = "nodejs";

const VALID_SLOTS = new Set<TimeSlotFilter>([
  "all",
  "morning",
  "peak",
  "evening",
]);
const VALID_DAY_TYPES = new Set<DayTypeFilter>(["all", "weekday", "weekend"]);
const VALID_RESOLUTIONS = new Set<"auto" | Resolution>([
  "auto",
  "10s",
  "1m",
  "5m",
  "15m",
  "1h",
  "1d",
]);
const VALID_SEVERITIES = new Set<"all" | IncidentSeverity>([
  "all",
  "critical",
  "major",
  "moderate",
]);

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;

    const rawSlot = sp.get("timeSlot") as TimeSlotFilter | null;
    const rawDayType = sp.get("dayType") as DayTypeFilter | null;
    const rawRes = sp.get("resolution") as ("auto" | Resolution) | null;
    const rawSev = sp.get("severity") as ("all" | IncidentSeverity) | null;

    const filters: DashboardFilters = {
      startDate: sp.get("startDate") || undefined,
      endDate: sp.get("endDate") || undefined,
      timeSlot: rawSlot && VALID_SLOTS.has(rawSlot) ? rawSlot : "all",
      dayType: rawDayType && VALID_DAY_TYPES.has(rawDayType) ? rawDayType : "all",
      resolution: rawRes && VALID_RESOLUTIONS.has(rawRes) ? rawRes : "auto",
      severity: rawSev && VALID_SEVERITIES.has(rawSev) ? rawSev : "all",
      focusIncidentId: sp.get("focusIncidentId") || undefined,
    };

    const payload = getDashboardPayload(filters);
    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=30, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    console.error("[/api/metrics] Error:", error);
    return NextResponse.json(
      {
        error: "Error al calcular métricas desde la capa de consultas.",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
