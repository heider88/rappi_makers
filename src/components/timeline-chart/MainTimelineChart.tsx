"use client";

import React, { useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { Activity, Percent, Layers } from "lucide-react";
import type { Resolution, TimeSeriesPoint } from "@/types/availability";
import {
  formatInt,
  formatPct,
  formatShortDate,
  formatSignedPct,
  getStatusConfig,
} from "@/utils/formatters";

type ChartViewMode = "stores" | "availability";

interface MainTimelineChartProps {
  timeSeries: TimeSeriesPoint[];
  effectiveResolution?: Resolution;
  focusIncidentId?: string | null;
  isLoading?: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: TimeSeriesPoint }>;
}

function TimelineTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const statusCfg = getStatusConfig(point.status);
  const hasSpread = point.minStores !== point.maxStores;

  return (
    <div className="rounded-xl bg-[#090A0F]/95 backdrop-blur-md border border-white/[0.14] p-3.5 shadow-2xl shadow-black/90 min-w-[245px]">
      <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-white/[0.08]">
        <span className="font-mono text-xs font-semibold text-white tabular-nums">
          {point.timestampColombia} COT
        </span>
        <span
          className={`px-2 py-0.5 rounded-full border font-mono text-[10px] ${statusCfg.badgeClass}`}
        >
          {statusCfg.label}
        </span>
      </div>

      <div className="space-y-1.5 font-mono text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#FF441F]" />
            Valor de la métrica:
          </span>
          <span className="font-bold text-white text-sm">
            {formatInt(point.visibleStores)}
          </span>
        </div>

        {hasSpread && (
          <div className="flex items-center justify-between gap-4 text-[11px]">
            <span className="text-slate-500 pl-3.5">Rango en bloque:</span>
            <span className="text-slate-300">
              {formatInt(point.minStores)} – {formatInt(point.maxStores)}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-0.5 bg-[#38BDF8]" />
            Curva esperada:
          </span>
          <span className="text-sky-300 font-medium">
            {formatInt(point.expectedBaseline)}
          </span>
        </div>

        {point.bandP25 > 0 && point.bandP75 > 0 && (
          <div className="flex items-center justify-between gap-4 text-[11px]">
            <span className="text-slate-500 pl-3.5">Banda P25–P75:</span>
            <span className="text-slate-400">
              {formatInt(point.bandP25)} – {formatInt(point.bandP75)}
            </span>
          </div>
        )}

        <div className="pt-1.5 mt-1.5 border-t border-white/[0.08] flex items-center justify-between gap-4">
          <span className="text-slate-400">Disponibilidad rel.:</span>
          <span
            className={`font-semibold ${
              point.availabilityPct >= 92
                ? "text-[#00E599]"
                : point.availabilityPct >= 85
                ? "text-[#FFB020]"
                : "text-[#FF3B5C]"
            }`}
          >
            {formatPct(point.availabilityPct, 1)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Delta vs línea base:</span>
          <span
            className={`font-medium ${
              point.deltaVsBaselinePct >= -5
                ? "text-slate-200"
                : point.deltaVsBaselinePct >= -15
                ? "text-[#FFB020]"
                : "text-[#FF3B5C]"
            }`}
          >
            {formatSignedPct(point.deltaVsBaselinePct)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function MainTimelineChart({
  timeSeries,
  effectiveResolution,
  focusIncidentId,
  isLoading,
}: MainTimelineChartProps) {
  const [viewMode, setViewMode] = useState<ChartViewMode>("stores");

  const uniqueDates = new Set(timeSeries.map((p) => p.date)).size;
  const disableAnim = timeSeries.length > 500;

  const formatXAxisTick = (tsColombia: string) => {
    if (!tsColombia) return "";
    const [datePart, timePart] = tsColombia.split(" ");
    if (!timePart) return formatShortDate(datePart);
    if (effectiveResolution === "1d") {
      return formatShortDate(datePart);
    }
    if (uniqueDates <= 1 || focusIncidentId) {
      return effectiveResolution === "10s" ? timePart : timePart.slice(0, 5);
    }
    return `${formatShortDate(datePart)} ${timePart.slice(0, 5)}`;
  };

  return (
    <section
      id="main-timeline-chart"
      className="rounded-2xl bg-[#10121A] border border-white/[0.08] p-5 sm:p-6 shadow-xl shadow-black/30 scroll-mt-20"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-base sm:text-lg font-bold text-white tracking-tight">
              Serie Temporal de Telemetría & Curva Esperada
            </h2>
            {effectiveResolution && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#161924] border border-white/[0.1] font-mono text-[11px] text-[#00E599]">
                <Layers className="w-3 h-3" />
                Resolución efectiva: {effectiveResolution}
              </span>
            )}
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              ({formatInt(timeSeries.length)} puntos)
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {viewMode === "stores"
              ? "Comparación entre el valor de la métrica de tiendas visibles y la mediana esperada para cada bloque horario en Colombia (GMT-5). Valor de synthetic_monitoring_visible_stores (el CSV no aclara si son tiendas únicas)."
              : "Índice porcentual normalizado contra la curva esperada del día. La línea punteada marca el 85 % de lo esperado."}
          </p>
        </div>

        {/* Toggle View Mode */}
        <div className="inline-flex p-1 rounded-xl bg-[#090A0F] border border-white/[0.08] self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("stores")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              viewMode === "stores"
                ? "bg-[#FF441F] text-white shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Valor de la Métrica vs Línea Base
          </button>
          <button
            type="button"
            onClick={() => setViewMode("availability")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              viewMode === "availability"
                ? "bg-[#00E599]/20 text-[#00E599] border border-[#00E599]/40"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Percent className="w-3.5 h-3.5" />
            Índice de Disponibilidad (%)
          </button>
        </div>
      </div>

      {/* Legend Pills */}
      <div className="flex flex-wrap items-center gap-4 mb-3 text-[11px] font-mono text-slate-400">
        {viewMode === "stores" ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full bg-[#FF441F]" />
              Valor de la métrica de tiendas visibles
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-[#38BDF8]" />
              Línea Base Esperada (Mediana Horaria)
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full bg-[#00E599]" />
              Disponibilidad Relativa (%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-[#FF3B5C]" />
              Referencia 85 % de lo esperado
            </span>
          </>
        )}
      </div>

      {/* Chart Area */}
      <div className="h-[410px] sm:h-[440px] w-full">
        {isLoading && timeSeries.length === 0 ? (
          <div className="h-full w-full rounded-xl bg-[#161924]/50 animate-pulse flex items-center justify-center font-mono text-xs text-slate-400">
            Cargando serie temporal de telemetría…
          </div>
        ) : timeSeries.length === 0 ? (
          <div className="h-full w-full rounded-xl bg-[#161924]/40 border border-dashed border-white/10 flex items-center justify-center font-mono text-xs text-slate-400">
            Sin observaciones para la combinación actual de filtros.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            {viewMode === "stores" ? (
              <ComposedChart
                data={timeSeries}
                margin={{ top: 10, right: 14, left: 0, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="coralStoresFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF441F" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#FF441F" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="timestampColombia"
                  tickFormatter={formatXAxisTick}
                  stroke="#64748B"
                  tick={{
                    fill: "#94A3B8",
                    fontSize: 11,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  minTickGap={42}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#64748B"
                  tickFormatter={(val: number) =>
                    val >= 1_000_000
                      ? `${(val / 1_000_000).toFixed(1)}M`
                      : val >= 1000
                        ? `${Math.round(val / 1000)}k`
                        : `${val}`
                  }
                  tick={{
                    fill: "#94A3B8",
                    fontSize: 11,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  width={54}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<TimelineTooltip />} />
                <Line
                  type="monotone"
                  dataKey="expectedBaseline"
                  stroke="#38BDF8"
                  strokeWidth={1.6}
                  strokeDasharray="5 4"
                  dot={false}
                  isAnimationActive={!disableAnim}
                  name="Línea Base Esperada"
                />
                <Area
                  type="monotone"
                  dataKey="visibleStores"
                  stroke="#FF441F"
                  strokeWidth={2}
                  fill="url(#coralStoresFill)"
                  dot={false}
                  activeDot={{
                    r: 4.5,
                    fill: "#FF441F",
                    stroke: "#FFFFFF",
                    strokeWidth: 1.5,
                  }}
                  isAnimationActive={!disableAnim}
                  name="Valor de la métrica de tiendas visibles"
                />
              </ComposedChart>
            ) : (
              <ComposedChart
                data={timeSeries}
                margin={{ top: 10, right: 14, left: 0, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="mintAvailFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00E599" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#00E599" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="timestampColombia"
                  tickFormatter={formatXAxisTick}
                  stroke="#64748B"
                  tick={{
                    fill: "#94A3B8",
                    fontSize: 11,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  minTickGap={42}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 115]}
                  stroke="#64748B"
                  tickFormatter={(val: number) => `${val}%`}
                  tick={{
                    fill: "#94A3B8",
                    fontSize: 11,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  width={46}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<TimelineTooltip />} />
                <ReferenceLine
                  y={100}
                  stroke="rgba(148, 163, 184, 0.35)"
                  strokeDasharray="3 3"
                />
                <ReferenceLine
                  y={85}
                  stroke="#FF3B5C"
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                  label={{
                    value: "85 % esperado",
                    position: "insideBottomRight",
                    fill: "#FF3B5C",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="availabilityPct"
                  stroke="#00E599"
                  strokeWidth={2}
                  fill="url(#mintAvailFill)"
                  dot={false}
                  activeDot={{
                    r: 4.5,
                    fill: "#00E599",
                    stroke: "#090A0F",
                    strokeWidth: 1.5,
                  }}
                  isAnimationActive={!disableAnim}
                  name="Disponibilidad (%)"
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
