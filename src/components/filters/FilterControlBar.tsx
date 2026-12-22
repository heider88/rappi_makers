"use client";

import React from "react";
import {
  Calendar,
  Clock,
  SlidersHorizontal,
  ZoomIn,
  XCircle,
  RotateCcw,
  AlertTriangle,
  Gauge,
} from "lucide-react";
import type {
  AvailabilityIncidentRecord,
  DashboardFilters,
  DayTypeFilter,
  IncidentSeverity,
  Resolution,
  TimeSlotFilter,
} from "@/types/availability";
import {
  extractTimeFromColombiaTs,
  formatInt,
  formatPct,
  formatShortDate,
  getSeverityConfig,
} from "@/utils/formatters";

const DEFAULT_DATES = [
  "2026-02-01",
  "2026-02-02",
  "2026-02-03",
  "2026-02-04",
  "2026-02-05",
  "2026-02-06",
  "2026-02-07",
  "2026-02-08",
  "2026-02-09",
  "2026-02-10",
  "2026-02-11",
];

const DAY_NAMES: Record<string, string> = {
  "2026-02-01": "Dom 01 Feb",
  "2026-02-02": "Lun 02 Feb",
  "2026-02-03": "Mar 03 Feb",
  "2026-02-04": "Mié 04 Feb",
  "2026-02-05": "Jue 05 Feb",
  "2026-02-06": "Vie 06 Feb",
  "2026-02-07": "Sáb 07 Feb",
  "2026-02-08": "Dom 08 Feb",
  "2026-02-09": "Lun 09 Feb",
  "2026-02-10": "Mar 10 Feb",
  "2026-02-11": "Mié 11 Feb",
};

interface FilterControlBarProps {
  filters: DashboardFilters;
  availableDates?: string[];
  effectiveResolution?: Resolution;
  focusedIncident?: AvailabilityIncidentRecord | null;
  isLoading?: boolean;
  onUpdateFilters: (next: DashboardFilters) => void;
  onExitIncidentZoom: () => void;
}

