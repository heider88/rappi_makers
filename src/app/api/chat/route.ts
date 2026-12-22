import { NextRequest, NextResponse } from "next/server";
import {
  executeChatTurn,
  isServerAiKeyConfigured,
} from "@/server/chat-agent";
import type { DashboardFilters } from "@/types/availability";

export const runtime = "nodejs";
export const maxDuration = 60;

interface IncomingChatRequest {
  messages?: Array<{ role: "user" | "assistant"; content: string }>;
  activeFilters?: DashboardFilters;
}

export async function GET() {
  const status = isServerAiKeyConfigured();
  return NextResponse.json({
    mode: status.configured ? "gemini-tool-calling" : "deterministic-fallback",
    label: status.configured
      ? `IA activa · ${status.modelId}`
      : "Modo local, sin IA",
    configuredModel: status.modelId,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as IncomingChatRequest;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];

    const cleanedMessages = rawMessages
      .filter(
        (m) =>
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-12)
      .map((m) => ({
        role: m.role,
        content: m.content.trim(),
      }));

    if (cleanedMessages.length === 0) {
      return NextResponse.json(
        { error: "Debes enviar al menos un mensaje en 'messages'." },
        { status: 400 }
      );
    }

    const output = await executeChatTurn({
      messages: cleanedMessages,
      activeFilters: body.activeFilters,
    });

    return NextResponse.json(output, { status: 200 });
  } catch (error) {
    console.error(
      "[/api/chat] Error procesando solicitud:",
      error instanceof Error ? error.name : "UnknownError"
    );
    return NextResponse.json(
      {
        error: "Error procesando la consulta en /api/chat.",
      },
      { status: 500 }
    );
  }
}
