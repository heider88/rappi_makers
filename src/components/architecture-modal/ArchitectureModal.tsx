"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import type { CleanAvailabilityDataset } from "@/types/availability";
import { formatInt, formatPct } from "@/utils/formatters";

interface ArchitectureModalProps {
  isOpen: boolean;
  onClose: () => void;
  meta?: CleanAvailabilityDataset["meta"];
}

const DEFAULT_AUDIT: CleanAvailabilityDataset["meta"]["cleaningAudit"] = {
  rawCsvFilesScanned: 201,
  ignoredMacosxFiles: 0,
  exactDuplicateFilesRemoved: [
    "AVAILABILITY-data (41).csv",
    "AVAILABILITY-data (80).csv",
    "AVAILABILITY-data - 2026-02-11T160224.727.csv",
    "AVAILABILITY-data - 2026-02-11T162838.106.csv",
  ],
  rawObservationsTotal: 69128,
  overlappingObservationsDeduplicated: 1987,
  valueConflictsOnOverlap: 0,
  cleanUniqueObservations: 67141,
  contiguous10sSegmentsCount: 18,
  scheduledOvernightBlackouts: 10,
  unplannedTelemetryGaps: 7,
  missingActivePointsEstimate: 507,
  activeTelemetryCoveragePct: 99.25,
};

