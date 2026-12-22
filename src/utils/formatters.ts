import type { GapType, IncidentSeverity, TimeSeriesPoint } from "@/types/availability";

const esCoInt = new Intl.NumberFormat("es-CO", {
  maximumFractionDigits: 0,
});

const esCoDec1 = new Intl.NumberFormat("es-CO", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const esCoDec2 = new Intl.NumberFormat("es-CO", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInt(value: number | undefined | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return "—";
  return esCoInt.format(Math.round(value));
}

export function formatPct(value: number | undefined | null, decimals: 1 | 2 = 1): string {
  if (value === undefined || value === null || Number.isNaN(value)) return "—";
  return `${decimals === 2 ? esCoDec2.format(value) : esCoDec1.format(value)}%`;
}

export function formatSignedPct(value: number | undefined | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${esCoDec1.format(value)}%`;
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const months: Record<string, string> = {
    "01": "Ene",
    "02": "Feb",
    "03": "Mar",
    "04": "Abr",
    "05": "May",
    "06": "Jun",
    "07": "Jul",
    "08": "Ago",
    "09": "Sep",
    "10": "Oct",
    "11": "Nov",
    "12": "Dic",
  };
  return `${parts[2]} ${months[parts[1]] ?? parts[1]}`;
}

export function formatDurationSec(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours > 0) {
    return `${hours}h ${mins > 0 ? `${mins}m` : ""}${secs > 0 ? ` ${secs}s` : ""}`.trim();
  }
  return `${mins}m${secs > 0 ? ` ${secs}s` : ""}`;
}

export function formatDurationMinutes(minutes: number): string {
  if (minutes < 1) {
    return `${Math.round(minutes * 60)}s`;
  }
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${esCoDec1.format(minutes)} min`;
}

export function extractTimeFromColombiaTs(ts: string): string {
  if (!ts) return "";
  const parts = ts.split(" ");
  return parts.length > 1 ? parts[1] : ts;
}

export function getSeverityConfig(severity: IncidentSeverity): {
  label: string;
  badgeClass: string;
  dotClass: string;
  textClass: string;
} {
  switch (severity) {
    case "critical":
      return {
        label: "Crítica",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200 font-semibold",
        dotClass: "bg-rose-600",
        textClass: "text-rose-700",
      };
    case "major":
      return {
        label: "Mayor",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200 font-semibold",
        dotClass: "bg-amber-600",
        textClass: "text-amber-700",
      };
    case "moderate":
      return {
        label: "Moderada",
        badgeClass: "bg-sky-50 text-sky-700 border-sky-200 font-semibold",
        dotClass: "bg-sky-600",
        textClass: "text-sky-700",
      };
  }
}

export function getStatusConfig(status: TimeSeriesPoint["status"]): {
  label: string;
  badgeClass: string;
  dotColor: string;
} {
  switch (status) {
    case "healthy":
      return {
        label: "Saludable",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold",
        dotColor: "#059669",
      };
    case "warning":
      return {
        label: "Degradación",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200 font-semibold",
        dotColor: "#D97706",
      };
    case "critical":
      return {
        label: "Crítico",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200 font-semibold",
        dotColor: "#E11D48",
      };
    case "ramp":
      return {
        label: "Rampa Nocturna/Apertura",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
        dotColor: "#64748B",
      };
  }
}

export function getGapTypeConfig(type: GapType): {
  label: string;
  badgeClass: string;
} {
  switch (type) {
    case "missing_export_hour":
      return {
        label: "Hora Faltante de Exportación",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200 font-semibold",
      };
    case "intraday_dropout":
      return {
        label: "Micro-corte Intradía",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200 font-semibold",
      };
    case "overnight_schedule":
      return {
        label: "Hueco Nocturno Recurrente",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
      };
  }
}
