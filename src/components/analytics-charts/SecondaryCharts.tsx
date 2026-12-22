"use client";

import React, { useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { Sun, BarChart3, MousePointerClick } from "lucide-react";
import type { DailySummaryRecord, DiurnalSlotPoint } from "@/types/availability";
import { formatInt, formatPct, formatShortDate } from "@/utils/formatters";

interface SecondaryChartsProps {
  diurnalProfile: DiurnalSlotPoint[];
  dailyBreakdown: DailySummaryRecord[];
  activeStartDate?: string;
  activeEndDate?: string;
  onSelectSingleDate: (date: string) => void;
}

interface DiurnalTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: DiurnalSlotPoint }>;
}

function DiurnalTooltip({ active, payload }: DiurnalTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const slot = payload[0]?.payload;
  if (!slot) return null;

  return (
    <div className="rounded-xl bg-[#090A0F]/95 backdrop-blur-md border border-white/[0.14] p-3 shadow-2xl min-w-[225px]">
      <div className="font-mono text-xs font-semibold text-white pb-1.5 mb-2 border-b border-white/[0.08]">
        Bloque Horario: {slot.timeHHMM} COT
      </div>
      <div className="space-y-1.5 font-mono text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#FF441F]" />
            Fin de semana:
          </span>
          <span className="text-white font-semibold">
            {formatInt(slot.weekendAvgStores)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
            Entre semana:
          </span>
          <span className="text-sky-300 font-semibold">
            {formatInt(slot.weekdayAvgStores)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00E599]" />
            Mediana global:
          </span>
          <span className="text-[#00E599] font-semibold">
            {formatInt(slot.medianStores)}
          </span>
        </div>
        <div className="pt-1 border-t border-white/[0.08] flex items-center justify-between gap-4 text-[11px]">
          <span className="text-slate-500">Banda P25–P75:</span>
          <span className="text-slate-300">
            {formatInt(slot.p25Stores)} – {formatInt(slot.p75Stores)}
          </span>
        </div>
      </div>
    </div>
  );
}

interface DailyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: DailySummaryRecord & { shortLabel: string } }>;
}

