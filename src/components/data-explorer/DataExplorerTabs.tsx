"use client";

import React, { useMemo, useState } from "react";
import type {
  AvailabilityIncidentRecord,
  CleanAvailabilityDataset,
  DailySummaryRecord,
  TelemetryGapRecord,
} from "@/types/availability";
import {
  extractTimeFromColombiaTs,
  formatDurationMinutes,
  formatDurationSec,
  formatInt,
  formatPct,
  formatShortDate,
  getGapTypeConfig,
  getSeverityConfig,
} from "@/utils/formatters";

type ExplorerTab = "incidents" | "daily" | "gaps";
type GapFilterMode = "unplanned" | "overnight" | "all";

interface DataExplorerTabsProps {
  incidents: AvailabilityIncidentRecord[];
  dailyBreakdown: DailySummaryRecord[];
  gaps: TelemetryGapRecord[];
  cleaningAudit?: CleanAvailabilityDataset["meta"]["cleaningAudit"];
  focusIncidentId?: string | null;
  activeStartDate?: string;
  activeEndDate?: string;
  onZoomIncident: (incidentId: string) => void;
  onAskAiAboutIncident: (incident: AvailabilityIncidentRecord) => void;
  onFilterSingleDate: (date: string) => void;
}

export function DataExplorerTabs({
  incidents,
  dailyBreakdown,
  gaps,
  cleaningAudit,
  focusIncidentId,
  activeStartDate,
  activeEndDate,
  onZoomIncident,
  onAskAiAboutIncident,
  onFilterSingleDate,
}: DataExplorerTabsProps) {
  const [activeTab, setActiveTab] = useState<ExplorerTab>("incidents");
  const [gapFilter, setGapFilter] = useState<GapFilterMode>("unplanned");

  const unplannedGaps = useMemo(
    () => gaps.filter((g) => g.type !== "overnight_schedule"),
    [gaps]
  );
  const overnightGaps = useMemo(
    () => gaps.filter((g) => g.type === "overnight_schedule"),
    [gaps]
  );

  const visibleGaps = useMemo(() => {
    if (gapFilter === "unplanned") return unplannedGaps;
    if (gapFilter === "overnight") return overnightGaps;
    return gaps;
  }, [gapFilter, gaps, unplannedGaps, overnightGaps]);

  const isolatedDate =
    activeStartDate && activeStartDate === activeEndDate ? activeStartDate : null;

  return (
    <section className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
      {/* Tabs Header */}
      <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("incidents")}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === "incidents"
                ? "bg-[#FF441F] text-white shadow-sm"
                : "bg-white text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            <span>Incidentes y Caídas</span>
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                activeTab === "incidents"
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {incidents.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("daily")}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === "daily"
                ? "bg-[#FF441F] text-white shadow-sm"
                : "bg-white text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            <span>Resumen Diario</span>
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                activeTab === "daily"
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {dailyBreakdown.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("gaps")}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === "gaps"
                ? "bg-[#FF441F] text-white shadow-sm"
                : "bg-white text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            <span>Brechas y Auditoría de Datos</span>
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                activeTab === "gaps"
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {gaps.length}
            </span>
          </button>
        </div>

        <span className="font-mono text-[11px] text-slate-500 hidden md:inline">
          Timestamps expresados en Hora Oficial de Colombia (COT / GMT-5)
        </span>
      </div>

      {/* TAB 1: INCIDENTS */}
      {activeTab === "incidents" && (
        <div className="p-4 sm:p-5">
          {incidents.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 py-10 text-center font-mono text-xs text-slate-500">
              No se detectaron caídas anómalas bajo los filtros actuales de fecha, franja o severidad.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="border-b border-slate-200 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3">ID / Severidad</th>
                    <th className="py-2.5 px-3">Fecha y Ventana (COT)</th>
                    <th className="py-2.5 px-3">Duración y Estado</th>
                    <th className="py-2.5 px-3">Pico Previo a Valle</th>
                    <th className="py-2.5 px-3">Caída Valor Métrica</th>
                    <th className="py-2.5 px-3">% Caída vs Base</th>
                    <th className="py-2.5 px-3">Diagnóstico</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {incidents.map((inc) => {
                    const sev = getSeverityConfig(inc.severity);
                    const isFocused = focusIncidentId === inc.id;
                    return (
                      <tr
                        key={inc.id}
                        className={`transition-colors ${
                          isFocused
                            ? "bg-[#FF441F]/[0.06]"
                            : "hover:bg-slate-50/90"
                        }`}
                      >
                        <td className="py-3 px-3 align-top">
                          <div className="flex flex-col items-start gap-1">
                            <span className="font-mono text-[11px] font-bold text-slate-900 uppercase">
                              {inc.id}
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full border font-mono text-[10px] ${sev.badgeClass}`}
                            >
                              {sev.label}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {inc.dayOfWeek} {formatShortDate(inc.date)}
                          </div>
                          <div className="text-[11px] text-slate-700 mt-0.5">
                            {extractTimeFromColombiaTs(inc.startColombia)} a{" "}
                            {extractTimeFromColombiaTs(inc.endColombia)}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            Valle: {extractTimeFromColombiaTs(inc.troughColombia)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono text-slate-800 tabular-nums">
                          <div className="font-medium">{formatDurationMinutes(inc.durationMinutes)}</div>
                          <div className="text-[10px] mt-0.5">
                            {inc.recovered ? (
                              <span className="text-emerald-700 font-medium">Estado: recuperado</span>
                            ) : (
                              <span className="text-amber-700 font-medium">Estado: previo a hueco</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono tabular-nums">
                          <div className="text-slate-800">
                            {formatInt(inc.preIncidentPeak)}{" "}
                            <span className="text-slate-400">a</span>{" "}
                            <span className={`font-bold ${sev.textClass}`}>
                              {formatInt(inc.troughVisibleStores)}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            Esperado: {formatInt(inc.expectedBaselineAtTrough)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            -{formatInt(inc.estimatedLostStoresAtTrough)}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            valor métrica · disp. {formatPct(inc.avgAvailabilityDuringIncidentPct, 1)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono tabular-nums">
                          <span className={`text-sm font-bold ${sev.textClass}`}>
                            -{formatPct(inc.maxDropVsBaselinePct, 1)}
                          </span>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            vs pico: -{formatPct(inc.maxDropVsPrePeakPct, 1)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top max-w-[260px]">
                          {(inc.lowBaselineConfidence || inc.isWeekend) && (
                            <div className="mb-1.5 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 font-mono text-[10px] font-medium text-amber-800 leading-snug">
                              Aviso: muestra fin de semana reducida (solo 2 días comparables en línea base)
                            </div>
                          )}
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {inc.notes}
                          </p>
                        </td>

                        <td className="py-3 px-3 align-top text-right">
                          <div className="flex flex-col sm:flex-row items-end sm:items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onZoomIncident(inc.id)}
                              className={`px-2.5 py-1.5 rounded-lg font-mono text-[11px] font-semibold border transition-all ${
                                isFocused
                                  ? "bg-[#FF441F] text-white border-[#FF441F]"
                                  : "bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border-slate-200"
                              }`}
                            >
                              Zoom 10s
                            </button>

                            <button
                              type="button"
                              onClick={() => onAskAiAboutIncident(inc)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#FF441F]/10 hover:bg-[#FF441F]/20 text-[#D92E0F] border border-[#FF441F]/30 font-mono text-[11px] font-semibold transition-all"
                            >
                              Preguntar a IA
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DAILY BREAKDOWN */}
      {activeTab === "daily" && (
        <div className="p-4 sm:p-5 space-y-3 overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[880px]">
            <thead>
              <tr className="border-b border-slate-200 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Jornada</th>
                <th className="py-2.5 px-3">Cobertura</th>
                <th className="py-2.5 px-3">Prom. Valor Métrica</th>
                <th className="py-2.5 px-3">Valor Máx. (Hora)</th>
                <th className="py-2.5 px-3">Mín. Activo (Hora)</th>
                <th className="py-2.5 px-3">Disp. Relativa</th>
                <th className="py-2.5 px-3">Tiempo sobre el 85 % de lo esperado</th>
                <th className="py-2.5 px-3">Peor Caída</th>
                <th className="py-2.5 px-3">Caídas</th>
                <th className="py-2.5 px-3 text-right">Filtro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs tabular-nums">
              {dailyBreakdown.map((day) => {
                const isSelected = isolatedDate === day.date;
                return (
                  <tr
                    key={day.date}
                    className={`transition-colors ${
                      isSelected ? "bg-[#FF441F]/[0.06]" : "hover:bg-slate-50/90"
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-900">
                          {day.dayOfWeek} {formatShortDate(day.date)}
                        </span>
                        {day.isWeekend && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] text-slate-600">
                            Fin de semana
                          </span>
                        )}
                        {day.isPartialDay && (
                          <span
                            className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800"
                            title={
                              day.partialDayNote ??
                              `Día parcial: termina a las ${day.lastTime} COT; promedio bruto no comparable con días completos.`
                            }
                          >
                            Día parcial (hasta 15:00)
                          </span>
                        )}
                      </div>
                      {day.isPartialDay && (
                        <div className="text-[10px] text-amber-700 mt-1">
                          Corte 15:00:00 COT · promedio no comparable con días completos
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          day.telemetryCoveragePct >= 99
                            ? "text-emerald-700 font-semibold"
                            : "text-amber-700 font-semibold"
                        }
                      >
                        {formatPct(day.telemetryCoveragePct, 1)}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {formatInt(day.observationsCount)} pts
                      </span>
                    </td>

                    <td className="py-2.5 px-3 text-slate-800">
                      <span>{formatInt(day.avgVisibleStores)}</span>
                      {day.isPartialDay && (
                        <span className="block text-[10px] text-amber-700 font-semibold mt-0.5">
                          (parcial 15:00)
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3">
                      <span className="text-slate-900 font-semibold">
                        {formatInt(day.peakVisibleStores)}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {day.peakTime.slice(0, 5)} COT
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          day.minActiveVisibleStores < 5000
                            ? "text-rose-700 font-bold"
                            : "text-slate-800"
                        }
                      >
                        {formatInt(day.minActiveVisibleStores)}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {day.minActiveTime.slice(0, 5)} COT
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          day.avgRelativeAvailabilityPct >= 97
                            ? "text-emerald-700 font-semibold"
                            : day.avgRelativeAvailabilityPct >= 94
                            ? "text-slate-800"
                            : "text-amber-700 font-semibold"
                        }
                      >
                        {formatPct(day.avgRelativeAvailabilityPct, 2)}
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          day.slaCompliancePct >= 98
                            ? "text-emerald-700 font-medium"
                            : day.slaCompliancePct >= 93
                            ? "text-amber-700 font-medium"
                            : "text-rose-700 font-semibold"
                        }
                      >
                        {formatPct(day.slaCompliancePct, 1)}
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          Math.abs(day.worstDropPct) >= 45
                            ? "text-rose-700 font-bold"
                            : Math.abs(day.worstDropPct) >= 20
                            ? "text-amber-700 font-semibold"
                            : "text-slate-600"
                        }
                      >
                        {day.worstDropPct > 0
                          ? `-${formatPct(day.worstDropPct, 1)}`
                          : formatPct(day.worstDropPct, 1)}
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      {day.incidentCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                          {day.incidentCount} {day.incidentCount === 1 ? "caída" : "caídas"}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">
                          0 (sin caídas)
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onFilterSingleDate(day.date)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                          isSelected
                            ? "bg-[#FF441F] text-white border-[#FF441F]"
                            : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        {isSelected ? "Día activo" : "Filtrar"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-slate-800">
            <p className="leading-relaxed">
              <strong className="font-semibold text-amber-800">
                Advertencia sobre 2026-02-11 — Día parcial (hasta 15:00):
              </strong>{" "}
              La jornada <span className="font-mono font-semibold text-slate-900">2026-02-11</span> termina a las{" "}
              <span className="font-mono font-semibold text-slate-900">15:00:00 COT</span> (<strong>día parcial</strong>) y su promedio bruto del valor de la métrica de tiendas visibles{" "}
              <strong className="text-amber-800">no es comparable con días completos</strong>.
            </p>
          </div>
        </div>
      )}

      {/* TAB 3: GAPS & DATA CLEANING AUDIT */}
      {activeTab === "gaps" && (
        <div className="p-4 sm:p-5 space-y-4">
          {cleaningAudit && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs">
                <div className="font-semibold text-slate-900">
                  Deduplicación Exacta y Sin Conflictos
                </div>
                <p className="text-slate-600 mt-0.5 leading-relaxed">
                  <span className="font-mono font-semibold text-slate-900">
                    {formatInt(cleaningAudit.rawCsvFilesScanned)} CSVs
                  </span>{" "}
                  procesados a{" "}
                  <span className="font-mono font-semibold text-amber-700">
                    {cleaningAudit.exactDuplicateFilesRemoved.length} clones SHA-256
                  </span>{" "}
                  y{" "}
                  <span className="font-mono font-semibold text-sky-700">
                    {formatInt(cleaningAudit.overlappingObservationsDeduplicated)} traslapes
                  </span>{" "}
                  fusionados con{" "}
                  <span className="font-mono text-emerald-700 font-bold">
                    {cleaningAudit.valueConflictsOnOverlap} discrepancias
                  </span>
                  .
                </p>
              </div>

              <div className="rounded-xl bg-rose-50/60 border border-rose-200 p-3.5 text-xs">
                <div className="font-semibold text-slate-900">
                  Hallazgo Crítico: Hora Faltante 08-Feb 19:00 COT
                </div>
                <p className="text-slate-600 mt-0.5 leading-relaxed">
                  Brecha de{" "}
                  <span className="font-mono text-rose-700 font-bold">59m 40s</span>{" "}
                  (19:00:00 a 19:59:40, ~357 muestras) justo tras la caída vespertina del domingo 8 de febrero, más 6 micro-cortes intradía.
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs">
                <div className="font-semibold text-slate-900">
                  Huecos Nocturnos Recurrentes (~00:06–06:11 COT)
                </div>
                <p className="text-slate-600 mt-0.5 leading-relaxed">
                  La serie registra intervalos sin muestras cada madrugada entre{" "}
                  <span className="font-mono font-semibold text-slate-900">~00:06 y ~06:11 COT</span> (
                  {cleaningAudit.scheduledOvernightBlackouts} huecos nocturnos recurrentes; el CSV no documenta si fueron programados).
                </p>
              </div>
            </div>
          )}

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGapFilter("unplanned")}
                className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition-all ${
                  gapFilter === "unplanned"
                    ? "bg-rose-600 border-rose-600 text-white font-semibold shadow-sm"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                Brechas no planificadas ({unplannedGaps.length})
              </button>

              <button
                type="button"
                onClick={() => setGapFilter("overnight")}
                className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition-all ${
                  gapFilter === "overnight"
                    ? "bg-sky-600 border-sky-600 text-white font-semibold shadow-sm"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                Huecos nocturnos recurrentes ({overnightGaps.length})
              </button>

              <button
                type="button"
                onClick={() => setGapFilter("all")}
                className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition-all ${
                  gapFilter === "all"
                    ? "bg-slate-900 border-slate-900 text-white font-semibold shadow-sm"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                Todas ({gaps.length})
              </button>
            </div>
          </div>

          {/* Gaps Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Clasificación</th>
                  <th className="py-2.5 px-3">Inicio Hueco (COT)</th>
                  <th className="py-2.5 px-3">Reanudación (COT)</th>
                  <th className="py-2.5 px-3">Duración</th>
                  <th className="py-2.5 px-3">Puntos Faltantes</th>
                  <th className="py-2.5 px-3">Valor Métrica Antes a Después</th>
                  <th className="py-2.5 px-3">Explicación Técnica</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {visibleGaps.map((gap) => {
                  const cfg = getGapTypeConfig(gap.type);
                  return (
                    <tr key={gap.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-2.5 px-3 align-top">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border font-mono text-[10px] ${cfg.badgeClass}`}
                        >
                          {cfg.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-800 tabular-nums">
                        {gap.fromColombia}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-800 tabular-nums">
                        {gap.toColombia}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono font-semibold text-slate-900 tabular-nums">
                        {formatDurationSec(gap.durationSec)}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-700 tabular-nums">
                        {formatInt(gap.missingPoints)}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-700 tabular-nums">
                        {formatInt(gap.valueBefore)} a {formatInt(gap.valueAfter)}
                      </td>
                      <td className="py-2.5 px-3 align-top text-slate-600 max-w-[290px] leading-relaxed">
                        {gap.explanation}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
