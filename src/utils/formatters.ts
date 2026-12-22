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
        badgeClass: "bg-[#FF3B5C]/15 text-[#FF3B5C] border-[#FF3B5C]/35",
        dotClass: "bg-[#FF3B5C]",
        textClass: "text-[#FF3B5C]",
      };
    case "major":
      return {
        label: "Mayor",
        badgeClass: "bg-[#FFB020]/15 text-[#FFB020] border-[#FFB020]/35",
        dotClass: "bg-[#FFB020]",
        textClass: "text-[#FFB020]",
      };
    case "moderate":
      return {
        label: "Moderada",
        badgeClass: "bg-sky-400/15 text-sky-300 border-sky-400/30",
        dotClass: "bg-sky-400",
        textClass: "text-sky-300",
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
        badgeClass: "bg-[#00E599]/15 text-[#00E599] border-[#00E599]/30",
        dotColor: "#00E599",
      };
    case "warning":
      return {
        label: "Degradación",
        badgeClass: "bg-[#FFB020]/15 text-[#FFB020] border-[#FFB020]/30",
        dotColor: "#FFB020",
      };
    case "critical":
      return {
        label: "Crítico",
        badgeClass: "bg-[#FF3B5C]/15 text-[#FF3B5C] border-[#FF3B5C]/35",
        dotColor: "#FF3B5C",
      };
    case "ramp":
      return {
        label: "Rampa Nocturna/Apertura",
        badgeClass: "bg-slate-500/20 text-slate-300 border-slate-400/25",
        dotColor: "#94A3B8",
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
        badgeClass: "bg-[#FF3B5C]/15 text-[#FF3B5C] border-[#FF3B5C]/35",
      };
    case "intraday_dropout":
      return {
        label: "Micro-corte Intradía",
        badgeClass: "bg-[#FFB020]/15 text-[#FFB020] border-[#FFB020]/35",
      };
    case "overnight_schedule":
      return {
        label: "Hueco Nocturno Recurrente",
        badgeClass: "bg-slate-500/15 text-slate-300 border-white/10",
      };
  }
}
