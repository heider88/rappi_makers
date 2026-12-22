"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  DatabaseZap,
  ZoomIn,
  Sparkles,
  Filter,
  CheckCircle2,
  Clock,
  FileCheck2,
} from "lucide-react";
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
    <section className="rounded-2xl bg-[#10121A] border border-white/[0.08] overflow-hidden shadow-xl shadow-black/30">
      {/* Tabs Header */}
      <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-[#12151F]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("incidents")}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === "incidents"
                ? "bg-[#FF441F] text-white shadow-md shadow-[#FF441F]/20"
                : "bg-[#161924] text-slate-300 hover:text-white border border-white/[0.06]"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Incidentes y Caídas</span>
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                activeTab === "incidents"
                  ? "bg-black/25 text-white"
                  : "bg-white/[0.07] text-slate-300"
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
                ? "bg-[#FF441F] text-white shadow-md shadow-[#FF441F]/20"
                : "bg-[#161924] text-slate-300 hover:text-white border border-white/[0.06]"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Resumen Diario</span>
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                activeTab === "daily"
                  ? "bg-black/25 text-white"
                  : "bg-white/[0.07] text-slate-300"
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
                ? "bg-[#FF441F] text-white shadow-md shadow-[#FF441F]/20"
                : "bg-[#161924] text-slate-300 hover:text-white border border-white/[0.06]"
            }`}
          >
            <DatabaseZap className="w-3.5 h-3.5" />
            <span>Brechas & Auditoría de Datos</span>
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] ${
                activeTab === "gaps"
                  ? "bg-black/25 text-white"
                  : "bg-white/[0.07] text-slate-300"
              }`}
            >
              {gaps.length}
            </span>
          </button>
        </div>

        <span className="font-mono text-[11px] text-slate-400 hidden md:inline">
          Timestamps expresados en Hora Oficial de Colombia (COT / GMT-5)
        </span>
      </div>

      {/* TAB 1: INCIDENTS */}
      {activeTab === "incidents" && (
        <div className="p-4 sm:p-5">
          {incidents.length === 0 ? (
            <div className="rounded-xl bg-[#161924]/50 border border-dashed border-white/10 py-10 text-center font-mono text-xs text-slate-400">
              No se detectaron incidentes bajo los filtros actuales de fecha, franja o severidad.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 px-3">ID / Severidad</th>
                    <th className="py-2.5 px-3">Fecha & Ventana (COT)</th>
                    <th className="py-2.5 px-3">Duración</th>
                    <th className="py-2.5 px-3">Pico Previo → Valle</th>
                    <th className="py-2.5 px-3">Caída Valor Métrica</th>
                    <th className="py-2.5 px-3">% Caída vs Base</th>
                    <th className="py-2.5 px-3">Diagnóstico</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {incidents.map((inc) => {
                    const sev = getSeverityConfig(inc.severity);
                    const isFocused = focusIncidentId === inc.id;
                    return (
                      <tr
                        key={inc.id}
                        className={`transition-colors ${
                          isFocused
                            ? "bg-[#FF441F]/12"
                            : "hover:bg-[#161924]/80"
                        }`}
                      >
                        <td className="py-3 px-3 align-top">
                          <div className="flex flex-col items-start gap-1">
                            <span className="font-mono text-[11px] font-bold text-white uppercase">
                              {inc.id}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-mono text-[10px] ${sev.badgeClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${sev.dotClass}`} />
                              {sev.label}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono tabular-nums">
                          <div className="font-semibold text-white">
                            {inc.dayOfWeek} {formatShortDate(inc.date)}
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5">
                            {extractTimeFromColombiaTs(inc.startColombia)} →{" "}
                            {extractTimeFromColombiaTs(inc.endColombia)}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Valle: {extractTimeFromColombiaTs(inc.troughColombia)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono text-slate-200 tabular-nums">
                          <div>{formatDurationMinutes(inc.durationMinutes)}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {inc.recovered ? (
                              <span className="text-[#00E599]">Recuperado</span>
                            ) : (
                              <span className="text-[#FFB020]">Previo a corte</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono tabular-nums">
                          <div className="text-slate-200">
                            {formatInt(inc.preIncidentPeak)}{" "}
                            <span className="text-slate-500">→</span>{" "}
                            <span className={`font-bold ${sev.textClass}`}>
                              {formatInt(inc.troughVisibleStores)}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Esperado: {formatInt(inc.expectedBaselineAtTrough)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono tabular-nums">
                          <div className="font-semibold text-white">
                            -{formatInt(inc.estimatedLostStoresAtTrough)}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            valor métrica · disp. {formatPct(inc.avgAvailabilityDuringIncidentPct, 1)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top font-mono tabular-nums">
                          <span className={`text-sm font-bold ${sev.textClass}`}>
                            -{formatPct(inc.maxDropVsBaselinePct, 1)}
                          </span>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            vs pico: -{formatPct(inc.maxDropVsPrePeakPct, 1)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top max-w-[260px]">
                          {(inc.lowBaselineConfidence || inc.isWeekend) && (
                            <div className="mb-1.5 inline-flex items-start gap-1.5 px-2 py-1 rounded-lg bg-[#FFB020]/15 border border-[#FFB020]/40 font-mono text-[10px] text-[#FFB020] leading-snug">
                              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                              <span>
                                Muestra fin de semana reducida (solo 2 días comparables en línea base)
                              </span>
                            </div>
                          )}
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {inc.notes}
                          </p>
                        </td>

                        <td className="py-3 px-3 align-top text-right">
                          <div className="flex flex-col sm:flex-row items-end sm:items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onZoomIncident(inc.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-mono text-[11px] font-medium border transition-all ${
                                isFocused
                                  ? "bg-[#FF441F] text-white border-[#FF441F]"
                                  : "bg-[#161924] hover:bg-[#1D2130] text-slate-200 hover:text-white border-white/[0.1]"
                              }`}
                            >
                              <ZoomIn className="w-3 h-3 text-[#FF6B4A]" />
                              Zoom 10s
                            </button>

                            <button
                              type="button"
                              onClick={() => onAskAiAboutIncident(inc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FF441F]/15 hover:bg-[#FF441F]/25 text-[#FF6B4A] hover:text-white border border-[#FF441F]/35 font-mono text-[11px] font-medium transition-all"
                            >
                              <Sparkles className="w-3 h-3" />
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
              <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-wider text-slate-400">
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
            <tbody className="divide-y divide-white/[0.06] font-mono text-xs tabular-nums">
              {dailyBreakdown.map((day) => {
                const isSelected = isolatedDate === day.date;
                return (
                  <tr
                    key={day.date}
                    className={`transition-colors ${
                      isSelected ? "bg-[#FF441F]/12" : "hover:bg-[#161924]/80"
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-white">
                          {day.dayOfWeek} {formatShortDate(day.date)}
                        </span>
                        {day.isWeekend && (
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[10px] text-slate-300">
                            FDS
                          </span>
                        )}
                        {day.isPartialDay && (
                          <span
                            className="px-2 py-0.5 rounded bg-[#FFB020]/20 border border-[#FFB020]/45 text-[10px] font-semibold text-[#FFB020]"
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
                        <div className="text-[10px] text-[#FFB020]/90 mt-1">
                          Corte 15:00:00 COT · promedio no comparable con días completos
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          day.telemetryCoveragePct >= 99
                            ? "text-[#00E599]"
                            : "text-[#FFB020] font-semibold"
                        }
                      >
                        {formatPct(day.telemetryCoveragePct, 1)}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {formatInt(day.observationsCount)} pts
                      </span>
                    </td>

                    <td className="py-2.5 px-3 text-slate-200">
                      <span>{formatInt(day.avgVisibleStores)}</span>
                      {day.isPartialDay && (
                        <span className="block text-[10px] text-[#FFB020] font-semibold mt-0.5">
                          (parcial 15:00)
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3">
                      <span className="text-white font-semibold">
                        {formatInt(day.peakVisibleStores)}
                      </span>
                      <span className="block text-[10px] text-slate-400">
                        {day.peakTime.slice(0, 5)} COT
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          day.minActiveVisibleStores < 5000
                            ? "text-[#FF3B5C] font-bold"
                            : "text-slate-200"
                        }
                      >
                        {formatInt(day.minActiveVisibleStores)}
                      </span>
                      <span className="block text-[10px] text-slate-400">
                        {day.minActiveTime.slice(0, 5)} COT
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          day.avgRelativeAvailabilityPct >= 97
                            ? "text-[#00E599] font-semibold"
                            : day.avgRelativeAvailabilityPct >= 94
                            ? "text-slate-100"
                            : "text-[#FFB020] font-semibold"
                        }
                      >
                        {formatPct(day.avgRelativeAvailabilityPct, 2)}
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          day.slaCompliancePct >= 98
                            ? "text-[#00E599]"
                            : day.slaCompliancePct >= 93
                            ? "text-[#FFB020]"
                            : "text-[#FF3B5C] font-semibold"
                        }
                      >
                        {formatPct(day.slaCompliancePct, 1)}
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={
                          Math.abs(day.worstDropPct) >= 45
                            ? "text-[#FF3B5C] font-bold"
                            : Math.abs(day.worstDropPct) >= 20
                            ? "text-[#FFB020]"
                            : "text-slate-300"
                        }
                      >
                        {day.worstDropPct > 0
                          ? `-${formatPct(day.worstDropPct, 1)}`
                          : formatPct(day.worstDropPct, 1)}
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      {day.incidentCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#FF441F]/15 border border-[#FF441F]/35 text-[#FF6B4A] font-semibold">
                          {day.incidentCount}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#00E599]">
                          <CheckCircle2 className="w-3.5 h-3.5" />0
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onFilterSingleDate(day.date)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                          isSelected
                            ? "bg-[#FF441F] text-white border-[#FF441F]"
                            : "bg-[#161924] hover:bg-white/10 text-slate-300 border-white/[0.1]"
                        }`}
                      >
                        <Filter className="w-3 h-3" />
                        {isSelected ? "Día activo" : "Filtrar"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="rounded-xl bg-[#FFB020]/10 border border-[#FFB020]/30 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-slate-200">
            <AlertTriangle className="w-4 h-4 text-[#FFB020] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="font-semibold text-[#FFB020]">
                Advertencia sobre 2026-02-11 — Día parcial (hasta 15:00):
              </strong>{" "}
              La jornada <span className="font-mono text-white">2026-02-11</span> termina a las{" "}
              <span className="font-mono text-white">15:00:00 COT</span> (<strong>día parcial</strong>) y su promedio bruto del valor de la métrica de tiendas visibles{" "}
              <strong className="text-[#FFB020]">no es comparable con días completos</strong>.
            </p>
          </div>
        </div>
      )}

      {/* TAB 3: GAPS & DATA CLEANING AUDIT */}
      {activeTab === "gaps" && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Top Audit Strip */}
          {cleaningAudit && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#161924] border border-white/[0.08] p-3.5 flex items-start gap-3">
                <FileCheck2 className="w-4 h-4 text-[#00E599] shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-semibold text-white">
                    Deduplicación Exacta & Sin Conflictos
                  </div>
                  <p className="text-slate-400 mt-0.5 leading-relaxed">
                    <span className="font-mono text-slate-200">
                      {formatInt(cleaningAudit.rawCsvFilesScanned)} CSVs
                    </span>{" "}
                    procesados →{" "}
                    <span className="font-mono text-[#FFB020]">
                      {cleaningAudit.exactDuplicateFilesRemoved.length} clones SHA-256
                    </span>{" "}
                    y{" "}
                    <span className="font-mono text-sky-300">
                      {formatInt(cleaningAudit.overlappingObservationsDeduplicated)} traslapes
                    </span>{" "}
                    fusionados con{" "}
                    <span className="font-mono text-[#00E599] font-semibold">
                      {cleaningAudit.valueConflictsOnOverlap} discrepancias
                    </span>
                    .
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#161924] border border-[#FF3B5C]/30 p-3.5 flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-[#FF3B5C] shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-semibold text-white">
                    Hallazgo Crítico: Hora Faltante 08-Feb 19:00 COT
                  </div>
                  <p className="text-slate-400 mt-0.5 leading-relaxed">
                    Brecha de{" "}
                    <span className="font-mono text-[#FF3B5C] font-semibold">59m 40s</span>{" "}
                    (19:00:00 → 19:59:40, ~357 muestras) justo tras la caída vespertina del domingo 8 de febrero, más 6 micro-cortes intradía de 20s–50s.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#161924] border border-white/[0.08] p-3.5 flex items-start gap-3">
                <Clock className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-semibold text-white">
                    Huecos Nocturnos Recurrentes (~00:06–06:11 COT)
                  </div>
                  <p className="text-slate-400 mt-0.5 leading-relaxed">
                    La serie registra intervalos sin muestras cada madrugada entre{" "}
                    <span className="font-mono text-slate-200">~00:06 y ~06:11 COT</span> (
                    {cleaningAudit.scheduledOvernightBlackouts} huecos nocturnos recurrentes; el CSV no documenta si fueron programados).
                  </p>
                </div>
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
                    ? "bg-[#FF3B5C]/20 border-[#FF3B5C]/45 text-[#FF3B5C] font-semibold"
                    : "bg-[#161924] border-white/[0.08] text-slate-300 hover:text-white"
                }`}
              >
                Brechas no planificadas ({unplannedGaps.length})
              </button>

              <button
                type="button"
                onClick={() => setGapFilter("overnight")}
                className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition-all ${
                  gapFilter === "overnight"
                    ? "bg-sky-400/20 border-sky-400/45 text-sky-300 font-semibold"
                    : "bg-[#161924] border-white/[0.08] text-slate-300 hover:text-white"
                }`}
              >
                Huecos nocturnos recurrentes ({overnightGaps.length})
              </button>

              <button
                type="button"
                onClick={() => setGapFilter("all")}
                className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition-all ${
                  gapFilter === "all"
                    ? "bg-white/15 border-white/30 text-white font-semibold"
                    : "bg-[#161924] border-white/[0.08] text-slate-300 hover:text-white"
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
                <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 px-3">Clasificación</th>
                  <th className="py-2.5 px-3">Inicio Hueco (COT)</th>
                  <th className="py-2.5 px-3">Reanudación (COT)</th>
                  <th className="py-2.5 px-3">Duración</th>
                  <th className="py-2.5 px-3">Puntos Faltantes</th>
                  <th className="py-2.5 px-3">Valor Métrica Antes → Después</th>
                  <th className="py-2.5 px-3">Explicación Técnica</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {visibleGaps.map((gap) => {
                  const cfg = getGapTypeConfig(gap.type);
                  return (
                    <tr key={gap.id} className="hover:bg-[#161924]/80 transition-colors">
                      <td className="py-2.5 px-3 align-top">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border font-mono text-[10px] ${cfg.badgeClass}`}
                        >
                          {cfg.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-200 tabular-nums">
                        {gap.fromColombia}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-200 tabular-nums">
                        {gap.toColombia}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono font-semibold text-white tabular-nums">
                        {formatDurationSec(gap.durationSec)}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-300 tabular-nums">
                        {formatInt(gap.missingPoints)}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-300 tabular-nums">
                        {formatInt(gap.valueBefore)} → {formatInt(gap.valueAfter)}
                      </td>
                      <td className="py-2.5 px-3 align-top text-slate-300 max-w-[290px] leading-relaxed">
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
