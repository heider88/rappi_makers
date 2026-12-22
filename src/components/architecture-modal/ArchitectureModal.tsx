"use client";

import React, { useEffect } from "react";
import {
  X,
  Database,
  Layers,
  Cpu,
  ShieldCheck,
  ArrowRight,
  FileSpreadsheet,
  Sparkles,
  CheckCircle2,
  Terminal,
} from "lucide-react";
import type { CleanAvailabilityDataset } from "@/types/availability";
import { formatInt, formatPct } from "@/utils/formatters";

interface ArchitectureModalProps {
  isOpen: boolean;
  onClose: () => void;
  meta?: CleanAvailabilityDataset["meta"];
}

const DEFAULT_AUDIT: CleanAvailabilityDataset["meta"]["cleaningAudit"] = {
  rawCsvFilesScanned: 201,
  ignoredMacosxFiles: 201,
  exactDuplicateFilesRemoved: [
    "2026-02-04_10-00 (1).csv",
    "2026-02-06_14-00 (1).csv",
    "2026-02-08_12-00 (1).csv",
    "2026-02-09_16-00 (1).csv",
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

export function ArchitectureModal({ isOpen, onClose, meta }: ArchitectureModalProps) {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="arch-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl rounded-2xl bg-[#10121A] border border-white/[0.12] shadow-2xl shadow-black/80 overflow-hidden my-auto animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Coral Accent Line */}
        <div className="h-1 w-full bg-gradient-to-r from-[#FF441F] via-[#FF6B4A] to-[#00E599]" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 sm:px-7 sm:py-5 border-b border-white/[0.08]">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[#FF441F]/15 border border-[#FF441F]/30 text-[#FF6B4A] font-mono text-[11px] uppercase tracking-wider mb-1.5">
              <Layers className="w-3.5 h-3.5" />
              Next.js App Router Monolith · Single Source of Truth
            </div>
            <h2
              id="arch-modal-title"
              className="font-display text-lg sm:text-xl font-bold text-white tracking-tight"
            >
              Arquitectura del Sistema & Auditoría de Limpieza de Datos
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Diseño unificado donde el Dashboard Visual y el Agente Conversacional IA consultan exactamente la misma capa analítica en TypeScript.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#161924] hover:bg-white/10 text-slate-400 hover:text-white border border-white/[0.08] transition-colors"
            aria-label="Cerrar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-7 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Architecture Flow Diagram */}
          <div>
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-[#FF441F]" />
              1. Flujo Arquitectónico Monolítico (riesgo reducido: las cifras las calcula el código)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-11 gap-2.5 items-stretch">
              {/* Step 1: UI */}
              <div className="md:col-span-3 rounded-xl bg-[#161924] border border-white/[0.08] p-3.5 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-[10px] text-[#FF6B4A] uppercase tracking-wider">
                    Frontend React 19
                  </span>
                  <h4 className="font-display font-semibold text-sm text-white mt-1">
                    Observatorio UI + Chat
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Gráficas Recharts multi-resolución (`10s` a `1d`), explorador de incidentes y asistente semántico sincronizado con filtros activos.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-white/[0.06] font-mono text-[10px] text-slate-400">
                  src/components/*
                </div>
              </div>

              {/* Arrow */}
              <div className="hidden md:flex md:col-span-1 items-center justify-center text-slate-500">
                <ArrowRight className="w-4 h-4 text-[#FF441F]" />
              </div>

              {/* Step 2: API Routes */}
              <div className="md:col-span-3 rounded-xl bg-[#161924] border border-white/[0.08] p-3.5 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-[10px] text-[#00E599] uppercase tracking-wider">
                    Next.js Route Handlers
                  </span>
                  <h4 className="font-display font-semibold text-sm text-white mt-1">
                    API & Vercel AI SDK
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-300 font-mono">
                    <li className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00E599]" />
                      GET /api/metrics
                    </li>
                    <li className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#FF441F]" />
                      POST /api/chat
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                    Llave Gemini segura en servidor + motor determinístico de respaldo local.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-white/[0.06] font-mono text-[10px] text-slate-400">
                  src/app/api/metrics & chat
                </div>
              </div>

              {/* Arrow */}
              <div className="hidden md:flex md:col-span-1 items-center justify-center text-slate-500">
                <ArrowRight className="w-4 h-4 text-[#00E599]" />
              </div>

              {/* Step 3: Shared Query Layer + Clean JSON */}
              <div className="md:col-span-3 rounded-xl bg-gradient-to-b from-[#161924] to-[#131722] border border-[#00E599]/25 p-3.5 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-[10px] text-sky-300 uppercase tracking-wider">
                    Capa Compartida TS
                  </span>
                  <h4 className="font-display font-semibold text-sm text-white mt-1">
                    Shared Query Engine + JSON Inmutable
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Consultas tipadas sobre los 18 segmentos contiguos de 10s, línea base horaria P50 (`baseline5m`), brechas e incidentes.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-white/[0.06] font-mono text-[10px] text-[#00E599] break-words">
                  src/server/query-layer/ → database/clean/availability-clean.json
                </div>
              </div>
            </div>
          </div>

          {/* Data Cleaning Pipeline Audit */}
          <div>
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00E599]" />
              2. Auditoría del Pipeline ETL & Higienización (`database/pipeline/prepare-data.ts`)
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-[#161924] border border-white/[0.08] p-3.5">
                <div className="flex items-center justify-between text-slate-400 text-xs">
                  <span>Archivos CSV</span>
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#FF441F]" />
                </div>
                <div className="font-mono text-xl font-bold text-white mt-1 tabular-nums">
                  {formatInt(audit.rawCsvFilesScanned)}
                </div>
                <div className="font-mono text-[11px] text-slate-400 mt-1">
                  +{formatInt(audit.ignoredMacosxFiles)} basura <code className="text-slate-300">__MACOSX</code> omitida
                </div>
              </div>

              <div className="rounded-xl bg-[#161924] border border-white/[0.08] p-3.5">
                <div className="flex items-center justify-between text-slate-400 text-xs">
                  <span>Clones SHA-256</span>
                  <Database className="w-3.5 h-3.5 text-[#FFB020]" />
                </div>
                <div className="font-mono text-xl font-bold text-[#FFB020] mt-1 tabular-nums">
                  -{formatInt(audit.exactDuplicateFilesRemoved.length)} archivos
                </div>
                <div className="font-mono text-[11px] text-slate-400 mt-1">
                  Copias idénticas <code className="text-slate-300">(1).csv</code> descartadas
                </div>
              </div>

              <div className="rounded-xl bg-[#161924] border border-white/[0.08] p-3.5">
                <div className="flex items-center justify-between text-slate-400 text-xs">
                  <span>Traslapes de Borde</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" />
                </div>
                <div className="font-mono text-xl font-bold text-sky-300 mt-1 tabular-nums">
                  {formatInt(audit.overlappingObservationsDeduplicated)}
                </div>
                <div className="font-mono text-[11px] text-[#00E599] mt-1">
                  {audit.valueConflictsOnOverlap} conflictos de valor
                </div>
              </div>

              <div className="rounded-xl bg-[#161924] border border-[#00E599]/30 p-3.5">
                <div className="flex items-center justify-between text-slate-300 text-xs">
                  <span>Muestras Limpias</span>
                  <Sparkles className="w-3.5 h-3.5 text-[#00E599]" />
                </div>
                <div className="font-mono text-xl font-bold text-[#00E599] mt-1 tabular-nums">
                  {formatInt(audit.cleanUniqueObservations)}
                </div>
                <div className="font-mono text-[11px] text-slate-300 mt-1">
                  Cobertura activa: {formatPct(audit.activeTelemetryCoveragePct, 2)}
                </div>
              </div>
            </div>
          </div>

          {/* Methodological Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-xl bg-[#161924]/80 border border-white/[0.08] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#FF441F]" />
                Disponibilidad Relativa a la Curva Diurna (GMT-5)
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                El valor de la métrica de tiendas visibles (<code className="text-slate-300">synthetic_monitoring_visible_stores</code>; el CSV no aclara si son tiendas únicas) sigue un ciclo diario de apertura (~06:10 COT) y cierre (~00:05 COT). Evaluar contra un umbral fijo generaría falsas alarmas cada mañana. Por ello calculamos la{" "}
                <span className="text-slate-200 font-medium">mediana esperada por bloque de 5 minutos (`baseline5m` / LODO)</span> y medimos el cumplimiento SLA cuando el valor de la métrica alcanza al menos el{" "}
                <span className="font-mono text-[#00E599]">85%</span> de su curva esperada para esa hora.
              </p>
            </div>

            <div className="rounded-xl bg-[#161924]/80 border border-white/[0.08] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1.5">
                <Database className="w-3.5 h-3.5 text-[#FFB020]" />
                Clasificación de Huecos y Brechas de Telemetría
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                El conjunto limpio se almacena sin pérdida en{" "}
                <span className="font-mono text-slate-200">{audit.contiguous10sSegmentsCount} segmentos contiguos de 10s</span>, separando{" "}
                <span className="font-mono text-slate-200">{audit.scheduledOvernightBlackouts} huecos nocturnos recurrentes</span> (~6h cada madrugada entre ~00:06 y ~06:11 COT) de{" "}
                <span className="font-mono text-[#FFB020]">{audit.unplannedTelemetryGaps} brechas operativas no planificadas</span> (incluyendo la hora faltante de exportación del 08-Feb 19:00 COT).
              </p>
            </div>
          </div>

          {audit.exactDuplicateFilesRemoved.length > 0 && (
            <div className="rounded-xl bg-[#090A0F]/80 border border-white/[0.06] px-4 py-3 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] text-slate-400">
                Duplicados SHA-256 descartados ({audit.exactDuplicateFilesRemoved.length}):
              </span>
              {audit.exactDuplicateFilesRemoved.map((file) => (
                <span
                  key={file}
                  className="px-2 py-0.5 rounded bg-[#161924] border border-white/[0.08] font-mono text-[11px] text-slate-300"
                >
                  {file}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 sm:px-7 bg-[#090A0F]/60 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-[11px] text-slate-400">
            Zona horaria canónica: {meta?.timezone ?? "America/Bogota (GMT-05:00)"} · Intervalo: {meta?.sampleIntervalSec ?? 10}s
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#FF441F] hover:bg-[#FF6B4A] text-white text-xs font-semibold transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
