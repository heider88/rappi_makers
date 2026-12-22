"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import type {
  AvailabilityIncidentRecord,
  DashboardFilters,
  MetricsApiResponse,
} from "@/types/availability";
import { HeaderBar } from "@/components/header";
import { ArchitectureModal } from "@/components/architecture-modal";
import { FilterControlBar } from "@/components/filters";
import { KpiGrid } from "@/components/kpis";
import { MainTimelineChart } from "@/components/timeline-chart";
import { SecondaryCharts } from "@/components/analytics-charts";
import { DataExplorerTabs } from "@/components/data-explorer";
import {
  SemanticChatPanel,
  type ExternalPromptTrigger,
} from "@/components/chatbot";

const INITIAL_FILTERS: DashboardFilters = {
  startDate: "2026-02-01",
  endDate: "2026-02-11",
  timeSlot: "all",
  dayType: "all",
  resolution: "auto",
  severity: "all",
  focusIncidentId: undefined,
};

function buildMetricsQuery(filters: DashboardFilters): string {
  const params = new URLSearchParams();
  if (filters.startDate) params.set("startDate", filters.startDate);
  if (filters.endDate) params.set("endDate", filters.endDate);
  if (filters.timeSlot) params.set("timeSlot", filters.timeSlot);
  if (filters.dayType) params.set("dayType", filters.dayType);
  if (filters.resolution) params.set("resolution", filters.resolution);
  if (filters.severity) params.set("severity", filters.severity);
  if (filters.focusIncidentId) {
    params.set("focusIncidentId", filters.focusIncidentId);
  }
  return params.toString();
}

