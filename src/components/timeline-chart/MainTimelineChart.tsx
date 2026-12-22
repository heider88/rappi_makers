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
    <div className="rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 p-3.5 shadow-xl min-w-[245px]">
      <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-slate-100">
        <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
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
          <span className="text-slate-600 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#FF441F]" />
            Valor de la métrica:
          </span>
          <span className="font-bold text-slate-900 text-sm">
            {formatInt(point.visibleStores)}
          </span>
        </div>

        {hasSpread && (
          <div className="flex items-center justify-between gap-4 text-[11px]">
            <span className="text-slate-500 pl-3.5">Rango en bloque:</span>
            <span className="text-slate-700">
              {formatInt(point.minStores)} – {formatInt(point.maxStores)}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 flex items-center gap-1.5">
            <span className="w-2 h-0.5 bg-[#0284C7]" />
            Curva esperada:
          </span>
          <span className="text-sky-700 font-semibold">
            {formatInt(point.expectedBaseline)}
          </span>
        </div>

        {point.bandP25 > 0 && point.bandP75 > 0 && (
          <div className="flex items-center justify-between gap-4 text-[11px]">
            <span className="text-slate-500 pl-3.5">Banda P25–P75:</span>
            <span className="text-slate-600">
              {formatInt(point.bandP25)} – {formatInt(point.bandP75)}
            </span>
          </div>
        )}

        <div className="pt-1.5 mt-1.5 border-t border-slate-100 flex items-center justify-between gap-4">
          <span className="text-slate-600">Disponibilidad rel.:</span>
          <span
            className={`font-bold ${
              point.availabilityPct >= 92
                ? "text-emerald-700"
                : point.availabilityPct >= 85
                ? "text-amber-700"
                : "text-rose-700"
            }`}
          >
            {formatPct(point.availabilityPct, 1)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Delta vs línea base:</span>
          <span
            className={`font-semibold ${
              point.deltaVsBaselinePct >= -5
                ? "text-slate-700"
                : point.deltaVsBaselinePct >= -15
                ? "text-amber-700"
                : "text-rose-700"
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
      className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm scroll-mt-20"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              Serie Temporal de Telemetría y Curva Esperada
            </h2>
            {effectiveResolution && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 font-mono text-[11px] font-semibold text-emerald-700">
                Resolución efectiva: {effectiveResolution}
              </span>
            )}
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              ({formatInt(timeSeries.length)} puntos)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {viewMode === "stores"
              ? "Comparación entre el valor de la métrica de tiendas visibles y la mediana esperada para cada bloque horario en Colombia (GMT-5). Valor de synthetic_monitoring_visible_stores (el CSV no aclara si son tiendas únicas)."
              : "Índice porcentual normalizado contra la curva esperada del día. La línea punteada marca el 85 % de lo esperado."}
          </p>
        </div>

        {/* Toggle View Mode */}
        <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("stores")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              viewMode === "stores"
                ? "bg-[#FF441F] text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Valor de la Métrica vs Línea Base
          </button>
          <button
            type="button"
            onClick={() => setViewMode("availability")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              viewMode === "availability"
                ? "bg-white text-emerald-700 border border-emerald-200 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Índice de Disponibilidad (%)
          </button>
        </div>
      </div>

      {/* Legend Pills */}
      <div className="flex flex-wrap items-center gap-4 mb-3 text-[11px] font-mono text-slate-600">
        {viewMode === "stores" ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full bg-[#FF441F]" />
              Valor de la métrica de tiendas visibles
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-[#0284C7]" />
              Línea Base Esperada (Mediana Horaria)
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full bg-[#059669]" />
              Disponibilidad Relativa (%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-[#E11D48]" />
              Referencia 85 % de lo esperado
            </span>
          </>
        )}
      </div>

      {/* Chart Area */}
      <div className="h-[410px] sm:h-[440px] w-full">
        {isLoading && timeSeries.length === 0 ? (
          <div className="h-full w-full rounded-xl bg-slate-50 animate-pulse flex items-center justify-center font-mono text-xs text-slate-500 border border-slate-200">
            Cargando serie temporal de telemetría…
          </div>
        ) : timeSeries.length === 0 ? (
          <div className="h-full w-full rounded-xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-center font-mono text-xs text-slate-500">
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
                    <stop offset="5%" stopColor="#FF441F" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#FF441F" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="timestampColombia"
                  tickFormatter={formatXAxisTick}
                  stroke="#94A3B8"
                  tick={{
                    fill: "#64748B",
                    fontSize: 11,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  minTickGap={42}
                  axisLine={{ stroke: "#CBD5E1" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#94A3B8"
                  tickFormatter={(val: number) =>
                    val >= 1_000_000
                      ? `${(val / 1_000_000).toFixed(1)}M`
                      : val >= 1000
                        ? `${Math.round(val / 1000)}k`
                        : `${val}`
                  }
                  tick={{
                    fill: "#64748B",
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
                  stroke="#0284C7"
                  strokeWidth={1.7}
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
                    strokeWidth: 2,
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
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="timestampColombia"
                  tickFormatter={formatXAxisTick}
                  stroke="#94A3B8"
                  tick={{
                    fill: "#64748B",
                    fontSize: 11,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  minTickGap={42}
                  axisLine={{ stroke: "#CBD5E1" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 105]}
                  stroke="#94A3B8"
                  tickFormatter={(val: number) => `${val}%`}
                  tick={{
                    fill: "#64748B",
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
                  stroke="#94A3B8"
                  strokeDasharray="3 3"
                />
                <ReferenceLine
                  y={85}
                  stroke="#E11D48"
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                  label={{
                    value: "85 % esperado",
                    position: "insideBottomRight",
                    fill: "#E11D48",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="availabilityPct"
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#mintAvailFill)"
                  dot={false}
                  activeDot={{
                    r: 4.5,
                    fill: "#059669",
                    stroke: "#FFFFFF",
                    strokeWidth: 2,
                  }}
                  isAnimationActive={!disableAnim}
                  name="Disponibilidad Relativa (%)"
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
