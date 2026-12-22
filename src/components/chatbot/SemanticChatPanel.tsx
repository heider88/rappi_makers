"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown } from "lucide-react";
import type {
  ChatMessage,
  DashboardFilters,
  ToolExecutionTrace,
} from "@/types/availability";

const STARTER_PROMPTS = [
  "¿Cuál fue la caída anómala más grave de disponibilidad y cuánto bajó el valor de la métrica?",
  "¿Qué ocurrió el domingo 8 de febrero en la tarde y por qué falta una hora de datos?",
  "Compara el comportamiento entre semana vs fin de semana",
  "¿Cuál fue el día más estable y cuándo se alcanzó el valor máximo de la métrica?",
];

export interface ExternalPromptTrigger {
  id: number;
  prompt: string;
}

interface SemanticChatPanelProps {
  activeFilters: DashboardFilters;
  externalPrompt: ExternalPromptTrigger | null;
}

function renderInlineTokens(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] font-medium text-[#D92E0F]"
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
    if (!line || line === "---") {
      flushList(`${idx}`);
      return;
    }

    const bulletMatch = line.match(/^[-*]\s+(.*)$/);
    const numberedMatch = line.match(/^\d+\.\s+(.*)$/);

    if (bulletMatch || numberedMatch) {
      const itemText = (bulletMatch ? bulletMatch[1] : numberedMatch?.[1]) ?? "";
      listItems.push(
        <li
          key={`li-${idx}`}
          className="text-xs sm:text-[13px] text-slate-700 leading-relaxed"
        >
          {renderInlineTokens(itemText)}
        </li>
      );
      return;
    }

    flushList(`${idx}`);

    if (
      line.startsWith("### ") ||
      line.startsWith("## ") ||
      line.startsWith("# ")
    ) {
      const headingText = line.replace(/^#{1,3}\s+/, "");
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="font-display text-xs sm:text-sm font-bold text-slate-900 mt-2.5 mb-1"
        >
          {renderInlineTokens(headingText)}
        </h4>
      );
      return;
    }

    blocks.push(
      <p
        key={`p-${idx}`}
        className="text-xs sm:text-[13px] text-slate-700 leading-relaxed my-1.5"
      >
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
    <div className="rounded-lg bg-white border border-slate-200 overflow-hidden shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-label={`Desplegar detalle de herramienta ${trace.toolName}`}
        className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
      >
        <span className="font-mono text-[11px] font-semibold text-emerald-700 truncate">
          {trace.toolName}
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-slate-500 shrink-0">
          <span>{trace.durationMs}ms</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              expanded ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {expanded && (
        <div className="px-2.5 py-2 border-t border-slate-100 space-y-1.5 font-mono text-[10px] bg-slate-50/80">
          <div className="text-slate-600">
            <span className="text-slate-400">args: </span>
            <span className="text-sky-700 break-all">
              {JSON.stringify(trace.args)}
            </span>
          </div>
          <div className="text-slate-700 leading-relaxed">
            <span className="text-slate-400">resumen: </span>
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

interface ChatStatusResponse {
  mode: "gemini-tool-calling" | "deterministic-fallback";
  label?: string;
  configuredModel?: string;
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
  const [configuredModel, setConfiguredModel] =
    useState<string>("gemini-3.8-flash");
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
    const controller = new AbortController();

    async function checkChatStatus() {
      try {
        const res = await fetch("/api/chat", {
          method: "GET",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const status = (await res.json()) as ChatStatusResponse;
        if (!active) return;

        if (status.mode) setEngineMode(status.mode);
        if (status.configuredModel) setConfiguredModel(status.configuredModel);
        if (status.label) {
          setModelUsed(status.label);
        } else if (status.configuredModel) {
          setModelUsed(status.configuredModel);
        }
      } catch {
        // Silent mount probe
      }
    }

    void checkChatStatus();
    return () => {
      active = false;
      controller.abort();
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
      if (data.modelUsed) setModelUsed(data.modelUsed);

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
          "Conversación reiniciada. Sigo sincronizado con tus filtros activos del dashboard. ¿Qué caída anómala, jornada o patrón horario deseas analizar?",
      },
    ]);
  };

  const hasUserMessages = messages.some((m) => m.role === "user");

  return (
    <aside
      id="semantic-chat-panel"
      aria-label="Asistente Analítico con Tool Calling"
      className="rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col h-[640px] xl:h-[calc(100vh-5.75rem)] xl:sticky xl:top-[4.75rem] overflow-hidden scroll-mt-20"
    >
      {/* Top Accent Hairline */}
      <div className="h-1 w-full bg-gradient-to-r from-[#FF441F] via-[#FF6B4A] to-emerald-500" />

      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold text-slate-900 truncate">
            Copiloto IA de Telemetría
          </h2>
          <div className="flex items-center gap-1.5 mt-1">
            {engineMode === "gemini-tool-calling" ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-mono text-[10px] sm:text-[11px] font-semibold text-emerald-700">
                IA activa · {configuredModel || "gemini-3.8-flash"}
              </span>
            ) : engineMode === "deterministic-fallback" ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-300 font-mono text-[10px] sm:text-[11px] font-semibold text-amber-800">
                Modo local, sin IA
              </span>
            ) : (
              <span className="font-mono text-[10px] text-slate-500">
                Estado: verificando motor analítico…
              </span>
            )}
          </div>
        </div>

        {hasUserMessages && (
          <button
            type="button"
            onClick={handleResetChat}
            disabled={isSending}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200 font-mono text-xs font-medium transition-colors disabled:opacity-40 shrink-0 shadow-sm"
          >
            Borrar chat
          </button>
        )}
      </div>

      {/* Active Filter Context Bar */}
      <div className="px-4 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500">
        <span className="truncate">
          Contexto:{" "}
          <span className="text-slate-800 font-medium">
            {activeFilters.focusIncidentId
              ? `Zoom ${activeFilters.focusIncidentId}`
              : `${activeFilters.startDate ?? "2026-02-01"} a ${
                  activeFilters.endDate ?? "2026-02-11"
                }`}
          </span>
        </span>
        {modelUsed && (
          <span className="text-slate-400 truncate max-w-[140px]" title={modelUsed}>
            {modelUsed}
          </span>
        )}
      </div>

      {/* Messages Stream */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-white"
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
                    ? "bg-[#FF441F] text-white rounded-br-sm shadow-sm"
                    : "bg-slate-50 border border-slate-200 text-slate-800 rounded-bl-sm"
                }`}
              >
                {isUser ? (
                  <p className="text-xs sm:text-[13px] leading-relaxed">
                    {msg.content}
                  </p>
                ) : (
                  <FormattedMarkdownLite content={msg.content} />
                )}

                {!isUser && msg.toolTraces && msg.toolTraces.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-1.5">
                    <div className="font-mono text-[10px] text-slate-500">
                      Tools ejecutadas ({msg.toolTraces.length}) · Clic para desplegar:
                    </div>
                    <div className="space-y-1">
                      {msg.toolTraces.map((trace, tIdx) => (
                        <ToolTraceBadge
                          key={`${trace.toolName}-${tIdx}`}
                          trace={trace}
                        />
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
            <div className="rounded-2xl rounded-bl-sm bg-slate-50 border border-slate-200 px-3.5 py-2.5 font-mono text-xs text-slate-600">
              Estado: ejecutando herramientas sobre telemetría…
            </div>
          </div>
        )}

        {/* Starter Prompt Chips */}
        <div className="pt-1">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            {hasUserMessages
              ? "Consultas sugeridas:"
              : "Explora hallazgos reales del dataset:"}
          </div>
          <div className="flex flex-col gap-1.5">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isSending}
                onClick={() => void sendPrompt(prompt)}
                className="text-left px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-[#FF441F]/50 text-xs text-slate-700 hover:text-slate-900 transition-all disabled:opacity-45 leading-snug"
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
        className="p-3 border-t border-slate-200 bg-slate-50/80"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isSending}
            placeholder="Pregunta por caídas, horarios, máximos o huecos…"
            className="flex-1 h-10 rounded-xl bg-white border border-slate-200 focus:border-[#FF441F] px-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            aria-label="Enviar mensaje"
            className="h-10 w-10 shrink-0 rounded-xl bg-[#FF441F] hover:bg-[#D92E0F] disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center transition-colors shadow-sm disabled:shadow-none"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