export function ArchitectureModal({
  isOpen,
  onClose,
  meta,
}: ArchitectureModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const audit = meta?.cleaningAudit ?? DEFAULT_AUDIT;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="arch-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Coral Accent Line */}
        <div className="h-1 w-full bg-gradient-to-r from-[#FF441F] via-[#FF6B4A] to-emerald-500" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-200 bg-slate-50/70">
          <div>
            <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FF441F]/10 border border-[#FF441F]/25 text-[#D92E0F] font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5">
              Next.js App Router Monolith · Capa de Consultas Compartida
            </div>
            <h2
              id="arch-modal-title"
              className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight"
            >
              Arquitectura del Sistema y Auditoría de Limpieza de Datos
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Diseño unificado donde el Dashboard Visual y el Agente Conversacional IA consultan exactamente la misma capa analítica en TypeScript.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-900 border border-slate-200 transition-colors"
            aria-label="Cerrar ventana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-7 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Architecture Flow Diagram */}
          <div>
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-500 mb-3">
              1. Flujo Arquitectónico Monolítico (riesgo reducido: las cifras las calcula el código)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-stretch">
              {/* Step 1: UI */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-[10px] font-semibold text-[#D92E0F] uppercase tracking-wider">
                    Paso 1 · Frontend React 19
                  </span>
                  <h4 className="font-display font-bold text-sm text-slate-900 mt-1">
                    Observatorio UI y Chat
                  </h4>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Gráficas Recharts multi-resolución (10s a 1d), explorador de caídas anómalas y asistente semántico sincronizado con filtros activos.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-200 font-mono text-[10px] text-slate-500">
                  src/components/*
                </div>
              </div>

              {/* Step 2: API Routes */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-[10px] font-semibold text-emerald-700 uppercase tracking-wider">
                    Paso 2 · Next.js Route Handlers
                  </span>
                  <h4 className="font-display font-bold text-sm text-slate-900 mt-1">
                    API y Vercel AI SDK
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-800 font-mono font-medium">
                    <li>GET /api/metrics</li>
                    <li>POST /api/chat</li>
                  </ul>
                  <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                    Llave Gemini segura en servidor + Modo local, sin IA como respaldo determinístico.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-200 font-mono text-[10px] text-slate-500">
                  src/app/api/metrics y chat
                </div>
              </div>

              {/* Step 3: Shared Query Layer + Clean JSON */}
              <div className="rounded-xl bg-emerald-50/50 border border-emerald-200 p-4 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-[10px] font-semibold text-sky-700 uppercase tracking-wider">
                    Paso 3 · Capa Compartida TS
                  </span>
                  <h4 className="font-display font-bold text-sm text-slate-900 mt-1">
                    Capa de Consultas + JSON Inmutable
                  </h4>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Consultas tipadas sobre los 18 segmentos contiguos de 10s, línea base horaria comparando con los otros días similares, huecos y caídas anómalas.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-emerald-200 font-mono text-[10px] text-emerald-800 break-words">
                  src/server/query-layer/ / database/clean/availability-clean.json
                </div>
              </div>
            </div>
          </div>

          {/* Data Cleaning Pipeline Audit */}
          <div>
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-500 mb-3">
              2. Auditoría del Pipeline ETL e Higienización (database/pipeline/prepare-data.ts)
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <div className="text-slate-500 text-xs font-medium">Archivos CSV</div>
                <div className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums">
                  {formatInt(audit.rawCsvFilesScanned)}
                </div>
                <div className="font-mono text-[11px] text-slate-500 mt-1">
                  {formatInt(audit.rawObservationsTotal)} celdas leídas
                </div>
              </div>

              <div className="rounded-xl bg-amber-50/60 border border-amber-200 p-3.5">
                <div className="text-amber-800 text-xs font-medium">Clones SHA-256</div>
                <div className="font-mono text-xl font-bold text-amber-800 mt-1 tabular-nums">
                  -{formatInt(audit.exactDuplicateFilesRemoved.length)} archivos
                </div>
                <div className="font-mono text-[11px] text-amber-700 mt-1">
                  Copias idénticas descartadas
                </div>
              </div>

              <div className="rounded-xl bg-sky-50/60 border border-sky-200 p-3.5">
                <div className="text-sky-800 text-xs font-medium">Traslapes de Borde</div>
                <div className="font-mono text-xl font-bold text-sky-800 mt-1 tabular-nums">
                  {formatInt(audit.overlappingObservationsDeduplicated)}
                </div>
                <div className="font-mono text-[11px] text-emerald-700 font-semibold mt-1">
                  {audit.valueConflictsOnOverlap} conflictos de valor
                </div>
              </div>

              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5">
                <div className="text-emerald-800 text-xs font-medium">Muestras Limpias</div>
                <div className="font-mono text-xl font-bold text-emerald-800 mt-1 tabular-nums">
                  {formatInt(audit.cleanUniqueObservations)}
                </div>
                <div className="font-mono text-[11px] text-emerald-700 mt-1">
                  Cobertura intradía: {formatPct(audit.activeTelemetryCoveragePct, 2)}
                </div>
              </div>
            </div>
          </div>

          {/* Methodological Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="text-xs font-bold text-slate-900 mb-1.5">
                Disponibilidad Relativa a la Curva Diurna (GMT-5)
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                El valor de la métrica de tiendas visibles (<code className="text-slate-800 font-semibold">synthetic_monitoring_visible_stores</code>; el CSV no aclara si son tiendas únicas) sigue un ciclo diario de apertura (~06:10 COT) y cierre (~00:05 COT). Evaluar contra un umbral fijo generaría falsas alarmas cada mañana. Por ello calculamos la{" "}
                <span className="text-slate-900 font-semibold">
                  mediana esperada por bloque de 5 minutos comparando con los otros días similares
                </span>{" "}
                y medimos el tiempo sobre el{" "}
                <span className="font-mono font-bold text-emerald-700">85 %</span> de lo esperado para esa hora.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div className="text-xs font-bold text-slate-900 mb-1.5">
                Clasificación de Huecos y Brechas de Telemetría
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                El conjunto limpio se almacena sin pérdida en{" "}
                <span className="font-mono font-semibold text-slate-900">
                  {audit.contiguous10sSegmentsCount} segmentos contiguos de 10s
                </span>
                , separando{" "}
                <span className="font-mono font-semibold text-slate-900">
                  {audit.scheduledOvernightBlackouts} huecos nocturnos recurrentes
                </span>{" "}
                (~6h cada madrugada entre ~00:06 y ~06:11 COT) de{" "}
                <span className="font-mono font-semibold text-amber-800">
                  {audit.unplannedTelemetryGaps} brechas operativas intradía
                </span>{" "}
                (incluyendo la hora faltante de exportación del 08-Feb 19:00 COT).
              </p>
            </div>
          </div>

          {audit.exactDuplicateFilesRemoved.length > 0 && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-medium text-slate-600">
                Duplicados SHA-256 descartados ({audit.exactDuplicateFilesRemoved.length}):
              </span>
              {audit.exactDuplicateFilesRemoved.map((file) => (
                <span
                  key={file}
                  className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] text-slate-700"
                >
                  {file}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 sm:px-7 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-[11px] text-slate-500">
            Zona horaria canónica: {meta?.timezone ?? "America/Bogota (GMT-05:00)"} · Intervalo: {meta?.sampleIntervalSec ?? 10}s
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-[#FF441F] hover:bg-[#D92E0F] text-white text-xs font-semibold transition-colors shadow-sm"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
