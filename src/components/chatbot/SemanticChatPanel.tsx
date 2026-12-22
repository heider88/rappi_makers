"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  Send,
  Sparkles,
  Terminal,
  ChevronDown,
  ChevronRight,
  Trash2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import type {
  ChatMessage,
  DashboardFilters,
  ToolExecutionTrace,
} from "@/types/availability";

const STARTER_PROMPTS = [
  "¿Cuál fue la caída anómala más grave y cuánto bajó el valor de la métrica de tiendas visibles?",
  "¿Qué ocurrió el domingo 8 de febrero en la tarde y qué muestra el hueco de una hora?",
  "Compara el comportamiento entre semana vs fin de semana",
  "¿Cuál fue el día completo más estable y cuándo se alcanzó el valor máximo de la métrica de tiendas visibles?",
];

export interface ExternalPromptTrigger {
  id: number;
  prompt: string;
}

interface SemanticChatPanelProps {
  activeFilters: DashboardFilters;
  externalPrompt: ExternalPromptTrigger | null;
}

/**
 * Lightweight Markdown-lite renderer for bold (**text**), inline code (`code`),
 * headings, and bullet/numbered lists without external markdown dependencies.
 */
function renderInlineTokens(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-[#090A0F] border border-white/[0.1] font-mono text-[11px] text-[#00E599]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedMarkdownLite({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: React.ReactNode[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul
          key={`list-${keyPrefix}`}
          className="space-y-1.5 my-2 pl-4 list-disc marker:text-[#FF441F]"
        >
          {listItems}
        </ul>
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`${idx}`);
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    const numberedMatch = line.match(/^\d+\.\s+(.*)$/);

    if (bulletMatch || numberedMatch) {
      const itemText = (bulletMatch ? bulletMatch[1] : numberedMatch?.[1]) ?? "";
      listItems.push(
        <li key={`li-${idx}`} className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
          {renderInlineTokens(itemText)}
        </li>
      );
      return;
    }

    flushList(`${idx}`);

    if (line.startsWith("### ") || line.startsWith("## ") || line.startsWith("# ")) {
      const headingText = line.replace(/^#{1,3}\s+/, "");
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="font-display text-xs sm:text-sm font-bold text-white mt-2.5 mb-1"
        >
          {renderInlineTokens(headingText)}
        </h4>
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} className="text-xs sm:text-[13px] text-slate-200 leading-relaxed my-1.5">
        {renderInlineTokens(line)}
      </p>
    );
  });

  flushList("end");
  return <div className="space-y-1">{blocks}</div>;
}

function ToolTraceBadge({ trace }: { trace: ToolExecutionTrace }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-lg bg-[#090A0F]/90 border border-white/[0.09] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.04] transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#00E599] truncate">
          <Terminal className="w-3 h-3 shrink-0 text-[#FF441F]" />
          <span className="font-semibold">{trace.toolName}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-slate-400 shrink-0">
          <span>{trace.durationMs}ms</span>
          {expanded ? (
            <ChevronDown className="w-3 h-3" />
          ) : (
            <ChevronRight className="w-3 h-3" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="px-2.5 py-2 border-t border-white/[0.07] space-y-1.5 font-mono text-[10px] bg-black/30">
          <div className="text-slate-400">
            <span className="text-slate-500">args: </span>
            <span className="text-sky-300 break-all">
              {JSON.stringify(trace.args)}
            </span>
          </div>
          <div className="text-slate-300 leading-relaxed">
            <span className="text-slate-500">resumen: </span>
            {trace.summary}
          </div>
        </div>
      )}
    </div>
  );
}

interface ChatApiResponse {
  reply: string;
  toolTraces: ToolExecutionTrace[];
  mode: "gemini-tool-calling" | "deterministic-fallback";
  modelUsed: string;
  error?: string;
}