export default function ObservatoryPage() {
  const [filters, setFilters] = useState<DashboardFilters>(INITIAL_FILTERS);
  const [metrics, setMetrics] = useState<MetricsApiResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isArchModalOpen, setIsArchModalOpen] = useState<boolean>(false);
  const [isChatCollapsed, setIsChatCollapsed] = useState<boolean>(false);
  const [externalPrompt, setExternalPrompt] =
    useState<ExternalPromptTrigger | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const knownIncidentsRef = useRef<Map<string, AvailabilityIncidentRecord>>(
    new Map()
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadMetrics() {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const qs = buildMetricsQuery(filters);
        const res = await fetch(`/api/metrics?${qs}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Error al cargar métricas (HTTP ${res.status})`);
        }
        const payload = (await res.json()) as MetricsApiResponse;
        if (!active) return;

        for (const inc of payload.incidents) {
          knownIncidentsRef.current.set(inc.id, inc);
        }
        setMetrics(payload);
      } catch (err) {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "No se pudo conectar con /api/metrics"
        );
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadMetrics();
    return () => {
      active = false;
      controller.abort();
    };
  }, [filters, reloadNonce]);

  const focusedIncident = useMemo(() => {
    if (!filters.focusIncidentId) return null;
    const fromCurrent = metrics?.incidents.find(
      (i) => i.id === filters.focusIncidentId
    );
    if (fromCurrent) return fromCurrent;
    return knownIncidentsRef.current.get(filters.focusIncidentId) ?? null;
  }, [filters.focusIncidentId, metrics]);

  const handleScrollToChat = useCallback(() => {
    const chatEl = document.getElementById("semantic-chat-panel");
    if (chatEl) {
      chatEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const handleZoomIncident = useCallback((incidentId: string) => {
    setFilters((prev) => ({
      ...prev,
      focusIncidentId: incidentId,
      resolution: "10s",
    }));
    const chartEl = document.getElementById("main-timeline-chart");
    if (chartEl) {
      chartEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const handleExitIncidentZoom = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      focusIncidentId: undefined,
      resolution: "auto",
    }));
  }, []);

  const handleSelectSingleDate = useCallback(
    (date: string) => {
      const dates = metrics?.meta.dates ?? [
        "2026-02-01",
        "2026-02-11",
      ];
      const minDate = dates[0];
      const maxDate = dates[dates.length - 1];

      setFilters((prev) => {
        const alreadyIsolated =
          !prev.focusIncidentId &&
          prev.startDate === date &&
          prev.endDate === date;

        if (alreadyIsolated) {
          return {
            ...prev,
            startDate: minDate,
            endDate: maxDate,
            resolution: "auto",
            focusIncidentId: undefined,
          };
        }

        return {
          ...prev,
          startDate: date,
          endDate: date,
          resolution: prev.resolution === "1d" ? "5m" : prev.resolution ?? "auto",
          focusIncidentId: undefined,
        };
      });
    },
    [metrics?.meta.dates]
  );

  const handleAskAiAboutIncident = useCallback(
    (inc: AvailabilityIncidentRecord) => {
      const prompt = `Analiza la caída anómala ${inc.id} del ${inc.dayOfWeek} ${inc.date} (${inc.startColombia} a ${inc.endColombia} COT), donde el valor de la métrica de tiendas visibles cayó hasta ${inc.troughVisibleStores} (-${inc.maxDropVsBaselinePct.toFixed(1)}% vs línea base). ¿Cuánto bajó el valor de la métrica, cuánto duró y cómo fue su recuperación?`;
      setIsChatCollapsed(false);
      setExternalPrompt({
        id: Date.now(),
        prompt,
      });

      if (typeof window !== "undefined" && window.innerWidth < 1280) {
        handleScrollToChat();
      }
    },
    [handleScrollToChat]
  );

  return (
    <div className="min-h-screen flex flex-col">
      <HeaderBar
        meta={metrics?.meta}
        isLoading={isLoading}
        isChatCollapsed={isChatCollapsed}
        onToggleChatCollapse={() => setIsChatCollapsed((prev) => !prev)}
        onOpenArchitecture={() => setIsArchModalOpen(true)}
        onOpenMobileChat={handleScrollToChat}
      />

      <main className="flex-1 w-full max-w-[2400px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-10 py-6">
        <div
          className={`grid grid-cols-1 gap-6 items-start ${
            isChatCollapsed
              ? ""
              : "xl:grid-cols-[minmax(0,1fr)_375px] 2xl:grid-cols-[minmax(0,1fr)_420px]"
          }`}
        >
          {/* Left Analytical Control Room (stretches to full fluid width) */}
          <div className="space-y-6 min-w-0">
            <FilterControlBar
              filters={filters}
              availableDates={metrics?.meta.dates}
              effectiveResolution={metrics?.appliedFilters.effectiveResolution}
              focusedIncident={focusedIncident}
              isLoading={isLoading}
              onUpdateFilters={setFilters}
              onExitIncidentZoom={handleExitIncidentZoom}
            />

            {errorMsg && (
              <div className="rounded-2xl bg-[#FF3B5C]/12 border border-[#FF3B5C]/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-[#FF3B5C]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="font-mono">{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#161924] hover:bg-white/10 text-white border border-white/15 font-mono text-xs transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reintentar
                </button>
              </div>
            )}

            <KpiGrid kpis={metrics?.kpis} isLoading={isLoading} />

            <MainTimelineChart
              timeSeries={metrics?.timeSeries ?? []}
              effectiveResolution={metrics?.appliedFilters.effectiveResolution}
              focusIncidentId={metrics?.appliedFilters.focusIncidentId}
              isLoading={isLoading}
            />

            <SecondaryCharts
              diurnalProfile={metrics?.diurnalProfile ?? []}
              dailyBreakdown={metrics?.dailyBreakdown ?? []}
              activeStartDate={filters.startDate}
              activeEndDate={filters.endDate}
              onSelectSingleDate={handleSelectSingleDate}
            />

            <DataExplorerTabs
              incidents={metrics?.incidents ?? []}
              dailyBreakdown={metrics?.dailyBreakdown ?? []}
              gaps={metrics?.gaps ?? []}
              cleaningAudit={metrics?.meta.cleaningAudit}
              focusIncidentId={filters.focusIncidentId}
              activeStartDate={filters.startDate}
              activeEndDate={filters.endDate}
              onZoomIncident={handleZoomIncident}
              onAskAiAboutIncident={handleAskAiAboutIncident}
              onFilterSingleDate={handleSelectSingleDate}
            />
          </div>

          {/* Right Docked Semantic AI Copilot (visible side-by-side by default, collapsible for 100% width) */}
          <div className={isChatCollapsed ? "xl:hidden min-w-0" : "min-w-0"}>
            <SemanticChatPanel
              activeFilters={filters}
              externalPrompt={externalPrompt}
            />
          </div>
        </div>
      </main>

      <footer className="border-t border-white/[0.06] bg-[#090A0F]/80 py-3.5 px-4 sm:px-6 lg:px-8 2xl:px-10 mt-6">
        <div className="w-full max-w-[2400px] mx-auto flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
          <span>
            Rappi Telemetry · AI Store Availability Observatory · Monolito Next.js + Recharts + Gemini Tool Calling
          </span>
          <span>
            Fuente: synthetic_monitoring_visible_stores (01 Feb – 11 Feb 2026 · GMT-5 Colombia)
          </span>
        </div>
      </footer>

      <ArchitectureModal
        isOpen={isArchModalOpen}
        onClose={() => setIsArchModalOpen(false)}
        meta={metrics?.meta}
      />
    </div>
  );
}
