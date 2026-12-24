import 'server-only';
import { randomUUID } from "node:crypto";
import type { SearchMode } from "@/lib/search/hybrid";

// Approximate standard paid reference pricing for Gemini Flash ($0.30 / 1M input, $2.50 / 1M output).
// Google AI Studio Free Tier incurs $0 actual billing while keeping reference cost metrics tracked.
const GEMINI_25_FLASH_PROMPT_USD_PER_TOKEN = 0.3 / 1_000_000;
const GEMINI_25_FLASH_COMPLETION_USD_PER_TOKEN = 2.5 / 1_000_000;

export interface ChatTelemetryEvent {
  event: "stagecraft.chat.request";
  requestId: string;
  status: number;
  searchMode: SearchMode | "none";
  toolIterations: number;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  rateLimitRemaining: number;
}

export function estimateChatCostUsd(
  promptTokens: number,
  completionTokens: number,
): number {
  const safePrompt = Math.max(0, Number.isFinite(promptTokens) ? promptTokens : 0);
  const safeCompletion = Math.max(
    0,
    Number.isFinite(completionTokens) ? completionTokens : 0,
  );
  const cost =
    safePrompt * GEMINI_25_FLASH_PROMPT_USD_PER_TOKEN +
    safeCompletion * GEMINI_25_FLASH_COMPLETION_USD_PER_TOKEN;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export function buildChatTelemetryEvent(input: {
  requestId?: string;
  status: number;
  searchMode: SearchMode | "none";
  toolIterations: number;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  rateLimitRemaining: number;
}): ChatTelemetryEvent {
  const promptTokens = Math.max(0, Math.round(input.promptTokens));
  const completionTokens = Math.max(0, Math.round(input.completionTokens));
  return {
    event: "stagecraft.chat.request",
    requestId: input.requestId || randomUUID(),
    status: input.status,
    searchMode: input.searchMode,
    toolIterations: Math.max(0, Math.round(input.toolIterations)),
    latencyMs: Math.max(0, Math.round(input.latencyMs)),
    promptTokens,
    completionTokens,
    estimatedCostUsd: estimateChatCostUsd(promptTokens, completionTokens),
    rateLimitRemaining: Math.max(0, Math.round(input.rateLimitRemaining)),
  };
}

export function emitChatTelemetry(event: ChatTelemetryEvent): void {
  console.info(JSON.stringify(event));
}
