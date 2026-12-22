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
    <div className="rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 p-3 shadow-xl min-w-[225px]">
      <div className="font-mono text-xs font-bold text-slate-900 pb-1.5 mb-2 border-b border-slate-100">
        Bloque Horario: {slot.timeHHMM} COT
      </div>
      <div className="space-y-1.5 font-mono text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#FF441F]" />
            Fin de semana:
          </span>
          <span className="text-slate-900 font-semibold">
            {formatInt(slot.weekendAvgStores)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#0284C7]" />
            Entre semana:
          </span>
          <span className="text-sky-700 font-semibold">
            {formatInt(slot.weekdayAvgStores)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#059669]" />
            Mediana global:
          </span>
          <span className="text-emerald-700 font-semibold">
            {formatInt(slot.medianStores)}
          </span>
        </div>
        <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-4 text-[11px]">
          <span className="text-slate-500">Banda P25–P75:</span>
          <span className="text-slate-700">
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
    <div className="rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 p-3 shadow-xl min-w-[255px] max-w-[310px]">
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-slate-100 flex-wrap">
        <span className="font-mono text-xs font-bold text-slate-900">
          {day.dayOfWeek} {formatShortDate(day.date)}
        </span>
        <div className="flex items-center gap-1">
          {day.isPartialDay && (
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
              Día parcial (hasta 15:00)
            </span>
          )}
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
            {day.isWeekend ? "Fin de semana" : "Entre semana"}
          </span>
        </div>
      </div>

      {day.isPartialDay && (
        <div className="mb-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 font-mono text-[10px] text-amber-800 leading-snug">
          Día parcial (corte 15:00 COT), promedio no comparable con días completos.
        </div>
      )}

      <div className="space-y-1.5 font-mono text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Disponibilidad rel.:</span>
          <span className="text-slate-900 font-bold">
            {formatPct(day.avgRelativeAvailabilityPct, 2)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Tiempo sobre el 85 % de lo esperado:</span>
          <span className="text-emerald-700 font-semibold">
            {formatPct(day.slaCompliancePct, 1)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Prom. valor métrica:</span>
          <span className="text-slate-800">
            {formatInt(day.avgVisibleStores)}
            {day.isPartialDay ? (
              <span className="text-amber-700 text-[10px] font-semibold ml-1">
                (parcial 15:00)
              </span>
            ) : null}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">
            Valor máx. ({day.peakTime.slice(0, 5)}):
          </span>
          <span className="text-slate-800">{formatInt(day.peakVisibleStores)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Peor caída activa:</span>
          <span
            className={
              Math.abs(day.worstDropPct) >= 35
                ? "text-rose-700 font-bold"
                : Math.abs(day.worstDropPct) >= 18
                ? "text-amber-700 font-semibold"
                : "text-slate-700"
            }
          >
            {day.worstDropPct > 0
              ? `-${formatPct(day.worstDropPct, 1)}`
              : formatPct(day.worstDropPct, 1)}
          </span>
        </div>
        <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-4">
          <span className="text-slate-600">Caídas anómalas:</span>
          <span
            className={
              day.incidentCount > 0 ? "text-[#D92E0F] font-bold" : "text-emerald-700 font-semibold"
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
      <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Perfil Diurno Operativo (Curva Típica Hora de Colombia)
            </h3>
            <span className="font-mono text-[10px] text-slate-600 px-2 py-0.5 rounded bg-slate-100 border border-slate-200">
              06:10 a 00:05 COT
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Ciclo natural de apertura comercial matutina, meseta de mediodía y cierre nocturno entre semana vs fin de semana.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 mt-2.5 mb-2 font-mono text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1 rounded-full bg-[#0284C7]" />
              Entre semana
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1 rounded-full bg-[#FF441F]" />
              Fin de semana
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 border-t-2 border-dashed border-[#059669]" />
              Mediana P50
            </span>
          </div>
        </div>

        <div className="h-[310px] w-full mt-2">
          {orderedActiveDiurnal.length === 0 ? (
            <div className="h-full w-full rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center font-mono text-xs text-slate-500">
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
                    <stop offset="5%" stopColor="#0284C7" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#0284C7" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="timeHHMM"
                  stroke="#94A3B8"
                  tick={{
                    fill: "#64748B",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  minTickGap={28}
                  axisLine={{ stroke: "#CBD5E1" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#94A3B8"
                  tickFormatter={(v: number) =>
                    v >= 1_000_000
                      ? `${(v / 1_000_000).toFixed(1)}M`
                      : v >= 1000
                        ? `${Math.round(v / 1000)}k`
                        : `${v}`
                  }
                  tick={{
                    fill: "#64748B",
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
                  stroke="#0284C7"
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
                  stroke="#059669"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 2. Desempeño y Disponibilidad por Día */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Desempeño y Disponibilidad por Día (01 Feb – 11 Feb)
            </h3>
            <span className="font-mono text-[10px] font-semibold text-[#D92E0F] px-2 py-0.5 rounded bg-[#FF441F]/10 border border-[#FF441F]/25">
              Clic en barra para filtrar
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Disponibilidad relativa promedio (%) y tiempo sobre el 85 % de lo esperado por jornada.{" "}
            <span className="text-amber-700 font-medium">
              Nota: 2026-02-11 es un día parcial (corte 15:00 COT), promedio no comparable con días completos.
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-3.5 mt-2.5 mb-2 font-mono text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0284C7]/85" />
              Disp. Relativa (Sin caída)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#FF441F]" />
              Día con Caída Anómala
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1 rounded-full bg-[#059669]" />
              Tiempo sobre el 85 % de lo esperado (%)
            </span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
              11 Feb: Día parcial (hasta 15:00)
            </span>
          </div>
        </div>

        <div className="h-[310px] w-full mt-2">
          {dailyChartData.length === 0 ? (
            <div className="h-full w-full rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center font-mono text-xs text-slate-500">
              Cargando resumen diario…
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart
                data={dailyChartData}
                margin={{ top: 8, right: 10, left: 0, bottom: 2 }}
              >
                <CartesianGrid
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#94A3B8"
                  tick={{
                    fill: "#64748B",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  interval={0}
                  axisLine={{ stroke: "#CBD5E1" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[70, 102]}
                  stroke="#94A3B8"
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{
                    fill: "#64748B",
                    fontSize: 10,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                  width={42}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<DailyTooltip />} />
                <ReferenceLine
                  y={95}
                  stroke="#059669"
                  strokeOpacity={0.35}
                  strokeDasharray="3 3"
                />
                <Bar
                  dataKey="avgRelativeAvailabilityPct"
                  radius={[6, 6, 0, 0]}
                  cursor="pointer"
                  onClick={(entry) => {
                    if (entry && entry.date) {
                      onSelectSingleDate(entry.date);
                    }
                  }}
                >
                  {dailyChartData.map((entry) => {
                    const isSelected = isolatedDate === entry.date;
                    const dimmed = Boolean(isolatedDate && !isSelected);
                    const hasIncidents = entry.incidentCount > 0;
                    const fill = hasIncidents ? "#FF441F" : "#0284C7";
                    return (
                      <Cell
                        key={entry.date}
                        fill={fill}
                        fillOpacity={dimmed ? 0.28 : 0.88}
                        stroke={isSelected ? "#0F172A" : "transparent"}
                        strokeWidth={isSelected ? 1.5 : 0}
                      />
                    );
                  })}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="slaCompliancePct"
                  stroke="#059669"
                  strokeWidth={2}
                  dot={{ r: 3, fill: "#059669", stroke: "#FFFFFF", strokeWidth: 1.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </section>
  );
}
