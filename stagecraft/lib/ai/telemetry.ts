import { randomUUID } from "node:crypto";
import type { SearchMode } from "@/lib/search/hybrid";

// Approximate gpt-4o pricing ($2.50 / 1M prompt tokens, $10.00 / 1M completion tokens)
const GPT4O_PROMPT_USD_PER_TOKEN = 2.5 / 1_000_000;
const GPT4O_COMPLETION_USD_PER_TOKEN = 10.0 / 1_000_000;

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
    safePrompt * GPT4O_PROMPT_USD_PER_TOKEN +
    safeCompletion * GPT4O_COMPLETION_USD_PER_TOKEN;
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
