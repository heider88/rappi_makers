"use client";

import React from "react";
import {
  ShieldCheck,
  TrendingUp,
  Store,
  AlertOctagon,
  Radio,
} from "lucide-react";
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
            className="h-40 rounded-2xl bg-[#10121A] border border-white/[0.08] p-5 animate-pulse flex flex-col justify-between"
          >
            <div className="h-3.5 w-32 rounded bg-white/10" />
            <div className="h-8 w-24 rounded bg-white/10" />
            <div className="h-3 w-40 rounded bg-white/5" />
          </div>
        ))}
      </section>
    );
  }

  if (!kpis) return null;

  const availabilityHealthy = kpis.relativeAvailabilityPct >= 95;
  const slaColor =
    kpis.slaCompliancePct >= 96
      ? "text-[#00E599] bg-[#00E599]/12 border-[#00E599]/30"
      : kpis.slaCompliancePct >= 90
      ? "text-[#FFB020] bg-[#FFB020]/12 border-[#FFB020]/30"
      : "text-[#FF3B5C] bg-[#FF3B5C]/12 border-[#FF3B5C]/30";

  return (
    <section
      aria-label="Indicadores Clave de Disponibilidad"
      className="space-y-2.5"
    >
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        {/* 1. Disponibilidad Relativa vs Curva Esperada */}
        <div className="relative overflow-hidden rounded-2xl bg-[#10121A] border border-white/[0.08] hover:border-[#00E599]/35 p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-300 leading-snug">
              Disponibilidad Relativa vs Curva Esperada
            </span>
            <span className="p-1.5 rounded-lg bg-[#00E599]/10 text-[#00E599] shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </span>
          </div>

          <div className="my-2">
            <div
              className={`font-mono text-2xl sm:text-[26px] font-bold tracking-tight tabular-nums ${
                availabilityHealthy ? "text-[#00E599]" : "text-[#FFB020]"
              }`}
            >
              {formatPct(kpis.relativeAvailabilityPct, 2)}
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#161924] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#00E599] to-emerald-400 transition-all duration-500"
                style={{
                  width: `${Math.max(0, Math.min(100, kpis.relativeAvailabilityPct))}%`,
                }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-1 pt-1">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md border font-mono text-[11px] tabular-nums ${slaColor}`}
            >
              Tiempo sobre el 85 % de lo esperado: {formatPct(kpis.slaCompliancePct, 1)}
            </span>
          </div>
        </div>

        {/* 2. Valor máx. métrica tiendas visibles */}
        <div className="relative overflow-hidden rounded-2xl bg-[#10121A] border border-white/[0.08] hover:border-[#FF441F]/35 p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-300 leading-snug">
              Valor máx. métrica tiendas visibles
            </span>
            <span className="p-1.5 rounded-lg bg-[#FF441F]/15 text-[#FF441F] shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>

          <div className="my-2">
            <div className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-white tabular-nums">
              {formatInt(kpis.peakVisibleStores)}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Valor máximo registrado de la métrica
            </p>
          </div>

          <div className="pt-1 border-t border-white/[0.06] font-mono text-[11px] text-slate-300 tabular-nums truncate">
            {formatCompactColombiaTs(kpis.peakTimestampColombia)}
          </div>
        </div>

        {/* 3. Promedio Activo & Mínimo Operativo */}
        <div className="relative overflow-hidden rounded-2xl bg-[#10121A] border border-white/[0.08] hover:border-sky-400/35 p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-300 leading-snug">
              Promedio & Mínimo Operativo
            </span>
            <span className="p-1.5 rounded-lg bg-sky-400/15 text-sky-300 shrink-0">
              <Store className="w-4 h-4" />
            </span>
          </div>

          <div className="my-2 flex items-baseline justify-between gap-2">
            <div>
              <div className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-white tabular-nums">
                {formatInt(kpis.avgVisibleStores)}
              </div>
              <span className="text-[11px] text-slate-400">Valor prom. de la métrica</span>
            </div>
            <div className="text-right">
              <div className="font-mono text-base font-semibold text-[#FFB020] tabular-nums">
                {formatInt(kpis.minActiveVisibleStores)}
              </div>
              <span className="text-[10px] font-mono text-slate-400">Mín. horario activo</span>
            </div>
          </div>

          <div
            className="pt-1 border-t border-white/[0.06] font-mono text-[11px] text-slate-400 tabular-nums truncate"
            title={kpis.minActiveTimestampColombia}
          >
            Valle activo:{" "}
            <span className="text-slate-200">
              {kpis.minActiveTimestampColombia
                ? `${formatShortDate(kpis.minActiveTimestampColombia.split(" ")[0])} ${extractTimeFromColombiaTs(
                    kpis.minActiveTimestampColombia
                  )}`
                : "—"}
            </span>
          </div>
        </div>

        {/* 4. Caídas Anómalas Detectadas */}
        <div className="relative overflow-hidden rounded-2xl bg-[#10121A] border border-white/[0.08] hover:border-[#FF3B5C]/40 p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-300 leading-snug">
              Caídas Anómalas Detectadas
            </span>
            <span className="p-1.5 rounded-lg bg-[#FF3B5C]/15 text-[#FF3B5C] shrink-0">
              <AlertOctagon className="w-4 h-4" />
            </span>
          </div>

          <div className="my-2 flex items-baseline justify-between gap-2">
            <div className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-white tabular-nums">
              {formatInt(kpis.incidentsTotal)}
            </div>
            <div className="font-mono text-xs text-[#FF3B5C] font-semibold tabular-nums">
              Caída máx: -{formatPct(kpis.worstIncidentDropPct, 1)}
            </div>
          </div>

          <div className="pt-1 border-t border-white/[0.06] flex items-center gap-1.5 flex-wrap font-mono text-[10px] tabular-nums">
            <span className="px-1.5 py-0.5 rounded bg-[#FF3B5C]/15 text-[#FF3B5C] border border-[#FF3B5C]/30">
              {kpis.criticalIncidents} crít
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#FFB020]/15 text-[#FFB020] border border-[#FFB020]/30">
              {kpis.majorIncidents} may
            </span>
            <span className="px-1.5 py-0.5 rounded bg-sky-400/15 text-sky-300 border border-sky-400/30">
              {kpis.moderateIncidents} mod
            </span>
          </div>
        </div>

        {/* 5. Cobertura de Telemetría Activa */}
        <div className="relative overflow-hidden rounded-2xl bg-[#10121A] border border-white/[0.08] hover:border-white/20 p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-300 leading-snug">
              Cobertura de Telemetría Activa
            </span>
            <span className="p-1.5 rounded-lg bg-white/[0.07] text-slate-200 shrink-0">
              <Radio className="w-4 h-4 text-[#00E599]" />
            </span>
          </div>

          <div className="my-2">
            <div className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight text-white tabular-nums">
              {formatPct(kpis.telemetryCoveragePct, 2)}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
              {formatInt(kpis.observationsCount)} muestras (cada 10s)
            </p>
          </div>

          <div className="pt-1 border-t border-white/[0.06] font-mono text-[11px] text-slate-300 tabular-nums flex items-center justify-between">
            <span>Ventana activa:</span>
            <span className="text-white font-semibold">{formatPct(kpis.activeHoursMonitored, 1).replace("%", " h")}</span>
          </div>
        </div>
      </div>

      <p className="font-mono text-[11px] text-slate-400 px-1">
        Nota: Valor de <code className="text-[#FF6B4A]">synthetic_monitoring_visible_stores</code> (el CSV no aclara si son tiendas únicas).
      </p>
    </section>
  );
}
