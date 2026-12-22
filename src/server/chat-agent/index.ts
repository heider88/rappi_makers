import { generateText, stepCountIs } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { DashboardFilters, ToolExecutionTrace } from "@/types/availability";
import { runDeterministicLocalFallback } from "./fallback-engine";
import { buildSystemPrompt } from "./system-prompt";
import { buildQueryTools } from "./tools";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export interface ExecuteChatTurnInput {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  activeFilters?: DashboardFilters;
}

export interface ExecuteChatTurnOutput {
  reply: string;
  toolTraces: ToolExecutionTrace[];
  mode: "gemini-tool-calling" | "deterministic-fallback";
  modelUsed: string;
  fallbackReason?: "missing_api_key" | "llm_error";
}

export function isServerAiKeyConfigured(): {
  configured: boolean;
  modelId: string;
} {
  const apiKey = (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();
  const modelId = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  const configured =
    apiKey.length > 10 &&
    apiKey !== "tu_api_key_de_gemini_aqui" &&
    !apiKey.startsWith("YOUR_");
  return { configured, modelId };
}

/**
 * Redacts any API keys, tokens, or secret query strings before writing server logs.
 */
function sanitizeErrorForServerLog(err: unknown, secretKey: string): string {
  const raw =
    err instanceof Error
      ? `${err.name}: ${err.message}`
      : typeof err === "string"
        ? err
        : "Unknown LLM error";

  let safe = raw
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, "[REDACTED_GOOGLE_KEY]")
    .replace(/([?&](?:key|api_key|token)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]");

  if (secretKey && secretKey.length > 6) {
    safe = safe.split(secretKey).join("[REDACTED_ENV_KEY]");
  }
  return safe.slice(0, 500);
}

/**
 * Orchestrates a conversational turn using Vercel AI SDK (@ai-sdk/google)
 * with gemini-3.8-flash and multi-step tool calling over the shared TypeScript Query Layer.
 */
export async function executeChatTurn({
  messages,
  activeFilters,
}: ExecuteChatTurnInput): Promise<ExecuteChatTurnOutput> {
  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  const apiKey = (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();
  const { configured, modelId } = isServerAiKeyConfigured();

  if (!configured) {
    console.warn(
      "[chat-agent] API key ausente en el servidor (GOOGLE_GENERATIVE_AI_API_KEY / GEMINI_API_KEY). Activando Modo local, sin IA."
    );
    const fallback = runDeterministicLocalFallback(lastUserMsg, activeFilters);
    return {
      reply: fallback.reply,
      toolTraces: fallback.toolTraces,
      mode: "deterministic-fallback",
      modelUsed: "Modo local, sin IA",
      fallbackReason: "missing_api_key",
    };
  }

  const google = createGoogleGenerativeAI({ apiKey });
  const systemPrompt = buildSystemPrompt(activeFilters);
  const toolTraces: ToolExecutionTrace[] = [];
  const tools = buildQueryTools(toolTraces);

  try {
    const result = await generateText({
      model: google(modelId),
      system: systemPrompt,
      messages,
      tools,
      stopWhen: stepCountIs(5),
      temperature: 0.1,
    });

    const replyText =
      result.text?.trim() ||
      "Se ejecutaron las herramientas de consulta, pero el modelo no generó texto adicional. Intenta reformular tu pregunta.";

    return {
      reply: replyText,
      toolTraces,
      mode: "gemini-tool-calling",
      modelUsed: `ai-sdk/google · ${modelId}`,
    };
  } catch (err) {
    const sanitized = sanitizeErrorForServerLog(err, apiKey);
    console.error(
      `[chat-agent] Fallo en llamada al modelo ${modelId}. Activando Modo local, sin IA. Detalle sanitizado: ${sanitized}`
    );

    const fallback = runDeterministicLocalFallback(lastUserMsg, activeFilters);
    return {
      reply: fallback.reply,
      toolTraces: fallback.toolTraces,
      mode: "deterministic-fallback",
      modelUsed: "Modo local, sin IA",
      fallbackReason: "llm_error",
    };
  }
}
