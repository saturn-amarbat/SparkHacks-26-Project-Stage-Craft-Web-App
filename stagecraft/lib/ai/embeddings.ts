import 'server-only';

export class EmbeddingHttpError extends Error {
  readonly kind: 'authentication' | 'transient' | 'other';

  constructor(readonly status: number) {
    super(`Gemini embedding request failed with HTTP ${status}`);
    this.kind = status === 401 || status === 403 ? 'authentication'
      : status === 429 || status === 503 ? 'transient' : 'other';
  }
}

export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
export const GEMINI_EMBEDDING_DIMENSIONS = 1536;
export const GEMINI_EMBEDDING_TIMEOUT_MS = 5000;
export const GEMINI_EMBED_CONTENT_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent";
export const GEMINI_BATCH_EMBED_CONTENTS_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents";

export type GeminiEmbeddingTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export interface EmbeddingRequestOptions {
  taskType?: GeminiEmbeddingTaskType;
  apiKey?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Explicitly L2-normalize an embedding vector and assert exact 1536 dimensionality.
 * Truncated gemini-embedding-001 vectors are not unit-normalized by default.
 */
export function normalizeL2Vector(
  values: unknown,
  expectedDimensions: number = GEMINI_EMBEDDING_DIMENSIONS,
): number[] {
  if (!Array.isArray(values)) {
    throw new Error("Embedding response is missing vector values");
  }
  if (values.length !== expectedDimensions) {
    throw new Error(
      `Expected ${expectedDimensions}-dimensional embedding vector, got ${values.length}`,
    );
  }

  let sumSquares = 0;
  const numericValues = new Array<number>(expectedDimensions);
  for (let i = 0; i < expectedDimensions; i++) {
    const value = values[i];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`Invalid non-finite embedding value at index ${i}`);
    }
    numericValues[i] = value;
    sumSquares += value * value;
  }

  const norm = Math.sqrt(sumSquares);
  if (!Number.isFinite(norm) || norm <= 0) {
    throw new Error("Cannot L2-normalize zero-magnitude embedding vector");
  }

  return numericValues.map((value) => value / norm);
}

/**
 * Generate a 1536-dimensional L2-normalized embedding via Gemini REST :embedContent.
 * Uses asymmetric taskType (RETRIEVAL_DOCUMENT for indexing, RETRIEVAL_QUERY for search).
 */
export async function generateEmbedding(
  text: string,
  options: EmbeddingRequestOptions = {},
): Promise<number[]> {
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY in environment");
  }

  const taskType = options.taskType ?? "RETRIEVAL_DOCUMENT";
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? GEMINI_EMBEDDING_TIMEOUT_MS;

  const response = await fetchFn(GEMINI_EMBED_CONTENT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      model: `models/${GEMINI_EMBEDDING_MODEL}`,
      content: { parts: [{ text }] },
      taskType,
      outputDimensionality: GEMINI_EMBEDDING_DIMENSIONS,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new EmbeddingHttpError(response.status);
  }

  const payload = (await response.json()) as {
    embedding?: { values?: unknown };
  };

  return normalizeL2Vector(payload?.embedding?.values, GEMINI_EMBEDDING_DIMENSIONS);
}

/**
 * Generate 1536-dimensional L2-normalized embeddings for up to 100 texts in batch.
 */
export async function generateEmbeddingsBatch(
  texts: string[],
  options: EmbeddingRequestOptions = {},
): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }

  if (texts.length > 100) {
    throw new Error("Batch size cannot exceed 100 texts");
  }

  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY in environment");
  }

  const taskType = options.taskType ?? "RETRIEVAL_DOCUMENT";
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? GEMINI_EMBEDDING_TIMEOUT_MS;

  const response = await fetchFn(GEMINI_BATCH_EMBED_CONTENTS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${GEMINI_EMBEDDING_MODEL}`,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: GEMINI_EMBEDDING_DIMENSIONS,
      })),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new EmbeddingHttpError(response.status);
  }

  const payload = (await response.json()) as {
    embeddings?: Array<{ values?: unknown }>;
  };

  if (!Array.isArray(payload?.embeddings) || payload.embeddings.length !== texts.length) {
    throw new Error("Unexpected Gemini batch embedding count");
  }

  return payload.embeddings.map((item) =>
    normalizeL2Vector(item?.values, GEMINI_EMBEDDING_DIMENSIONS),
  );
}

/**
 * Combines product searchable fields into a single canonical indexing string.
 */
export function createProductEmbeddingText(product: {
  name: string;
  description: string;
  category: string;
  tags: string[];
}): string {
  return `${product.name} | ${product.category} | ${product.description} | ${product.tags.join(", ")}`;
}
