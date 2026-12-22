"use client";

import React from "react";
import type { OverviewKpis } from "@/types/availability";
import {
  extractTimeFromColombiaTs,
  formatInt,
  formatPct,
  formatShortDate,
} from "@/utils/formatters";

interface KpiGridProps {
  kpis?: OverviewKpis;
  isLoading?: boolean;
}

function formatCompactColombiaTs(ts: string | undefined): string {
  if (!ts) return "—";
  const [datePart, timePart] = ts.split(" ");
  if (!datePart || !timePart) return ts;
  return `${formatShortDate(datePart)} · ${timePart} COT`;
}

export function KpiGrid({ kpis, isLoading }: KpiGridProps) {
  if (isLoading && !kpis) {
    return (
      <section className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="h-40 rounded-2xl bg-white border border-slate-200 p-5 animate-pulse flex flex-col justify-between shadow-sm"
          >
            <div className="h-3.5 w-32 rounded bg-slate-200" />
            <div className="h-8 w-24 rounded bg-slate-200" />
            <div className="h-3 w-40 rounded bg-slate-100" />
          </div>
        ))}
      </section>
    );
  }

  if (!kpis) return null;

  const availabilityHealthy = kpis.relativeAvailabilityPct >= 95;
  const slaColor =
    kpis.slaCompliancePct >= 96
      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
      : kpis.slaCompliancePct >= 90
      ? "text-amber-800 bg-amber-50 border-amber-200"
      : "text-rose-700 bg-rose-50 border-rose-200";

  return (
    <section
      aria-label="Indicadores Clave de Disponibilidad"
      className="space-y-2.5"
    >
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        {/* 1. Disponibilidad Relativa vs Curva Esperada */}
        <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-200 hover:border-emerald-300 p-5 flex flex-col justify-between transition-colors shadow-sm">
          <div className="text-xs font-semibold text-slate-600 leading-snug">
            Disponibilidad Relativa vs Curva Esperada
          </div>

          <div className="my-2.5">
            <div
              className={`font-mono text-2xl sm:text-[26px] font-bold tracking-tight tabular-nums ${
                availabilityHealthy ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {formatPct(kpis.relativeAvailabilityPct, 2)}
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                style={{
                  width: `${Math.max(0, Math.min(100, kpis.relativeAvailabilityPct))}%`,
                }}
              />
            </div>
          </div>

          <div className="pt-1">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md border font-mono text-[11px] font-medium tabular-nums ${slaColor}`}
            >
              Tiempo sobre el 85 % de lo esperado: {formatPct(kpis.slaCompliancePct, 1)}
            </span>
          </div>
        </div>

        {/* 2. Valor máx. métrica tiendas visibles */}
        <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-200 hover:border-[#FF441F]/40 p-5 flex flex-col justify-between transition-colors shadow-sm">
          <div className="text-xs font-semibold text-slate-600 leading-snug">
            Valor máx. métrica tiendas visibles
          </div>

          <div className="my-2.5">
            <div className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums">
              {formatInt(kpis.peakVisibleStores)}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Valor máximo registrado de la métrica
            </p>
          </div>

          <div className="pt-1.5 border-t border-slate-100 font-mono text-[11px] text-slate-600 tabular-nums truncate">
            {formatCompactColombiaTs(kpis.peakTimestampColombia)}
          </div>
        </div>

        {/* 3. Promedio y Mínimo Operativo */}
        <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-200 hover:border-sky-300 p-5 flex flex-col justify-between transition-colors shadow-sm">
          <div className="text-xs font-semibold text-slate-600 leading-snug">
            Promedio y Mínimo Operativo
          </div>

          <div className="my-2.5 flex items-baseline justify-between gap-2">
            <div>
              <div className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums">
                {formatInt(kpis.avgVisibleStores)}
              </div>
              <span className="text-[11px] text-slate-500">Valor prom. de la métrica</span>
            </div>
            <div className="text-right">
              <div className="font-mono text-base font-semibold text-amber-700 tabular-nums">
                {formatInt(kpis.minActiveVisibleStores)}
              </div>
              <span className="text-[10px] font-mono text-slate-500">Mín. horario activo</span>
            </div>
          </div>

          <div
            className="pt-1.5 border-t border-slate-100 font-mono text-[11px] text-slate-500 tabular-nums truncate"
            title={kpis.minActiveTimestampColombia}
          >
            Valle activo:{" "}
            <span className="text-slate-800 font-medium">
              {kpis.minActiveTimestampColombia
                ? `${formatShortDate(kpis.minActiveTimestampColombia.split(" ")[0])} ${extractTimeFromColombiaTs(
                    kpis.minActiveTimestampColombia
                  )}`
                : "—"}
            </span>
          </div>
        </div>

        {/* 4. Caídas Anómalas Detectadas */}
        <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-200 hover:border-rose-300 p-5 flex flex-col justify-between transition-colors shadow-sm">
          <div className="text-xs font-semibold text-slate-600 leading-snug">
            Caídas Anómalas Detectadas
          </div>

          <div className="my-2.5 flex items-baseline justify-between gap-2">
            <div className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums">
              {formatInt(kpis.incidentsTotal)}
            </div>
            <div className="font-mono text-xs text-rose-700 font-semibold tabular-nums">
              Caída máx: -{formatPct(kpis.worstIncidentDropPct, 1)}
            </div>
          </div>

          <div className="pt-1.5 border-t border-slate-100 flex items-center gap-1.5 flex-wrap font-mono text-[10px] tabular-nums">
            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-medium">
              {kpis.criticalIncidents} críticas
            </span>
            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
              {kpis.majorIncidents} mayores
            </span>
            <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-medium">
              {kpis.moderateIncidents} moderadas
            </span>
          </div>
        </div>

        {/* 5. Cobertura de Telemetría Activa */}
        <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-200 hover:border-slate-300 p-5 flex flex-col justify-between transition-colors shadow-sm">
          <div className="text-xs font-semibold text-slate-600 leading-snug">
            Cobertura de Telemetría Activa
          </div>

          <div className="my-2.5">
            <div className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums">
              {formatPct(kpis.telemetryCoveragePct, 2)}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              {formatInt(kpis.observationsCount)} muestras (cada 10s)
            </p>
          </div>

          <div className="pt-1.5 border-t border-slate-100 font-mono text-[11px] text-slate-600 tabular-nums flex items-center justify-between">
            <span>Ventana activa:</span>
            <span className="text-slate-900 font-semibold">
              {formatPct(kpis.activeHoursMonitored, 1).replace("%", " h")}
            </span>
          </div>
        </div>
      </div>

      <p className="font-mono text-[11px] text-slate-500 px-1">
        Nota: Valor de <code className="text-[#D92E0F] font-semibold">synthetic_monitoring_visible_stores</code> (el CSV no aclara si son tiendas únicas).
      </p>
    </section>
  );
}
