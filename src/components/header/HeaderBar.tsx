"use client";

import React from "react";
import { Activity, Cpu, MessageSquareText, Radio } from "lucide-react";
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
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090A0F]/85 backdrop-blur-xl">
      <div className="w-full max-w-[2400px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-10 py-3.5 flex items-center justify-between gap-4">
        {/* Brand Emblem & Title */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF441F] to-[#D92E0F] shadow-lg shadow-[#FF441F]/25 border border-white/15">
            <Activity className="h-5 w-5 text-white stroke-[2.3]" />
            <span
              className="absolute -top-1 -right-1 flex h-3 w-3 items-center justify-center rounded-full bg-[#090A0F]"
              title="Telemetría verificada"
            >
              <span className="h-2 w-2 rounded-full bg-[#00E599] animate-pulse-dot" />
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display text-base sm:text-lg md:text-xl font-bold tracking-tight text-white truncate">
                Rappi Store Availability Observatory
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#161924] border border-white/[0.08] font-mono text-[10px] text-[#00E599]">
                <Radio className="w-3 h-3" />
                {isLoading ? "Sincronizando…" : `${formatInt(totalClean)} muestras · 11 días`}
              </span>
            </div>
            <p
              className="font-mono text-[11px] text-slate-400 truncate mt-0.5"
              title="Valor de synthetic_monitoring_visible_stores (el CSV no aclara si son tiendas únicas)"
            >
              <span>Valor de </span>
              <span className="text-[#FF6B4A]">synthetic_monitoring_visible_stores</span>
              <span className="text-slate-400"> (el CSV no aclara si son tiendas únicas)</span>
              <span className="mx-1.5 text-slate-600 hidden lg:inline">·</span>
              <span className="hidden lg:inline text-slate-300">Cada 10s · GMT-5 Colombia (01–11 Feb 2026)</span>
            </p>
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenArchitecture}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#161924] hover:bg-[#1D2130] text-slate-200 hover:text-white border border-white/[0.1] hover:border-[#FF441F]/40 text-xs font-medium transition-all"
          >
            <Cpu className="w-3.5 h-3.5 text-[#FF441F]" />
            <span className="hidden sm:inline">Arquitectura & Limpieza</span>
            <span className="sm:hidden">Arquitectura</span>
          </button>

          {onToggleChatCollapse && (
            <button
              type="button"
              onClick={onToggleChatCollapse}
              className={`hidden xl:inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                isChatCollapsed
                  ? "bg-[#FF441F] hover:bg-[#FF6B4A] text-white border-[#FF441F] shadow-md shadow-[#FF441F]/20"
                  : "bg-[#161924] hover:bg-[#1D2130] text-slate-200 hover:text-white border-white/[0.1]"
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>{isChatCollapsed ? "Mostrar Copiloto IA" : "Ancho Completo"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenMobileChat}
            className="xl:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FF441F] hover:bg-[#FF6B4A] text-white text-xs font-semibold shadow-md shadow-[#FF441F]/20 transition-all"
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>Copiloto IA</span>
          </button>
        </div>
      </div>
    </header>
  );
}