export function SemanticChatPanel({
  activeFilters,
  externalPrompt,
}: SemanticChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Hola, soy el **Copiloto Semántico de Disponibilidad de Rappi**. Consulto directamente la capa tipada de telemetría (`67.141` muestras cada `10s` del valor de la métrica de tiendas visibles, comparando con los otros días similares, huecos y caídas anómalas) mediante **Tool Calling** (riesgo reducido: las cifras las calcula el código).\n\nPuedes usar una pregunta sugerida o hacer clic en **Preguntar a IA** sobre cualquier caída anómala de la tabla.",
    },
  ]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [engineMode, setEngineMode] = useState<
    "gemini-tool-calling" | "deterministic-fallback" | null
  >(null);
  const [configuredModel, setConfiguredModel] = useState<string>("gemini-3.8-flash");
  const [modelUsed, setModelUsed] = useState<string>("");

  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  const activeFiltersRef = useRef<DashboardFilters>(activeFilters);
  activeFiltersRef.current = activeFilters;

  const isSendingRef = useRef(false);
  const lastHandledPromptIdRef = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    async function checkEngineStatus() {
      try {
        const res = await fetch("/api/chat", { method: "GET" });
        if (!res.ok) return;
        const status = (await res.json()) as {
          mode?: "gemini-tool-calling" | "deterministic-fallback";
          label?: string;
          configuredModel?: string;
        };
        if (!active) return;
        if (status.mode) setEngineMode(status.mode);
        if (status.configuredModel) setConfiguredModel(status.configuredModel);
        if (status.label) setModelUsed(status.label);
      } catch {
        // Keep null until first chat request resolves mode
      }
    }
    void checkEngineStatus();
    return () => {
      active = false;
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isSending, scrollToBottom]);

  const sendPrompt = useCallback(async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isSendingRef.current) return;

    isSendingRef.current = true;
    setIsSending(true);
    setInput("");

    const userMsg: ChatMessage = { role: "user", content: trimmed };
    const nextConversation = [...messagesRef.current, userMsg];
    setMessages(nextConversation);

    try {
      const payloadMessages = nextConversation.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: payloadMessages,
          activeFilters: activeFiltersRef.current,
        }),
      });

      const data = (await res.json()) as ChatApiResponse;

      if (!res.ok && !data.reply) {
        throw new Error(data.error ?? `Error HTTP ${res.status}`);
      }

      setEngineMode(data.mode ?? null);
      if (data.modelUsed) {
        setModelUsed(data.modelUsed);
        if (data.mode === "gemini-tool-calling") {
          const cleanModel = data.modelUsed
            .replace(/^ai-sdk\/google\s*·\s*/i, "")
            .trim();
          if (cleanModel) setConfiguredModel(cleanModel);
        }
      }

      const assistantMsg: ChatMessage = {
        role: "assistant",
        content:
          data.reply ||
          "No fue posible generar una respuesta en este momento. Intenta reformular la consulta.",
        toolTraces: data.toolTraces ?? [],
        mode: data.mode,
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Error de conexión con /api/chat";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Ocurrió un inconveniente al consultar el motor analítico: \`${message}\`. Por favor intenta de nuevo en unos segundos.`,
        },
      ]);
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  }, []);

  useEffect(() => {
    if (!externalPrompt) return;
    if (lastHandledPromptIdRef.current === externalPrompt.id) return;
    lastHandledPromptIdRef.current = externalPrompt.id;
    void sendPrompt(externalPrompt.prompt);
  }, [externalPrompt, sendPrompt]);

  const handleResetChat = () => {
    if (isSending) return;
    setMessages([
      {
        role: "assistant",
        content:
          "Conversación reiniciada. Sigo sincronizado con tus filtros activos del dashboard. ¿Qué anomalía, jornada o patrón horario deseas analizar?",
      },
    ]);
  };

  const hasUserMessages = messages.some((m) => m.role === "user");

  return (
    <aside
      id="semantic-chat-panel"
      aria-label="Asistente Analítico con Tool Calling"
      className="rounded-2xl bg-[#10121A] border border-white/[0.1] shadow-2xl shadow-black/50 flex flex-col h-[640px] xl:h-[calc(100vh-5.75rem)] xl:sticky xl:top-[4.75rem] overflow-hidden scroll-mt-20"
    >
      {/* Top Glow Hairline */}
      <div className="h-0.5 w-full bg-gradient-to-r from-[#FF441F] via-[#FF6B4A] to-[#00E599]" />

      {/* Header */}
      <div className="px-4 py-3 border-b border-white/[0.08] bg-[#12151F] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FF441F]/15 border border-[#FF441F]/35 text-[#FF441F]">
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white truncate">
              Copiloto IA de Telemetría
            </h2>
            <div className="flex items-center gap-1.5 mt-0.5">
              {engineMode === "gemini-tool-calling" ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#00E599]/15 border border-[#00E599]/35 font-mono text-[10px] sm:text-[11px] font-medium text-[#00E599]">
                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                  IA activa · {configuredModel || "gemini-3.8-flash"}
                </span>
              ) : engineMode === "deterministic-fallback" ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#FFB020]/20 border border-[#FFB020]/55 font-mono text-[10px] sm:text-[11px] font-semibold text-[#FFB020] shadow-sm shadow-[#FFB020]/10">
                  <AlertTriangle className="w-3 h-3 shrink-0 text-[#FFB020]" />
                  Modo local, sin IA
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse" />
                  Verificando motor analítico…
                </span>
              )}
            </div>
          </div>
        </div>

        {hasUserMessages && (
          <button
            type="button"
            onClick={handleResetChat}
            disabled={isSending}
            title="Limpiar conversación"
            className="p-1.5 rounded-lg bg-[#161924] hover:bg-white/10 text-slate-400 hover:text-white border border-white/[0.08] transition-colors disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Active Filter Context Bar */}
      <div className="px-4 py-1.5 bg-[#090A0F]/60 border-b border-white/[0.06] flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
        <span className="truncate">
          Contexto:{" "}
          <span className="text-slate-200">
            {activeFilters.focusIncidentId
              ? `Zoom ${activeFilters.focusIncidentId}`
              : `${activeFilters.startDate ?? "2026-02-01"} → ${
                  activeFilters.endDate ?? "2026-02-11"
                }`}
          </span>
        </span>
        {modelUsed && (
          <span className="text-slate-500 truncate max-w-[130px]" title={modelUsed}>
            {modelUsed}
          </span>
        )}
      </div>

      {/* Messages Stream */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto p-4 space-y-3.5"
      >
        {messages.map((msg, index) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={index}
              className={`flex flex-col ${
                isUser ? "items-end" : "items-start"
              } animate-fade-up`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 ${
                  isUser
                    ? "bg-gradient-to-br from-[#FF441F] to-[#D92E0F] text-white rounded-br-sm shadow-md shadow-[#FF441F]/15"
                    : "bg-[#161924] border border-white/[0.08] text-slate-100 rounded-bl-sm"
                }`}
              >
                {isUser ? (
                  <p className="text-xs sm:text-[13px] leading-relaxed">{msg.content}</p>
                ) : (
                  <FormattedMarkdownLite content={msg.content} />
                )}

                {/* Tool Execution Traces */}
                {!isUser && msg.toolTraces && msg.toolTraces.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-white/[0.08] space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                      <span>
                        Tools ejecutadas ({msg.toolTraces.length}) · Clic para inspeccionar:
                      </span>
                    </div>
                    <div className="space-y-1">
                      {msg.toolTraces.map((trace, tIdx) => (
                        <ToolTraceBadge key={`${trace.toolName}-${tIdx}`} trace={trace} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-start animate-fade-up">
            <div className="rounded-2xl rounded-bl-sm bg-[#161924] border border-white/[0.08] px-3.5 py-2.5 flex items-center gap-2 font-mono text-xs text-slate-300">
              <Loader2 className="w-3.5 h-3.5 text-[#FF441F] animate-spin" />
              <span>Ejecutando herramientas sobre telemetría…</span>
            </div>
          </div>
        )}

        {/* Starter Prompt Chips */}
        <div className="pt-1">
          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500 mb-2">
            {hasUserMessages ? "Consultas sugeridas:" : "Explora hallazgos reales del dataset:"}
          </div>
          <div className="flex flex-col gap-1.5">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isSending}
                onClick={() => void sendPrompt(prompt)}
                className="text-left px-3 py-2 rounded-xl bg-[#161924]/80 hover:bg-[#1D2130] border border-white/[0.07] hover:border-[#FF441F]/40 text-xs text-slate-300 hover:text-white transition-all disabled:opacity-45 leading-snug"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="p-3 border-t border-white/[0.08] bg-[#12151F]"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isSending}
            placeholder="Pregunta por caídas, horarios, máximos o huecos…"
            className="flex-1 h-10 rounded-xl bg-[#090A0F] border border-white/[0.1] focus:border-[#FF441F] px-3.5 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            aria-label="Enviar consulta"
            className="h-10 w-10 shrink-0 rounded-xl bg-[#FF441F] hover:bg-[#FF6B4A] disabled:bg-[#161924] disabled:text-slate-500 text-white flex items-center justify-center transition-colors shadow-md shadow-[#FF441F]/20 disabled:shadow-none"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