function DailyTooltip({ active, payload }: DailyTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const day = payload[0]?.payload;
  if (!day) return null;

  return (
    <div className="rounded-xl bg-[#090A0F]/95 backdrop-blur-md border border-white/[0.14] p-3 shadow-2xl min-w-[255px] max-w-[310px]">
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-white/[0.08] flex-wrap">
        <span className="font-mono text-xs font-semibold text-white">
          {day.dayOfWeek} {formatShortDate(day.date)}
        </span>
        <div className="flex items-center gap-1">
          {day.isPartialDay && (
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#FFB020]/20 border border-[#FFB020]/45 text-[#FFB020] font-semibold">
              Día parcial (hasta 15:00)
            </span>
          )}
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
            {day.isWeekend ? "Fin de semana" : "Entre semana"}
          </span>
        </div>
      </div>

      {day.isPartialDay && (
        <div className="mb-2 rounded-lg bg-[#FFB020]/12 border border-[#FFB020]/35 px-2.5 py-1.5 font-mono text-[10px] text-[#FFB020] leading-snug">
          Día parcial (corte 15:00 COT), promedio no comparable con días completos.
        </div>
      )}

      <div className="space-y-1.5 font-mono text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Disponibilidad rel.:</span>
          <span className="text-white font-semibold">
            {formatPct(day.avgRelativeAvailabilityPct, 2)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Tiempo sobre el 85 % de lo esperado:</span>
          <span className="text-[#00E599] font-semibold">
            {formatPct(day.slaCompliancePct, 1)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Prom. valor métrica:</span>
          <span className="text-slate-200">
            {formatInt(day.avgVisibleStores)}
            {day.isPartialDay ? (
              <span className="text-[#FFB020] text-[10px] ml-1">(parcial 15:00)</span>
            ) : null}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Valor máx. ({day.peakTime.slice(0, 5)}):</span>
          <span className="text-slate-200">{formatInt(day.peakVisibleStores)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Peor caída activa:</span>
          <span
            className={
              Math.abs(day.worstDropPct) >= 35
                ? "text-[#FF3B5C] font-semibold"
                : Math.abs(day.worstDropPct) >= 18
                ? "text-[#FFB020]"
                : "text-slate-300"
            }
          >
            {day.worstDropPct > 0 ? `-${formatPct(day.worstDropPct, 1)}` : formatPct(day.worstDropPct, 1)}
          </span>
        </div>
        <div className="pt-1 border-t border-white/[0.08] flex items-center justify-between gap-4">
          <span className="text-slate-400">Caídas anómalas:</span>
          <span
            className={
              day.incidentCount > 0 ? "text-[#FF6B4A] font-bold" : "text-[#00E599]"
            }
          >
            {day.incidentCount}
          </span>
        </div>
      </div>
    </div>
  );
}

export function SecondaryCharts({
  diurnalProfile,
  dailyBreakdown,
  activeStartDate,
  activeEndDate,
  onSelectSingleDate,
}: SecondaryChartsProps) {
  /**
   * Order diurnal slots from 06:05 COT through 23:55 and wrap 00:00..00:15
   * so the natural store-opening (06:10) -> afternoon peak -> midnight close (00:05)
   * curve reads continuously without an empty overnight dead zone.
   */
  const orderedActiveDiurnal = useMemo(() => {
    if (!diurnalProfile || diurnalProfile.length === 0) return [];
    const daytime = diurnalProfile.filter(
      (s) =>
        s.timeHHMM >= "06:05" &&
        (s.medianStores > 0 || s.weekdayAvgStores > 0 || s.weekendAvgStores > 0)
    );
    const lateClose = diurnalProfile.filter(
      (s) =>
        s.timeHHMM <= "00:20" &&
        (s.medianStores > 0 || s.weekdayAvgStores > 0 || s.weekendAvgStores > 0)
    );
    const combined = [...daytime, ...lateClose];
    return combined.length > 0 ? combined : diurnalProfile;
  }, [diurnalProfile]);

  const dailyChartData = useMemo(() => {
    return dailyBreakdown.map((d) => ({
      ...d,
      shortLabel: `${d.dayOfWeek} ${d.date.slice(8, 10)}`,
    }));
  }, [dailyBreakdown]);

  const isolatedDate =
    activeStartDate && activeStartDate === activeEndDate ? activeStartDate : null;

  return (
    <section className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr))]">
      {/* 1. Perfil Diurno Operativo */}
      <div className="rounded-2xl bg-[#10121A] border border-white/[0.08] p-5 sm:p-6 shadow-xl shadow-black/30 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Sun className="w-4 h-4 text-[#FFB020]" />
              Perfil Diurno Operativo (Curva Típica Hora de Colombia)
            </h3>
            <span className="font-mono text-[10px] text-slate-400 px-2 py-0.5 rounded bg-[#161924] border border-white/[0.07]">
              06:10 → 00:05 COT
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Ciclo natural de apertura comercial matutina, meseta de mediodía y cierre nocturno entre semana vs fin de semana.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 mt-2.5 mb-2 font-mono text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1 rounded-full bg-[#38BDF8]" />
              Entre semana
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1 rounded-full bg-[#FF441F]" />
              Fin de semana
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 border-t-2 border-dashed border-[#00E599]" />
              Mediana P50
            </span>
          </div>
        </div>

        <div className="h-[310px] w-full mt-2">
          {orderedActiveDiurnal.length === 0 ? (
            <div className="h-full w-full rounded-xl bg-[#161924]/40 flex items-center justify-center font-mono text-xs text-slate-500">
              Cargando perfil diurno…
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart
                data={orderedActiveDiurnal}
                margin={{ top: 8, right: 10, left: 0, bottom: 2 }}
              >
                <defs>
                  <linearGradient id="diurnalMedianGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="timeHHMM"
                  stroke="#64748B"
                  tick={{
                    fill: "#94A3B8",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  minTickGap={28}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#64748B"
                  tickFormatter={(v: number) =>
                    v >= 1_000_000
                      ? `${(v / 1_000_000).toFixed(1)}M`
                      : v >= 1000
                        ? `${Math.round(v / 1000)}k`
                        : `${v}`
                  }
                  tick={{
                    fill: "#94A3B8",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  width={48}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<DiurnalTooltip />} />
                <Area
                  type="monotone"
                  dataKey="weekdayAvgStores"
                  stroke="#38BDF8"
                  strokeWidth={1.8}
                  fill="url(#diurnalMedianGrad)"
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="weekendAvgStores"
                  stroke="#FF441F"
                  strokeWidth={1.8}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="medianStores"
                  stroke="#00E599"
                  strokeWidth={1.4}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 2. Desempeño y Disponibilidad por Día */}
      <div className="rounded-2xl bg-[#10121A] border border-white/[0.08] p-5 sm:p-6 shadow-xl shadow-black/30 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#00E599]" />
              Desempeño y Disponibilidad por Día (01 Feb – 11 Feb)
            </h3>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#FF6B4A] px-2 py-0.5 rounded bg-[#FF441F]/10 border border-[#FF441F]/25">
              <MousePointerClick className="w-3 h-3" />
              Clic en barra para filtrar
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Disponibilidad relativa promedio (%) y tiempo sobre el 85 % de lo esperado por jornada.{" "}
            <span className="text-[#FFB020]">
              Nota: 2026-02-11 es un día parcial (corte 15:00 COT), promedio no comparable con días completos.
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-3.5 mt-2.5 mb-2 font-mono text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#38BDF8]/80" />
              Disp. Relativa (Sin caída)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#FF441F]" />
              Día con Caída Anómala
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1 rounded-full bg-[#00E599]" />
              Tiempo sobre el 85 % de lo esperado (%)
            </span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FFB020]/15 border border-[#FFB020]/35 text-[10px] text-[#FFB020]">
              11 Feb: Día parcial (hasta 15:00)
            </span>
          </div>
        </div>

        <div className="h-[310px] w-full mt-2">
          {dailyChartData.length === 0 ? (
            <div className="h-full w-full rounded-xl bg-[#161924]/40 flex items-center justify-center font-mono text-xs text-slate-500">
              Cargando resumen diario…
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart
                data={dailyChartData}
                margin={{ top: 8, right: 10, left: 0, bottom: 2 }}
              >
                <CartesianGrid
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#64748B"
                  tick={{
                    fill: "#94A3B8",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                  height={36}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[75, 102]}
                  stroke="#64748B"
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{
                    fill: "#94A3B8",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  width={42}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={<DailyTooltip />}
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                />
                <ReferenceLine
                  y={95}
                  stroke="rgba(0,229,153,0.25)"
                  strokeDasharray="3 3"
                />
                <Bar
                  dataKey="avgRelativeAvailabilityPct"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={34}
                  className="cursor-pointer"
                  onClick={(barData) => {
                    if (barData?.date) {
                      onSelectSingleDate(barData.date);
                    }
                  }}
                >
                  {dailyChartData.map((entry) => {
                    const isSelected = isolatedDate === entry.date;
                    const dimmed = isolatedDate !== null && !isSelected;
                    let fill = "#38BDF8";
                    if (Math.abs(entry.worstDropPct) >= 45) {
                      fill = "#FF3B5C";
                    } else if (entry.incidentCount > 0) {
                      fill = "#FF441F";
                    }
                    return (
                      <Cell
                        key={entry.date}
                        fill={fill}
                        fillOpacity={dimmed ? 0.32 : 0.88}
                        stroke={isSelected ? "#FFFFFF" : "transparent"}
                        strokeWidth={isSelected ? 1.5 : 0}
                      />
                    );
                  })}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="slaCompliancePct"
                  stroke="#00E599"
                  strokeWidth={2}
                  dot={{ r: 3, fill: "#00E599", stroke: "#090A0F", strokeWidth: 1 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </section>
  );
}
