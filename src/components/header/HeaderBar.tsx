"use client";

import React from "react";
import type { CleanAvailabilityDataset } from "@/types/availability";
import { formatInt } from "@/utils/formatters";

interface HeaderBarProps {
  meta?: CleanAvailabilityDataset["meta"];
  isLoading?: boolean;
  isChatCollapsed?: boolean;
  onToggleChatCollapse?: () => void;
  onOpenArchitecture: () => void;
  onOpenMobileChat: () => void;
}

export function HeaderBar({
  meta,
  isLoading,
  isChatCollapsed,
  onToggleChatCollapse,
  onOpenArchitecture,
  onOpenMobileChat,
}: HeaderBarProps) {
  const totalClean = meta?.cleaningAudit.cleanUniqueObservations ?? 67141;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-xl shadow-sm shadow-slate-900/[0.03]">
      <div className="w-full max-w-[2400px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-10 py-3.5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-base sm:text-lg md:text-xl font-bold tracking-tight text-slate-900 truncate">
              Rappi Store Availability Observatory
            </h1>
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 font-mono text-[10px] font-semibold text-emerald-700">
              {isLoading
                ? "Estado: sincronizando datos…"
                : `Telemetría activa · ${formatInt(totalClean)} muestras · 11 días`}
            </span>
          </div>
          <p
            className="font-mono text-[11px] text-slate-500 truncate mt-0.5"
            title="Valor de synthetic_monitoring_visible_stores (el CSV no aclara si son tiendas únicas)"
          >
            <span>Valor de </span>
            <span className="text-[#D92E0F] font-semibold">
              synthetic_monitoring_visible_stores
            </span>
            <span className="text-slate-500">
              {" "}
              (el CSV no aclara si son tiendas únicas)
            </span>
            <span className="mx-1.5 text-slate-300 hidden lg:inline">·</span>
            <span className="hidden lg:inline text-slate-600">
              Cada 10s · GMT-5 Colombia (01–11 Feb 2026)
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenArchitecture}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-[#FF441F]/50 text-xs font-semibold transition-all shadow-sm"
          >
            <span className="hidden sm:inline">Arquitectura y Limpieza</span>
            <span className="sm:hidden">Arquitectura</span>
          </button>

          {onToggleChatCollapse && (
            <button
              type="button"
              onClick={onToggleChatCollapse}
              className={`hidden xl:inline-flex items-center px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all shadow-sm ${
                isChatCollapsed
                  ? "bg-[#FF441F] hover:bg-[#D92E0F] text-white border-[#FF441F]"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200"
              }`}
            >
              {isChatCollapsed ? "Mostrar Copiloto IA" : "Ancho Completo"}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenMobileChat}
            className="xl:hidden px-3 py-2 rounded-xl bg-[#FF441F] hover:bg-[#D92E0F] text-white text-xs font-semibold shadow-sm transition-all"
          >
            Copiloto IA
          </button>
        </div>
      </div>
    </header>
  );
}