export function FilterControlBar({
  filters,
  availableDates,
  effectiveResolution,
  focusedIncident,
  isLoading,
  onUpdateFilters,
  onExitIncidentZoom,
}: FilterControlBarProps) {
  const dates = availableDates && availableDates.length > 0 ? availableDates : DEFAULT_DATES;
  const minDate = dates[0];
  const maxDate = dates[dates.length - 1];

  const startDate = filters.startDate ?? minDate;
  const endDate = filters.endDate ?? maxDate;
  const timeSlot = filters.timeSlot ?? "all";
  const dayType = filters.dayType ?? "all";
  const resolution = filters.resolution ?? "auto";
  const severity = filters.severity ?? "all";

  const isFullOverview =
    !filters.focusIncidentId &&
    startDate === minDate &&
    endDate === maxDate &&
    timeSlot === "all" &&
    dayType === "all" &&
    severity === "all" &&
    (resolution === "auto" || !filters.resolution);

  const isPresetInc8 = filters.focusIncidentId === "inc-8";
  const isPresetFeb08 =
    !filters.focusIncidentId && startDate === "2026-02-08" && endDate === "2026-02-08";
  const isPresetFeb02 =
    !filters.focusIncidentId && startDate === "2026-02-02" && endDate === "2026-02-02";

  const handleStartDateChange = (nextStart: string) => {
    const adjustedEnd = nextStart > endDate ? nextStart : endDate;
    onUpdateFilters({
      ...filters,
      startDate: nextStart,
      endDate: adjustedEnd,
      focusIncidentId: undefined,
    });
  };

  const handleEndDateChange = (nextEnd: string) => {
    const adjustedStart = nextEnd < startDate ? nextEnd : startDate;
    onUpdateFilters({
      ...filters,
      startDate: adjustedStart,
      endDate: nextEnd,
      focusIncidentId: undefined,
    });
  };

  return (
    <section className="rounded-2xl bg-[#10121A] border border-white/[0.08] p-5 space-y-4 shadow-xl shadow-black/30">
      {/* Quick Investigation Scenario Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-400 mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#FF441F]" />
            Escenarios rápidos:
          </span>

          <button
            type="button"
            onClick={() =>
              onUpdateFilters({
                startDate: minDate,
                endDate: maxDate,
                timeSlot: "all",
                dayType: "all",
                resolution: "auto",
                severity: "all",
                focusIncidentId: undefined,
              })
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
              isFullOverview
                ? "bg-[#FF441F]/20 border-[#FF441F]/50 text-white shadow-sm shadow-[#FF441F]/15"
                : "bg-[#161924] border-white/[0.08] text-slate-300 hover:text-white hover:border-white/20"
            }`}
          >
            Panorama Completo (11 días)
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateFilters({
                startDate: minDate,
                endDate: maxDate,
                timeSlot: "all",
                dayType: "all",
                severity: "all",
                focusIncidentId: "inc-8",
                resolution: "10s",
              })
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
              isPresetInc8
                ? "bg-[#FF3B5C]/20 border-[#FF3B5C]/50 text-[#FF3B5C] font-semibold shadow-sm shadow-[#FF3B5C]/15"
                : "bg-[#161924] border-white/[0.08] text-slate-300 hover:text-white hover:border-[#FF3B5C]/40"
            }`}
          >
            🔥 Caída anómala 10-Feb (Zoom 10s)
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateFilters({
                startDate: "2026-02-08",
                endDate: "2026-02-08",
                timeSlot: "all",
                dayType: "all",
                severity: "all",
                resolution: "1m",
                focusIncidentId: undefined,
              })
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
              isPresetFeb08
                ? "bg-[#FFB020]/20 border-[#FFB020]/50 text-[#FFB020] font-semibold"
                : "bg-[#161924] border-white/[0.08] text-slate-300 hover:text-white hover:border-[#FFB020]/40"
            }`}
          >
            ⚡ Caída anómala + Hueco 08-Feb
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateFilters({
                startDate: "2026-02-02",
                endDate: "2026-02-02",
                timeSlot: "all",
                dayType: "all",
                severity: "all",
                resolution: "5m",
                focusIncidentId: undefined,
              })
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
              isPresetFeb02
                ? "bg-sky-500/20 border-sky-400/50 text-sky-300 font-semibold"
                : "bg-[#161924] border-white/[0.08] text-slate-300 hover:text-white hover:border-sky-400/40"
            }`}
          >
            📉 Caída anómala Lunes 02-Feb
          </button>
        </div>

        {!isFullOverview && (
          <button
            type="button"
            onClick={() =>
              onUpdateFilters({
                startDate: minDate,
                endDate: maxDate,
                timeSlot: "all",
                dayType: "all",
                resolution: "auto",
                severity: "all",
                focusIncidentId: undefined,
              })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 text-xs font-mono transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            Restablecer
          </button>
        )}
      </div>

      {/* Filter Controls Grid */}
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        {/* Start Date */}
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Calendar className="w-3 h-3 text-[#FF441F]" />
            Fecha Inicio
          </span>
          <select
            value={startDate}
            onChange={(e) => handleStartDateChange(e.target.value)}
            className="h-9 rounded-xl bg-[#161924] border border-white/[0.1] px-2.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-[#FF441F] transition-colors"
          >
            {dates.map((d) => (
              <option key={d} value={d}>
                {DAY_NAMES[d] ?? formatShortDate(d)}
              </option>
            ))}
          </select>
        </label>

        {/* End Date */}
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Calendar className="w-3 h-3 text-[#FF441F]" />
            Fecha Fin
          </span>
          <select
            value={endDate}
            onChange={(e) => handleEndDateChange(e.target.value)}
            className="h-9 rounded-xl bg-[#161924] border border-white/[0.1] px-2.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-[#FF441F] transition-colors"
          >
            {dates.map((d) => (
              <option key={d} value={d}>
                {DAY_NAMES[d] ?? formatShortDate(d)}
              </option>
            ))}
          </select>
        </label>

        {/* Time Slot */}
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Clock className="w-3 h-3 text-[#00E599]" />
            Franja Horaria
          </span>
          <select
            value={timeSlot}
            onChange={(e) =>
              onUpdateFilters({
                ...filters,
                timeSlot: e.target.value as TimeSlotFilter,
              })
            }
            className="h-9 rounded-xl bg-[#161924] border border-white/[0.1] px-2.5 text-xs text-slate-100 focus:outline-none focus:border-[#FF441F] transition-colors"
          >
            <option value="all">Todo el día</option>
            <option value="morning">Mañana 06-12h</option>
            <option value="peak">Pico Comercial 12-18h</option>
            <option value="evening">Noche 18-24h</option>
          </select>
        </label>

        {/* Day Type */}
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Tipo de Día
          </span>
          <select
            value={dayType}
            onChange={(e) =>
              onUpdateFilters({
                ...filters,
                dayType: e.target.value as DayTypeFilter,
              })
            }
            className="h-9 rounded-xl bg-[#161924] border border-white/[0.1] px-2.5 text-xs text-slate-100 focus:outline-none focus:border-[#FF441F] transition-colors"
          >
            <option value="all">Todos</option>
            <option value="weekday">Entre semana</option>
            <option value="weekend">Fin de semana</option>
          </select>
        </label>

        {/* Resolution */}
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span className="inline-flex items-center gap-1">
              <Gauge className="w-3 h-3 text-sky-400" />
              Resolución
            </span>
            {effectiveResolution && (
              <span className="text-[10px] text-[#00E599]">({effectiveResolution})</span>
            )}
          </span>
          <select
            value={resolution}
            onChange={(e) =>
              onUpdateFilters({
                ...filters,
                resolution: e.target.value as "auto" | Resolution,
              })
            }
            className="h-9 rounded-xl bg-[#161924] border border-white/[0.1] px-2.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-[#FF441F] transition-colors"
          >
            <option value="auto">Auto</option>
            <option value="10s">10s (Crudo)</option>
            <option value="1m">1m</option>
            <option value="5m">5m</option>
            <option value="15m">15m</option>
            <option value="1h">1h</option>
            <option value="1d">1d</option>
          </select>
        </label>

        {/* Incident Severity */}
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 text-[#FFB020]" />
            Severidad Inc.
          </span>
          <select
            value={severity}
            onChange={(e) =>
              onUpdateFilters({
                ...filters,
                severity: e.target.value as "all" | IncidentSeverity,
              })
            }
            className="h-9 rounded-xl bg-[#161924] border border-white/[0.1] px-2.5 text-xs text-slate-100 focus:outline-none focus:border-[#FF441F] transition-colors"
          >
            <option value="all">Todas</option>
            <option value="critical">Crítica</option>
            <option value="major">Mayor</option>
            <option value="moderate">Moderada</option>
          </select>
        </label>
      </div>

      {/* Active Incident Zoom Banner */}
      {filters.focusIncidentId && (
        <div className="rounded-xl bg-gradient-to-r from-[#FF3B5C]/15 via-[#FF441F]/10 to-[#161924] border border-[#FF3B5C]/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 animate-fade-up">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FF3B5C]/20 border border-[#FF3B5C]/40 text-[#FF3B5C]">
              <ZoomIn className="w-4 h-4" />
            </span>
            <div className="text-xs min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-semibold text-white">
                  MODO INSPECCIÓN DE CAÍDA ANÓMALA ({filters.focusIncidentId.toUpperCase()})
                </span>
                {focusedIncident && (
                  <span
                    className={`px-2 py-0.5 rounded-full border font-mono text-[10px] ${
                      getSeverityConfig(focusedIncident.severity).badgeClass
                    }`}
                  >
                    {getSeverityConfig(focusedIncident.severity).label}
                  </span>
                )}
                {focusedIncident &&
                  (focusedIncident.lowBaselineConfidence || focusedIncident.isWeekend) && (
                    <span className="px-2 py-0.5 rounded-full bg-[#FFB020]/15 border border-[#FFB020]/40 font-mono text-[10px] text-[#FFB020]">
                      Muestra fin de semana reducida (solo 2 días comparables en línea base)
                    </span>
                  )}
                {isLoading && (
                  <span className="font-mono text-[11px] text-slate-400">Actualizando…</span>
                )}
              </div>
              {focusedIncident ? (
                <p className="font-mono text-[11px] text-slate-300 mt-0.5 truncate">
                  {focusedIncident.dayOfWeek} {formatShortDate(focusedIncident.date)} ·{" "}
                  {extractTimeFromColombiaTs(focusedIncident.startColombia)} →{" "}
                  {extractTimeFromColombiaTs(focusedIncident.endColombia)} COT · Valle:{" "}
                  <span className="text-[#FF3B5C] font-semibold">
                    valor métrica {formatInt(focusedIncident.troughVisibleStores)} (-
                    {formatPct(focusedIncident.maxDropVsBaselinePct)})
                  </span>
                </p>
              ) : (
                <p className="font-mono text-[11px] text-slate-300 mt-0.5">
                  Ventana ampliada de alta resolución (10s) centrada alrededor del evento seleccionado.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onExitIncidentZoom}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#161924] hover:bg-white/10 text-white border border-white/15 font-mono text-xs transition-colors shrink-0"
          >
            <XCircle className="w-3.5 h-3.5 text-[#FF3B5C]" />
            Salir de Zoom
          </button>
        </div>
      )}
    </section>
  );
}
