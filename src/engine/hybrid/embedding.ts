/**
 * WO-UAT-04 §4 — the Embedding profile.
 *
 * The embedding endpoint is a *separate* profile from the chat model: its own
 * base URL, model and key, its own validation and its own watermark. Changing
 * one never touches the other, and a missing embedding profile is not an error —
 * the project falls back to the local symbol/dependency search.
 *
 * The key follows the same rule as the chat key: this tab's memory only. It is
 * never written to storage, a log, an artifact or an export.
 */

import { storageKey } from '../../lib/channel';
import { HybridError } from './errors';
import { createFetchTransport, resolveEndpoint, validateModelId, type Transport } from './transport';
import { createMemoryApiKey, type ApiKeyHolder, type StorageLike } from './settings';

export const EMBEDDING_SETTINGS_KEY = storageKey('adop0001.hybrid.embedding');

export interface EmbeddingSettings {
  baseUrl: string;
  model: string;
}

export const DEFAULT_EMBEDDING_SETTINGS: EmbeddingSettings = {
  baseUrl: '',
  model: '',
};

/** A stable identity for the profile that produced a vector set. */
export function embeddingFingerprint(settings: EmbeddingSettings): string {
  return [settings.baseUrl.trim(), settings.model.trim()].join('|');
}

export function normalizeEmbeddingSettings(raw: unknown): EmbeddingSettings {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof EmbeddingSettings, unknown>>;
  return {
    baseUrl: typeof record.baseUrl === 'string' ? record.baseUrl.trim() : '',
    model: typeof record.model === 'string' ? record.model.trim() : '',
  };
}

export interface EmbeddingValidation {
  ok: boolean;
  fields: Partial<Record<keyof EmbeddingSettings, string>>;
  messages: string[];
}

export function validateEmbeddingSettings(settings: EmbeddingSettings): EmbeddingValidation {
  const fields: Partial<Record<keyof EmbeddingSettings, string>> = {};
  if (!settings.baseUrl.trim()) {
    fields.baseUrl = 'Embedding の Base URL を入力してください。';
  } else {
    const endpoint = resolveEndpoint(settings.baseUrl, '/embeddings');
    if (!endpoint.ok) fields.baseUrl = endpoint.message;
  }
  if (!settings.model.trim()) {
    fields.model = 'Embedding のモデル ID を入力してください。';
  } else {
    const model = validateModelId(settings.model);
    if (!model.ok) fields.model = model.message;
  }
  const messages = Object.values(fields).filter((message): message is string => Boolean(message));
  return { ok: messages.length === 0, fields, messages };
}

export function isEmbeddingConfigured(settings: EmbeddingSettings): boolean {
  return validateEmbeddingSettings(settings).ok;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export interface EmbeddingSettingsStore {
  read(): EmbeddingSettings;
  write(settings: EmbeddingSettings): { ok: boolean; error: string | null };
  clear(): void;
}

export function createEmbeddingSettingsStore(storage: StorageLike | null = defaultStorage()): EmbeddingSettingsStore {
  return {
    read() {
      if (!storage) return { ...DEFAULT_EMBEDDING_SETTINGS };
      try {
        const raw = storage.getItem(EMBEDDING_SETTINGS_KEY);
        return raw ? normalizeEmbeddingSettings(JSON.parse(raw)) : { ...DEFAULT_EMBEDDING_SETTINGS };
      } catch {
        return { ...DEFAULT_EMBEDDING_SETTINGS };
      }
    },
    write(settings) {
      if (!storage) return { ok: false, error: 'このブラウザに Embedding 設定を保存できません。' };
      try {
        // Explicit field list: a key can never be persisted by accident.
        storage.setItem(EMBEDDING_SETTINGS_KEY, JSON.stringify({ baseUrl: settings.baseUrl, model: settings.model }));
        return { ok: true, error: null };
      } catch {
        return { ok: false, error: 'Embedding 設定を保存できませんでした。' };
      }
    },
    clear() {
      try {
        storage?.removeItem(EMBEDDING_SETTINGS_KEY);
      } catch {
        /* nothing to do */
      }
    },
  };
}

export const embeddingSettingsStore = createEmbeddingSettingsStore();

/** The embedding key: this tab's memory only, independent of the chat key. */
export const sessionEmbeddingApiKey: ApiKeyHolder = createMemoryApiKey();

export interface EmbedParams {
  settings: EmbeddingSettings;
  apiKey: string | null;
  inputs: string[];
  transport?: Transport;
  endpointPath?: string;
  signal?: AbortSignal;
  /** Test seam: a deterministic embedder instead of the network. */
  embedder?: (inputs: string[]) => Promise<number[][]>;
}

export interface EmbedResult {
  vectors: number[][];
  model: string;
  /** Bytes the endpoint returned, for the trace. */
  vectorsDim: number;
}

/** `POST {baseUrl}/embeddings` with `{ model, input }`, OpenAI-compatible. */
export async function embedTexts(params: EmbedParams): Promise<EmbedResult> {
  if (params.embedder) {
    const vectors = await params.embedder(params.inputs);
    return { vectors, model: params.settings.model, vectorsDim: vectors[0]?.length ?? 0 };
  }
  if (!params.inputs.length) return { vectors: [], model: params.settings.model, vectorsDim: 0 };
  const check = validateEmbeddingSettings(params.settings);
  if (!check.ok) throw new HybridError('invalid-settings', check.messages.join(' '));
  const apiKey = (params.apiKey ?? '').trim();
  if (!apiKey) throw new HybridError('no-key', 'Embedding の API キーが設定されていません。');
  const endpoint = resolveEndpoint(params.settings.baseUrl, params.endpointPath ?? '/embeddings');
  if (!endpoint.ok) throw new HybridError('invalid-settings', endpoint.message);
  const transport = params.transport ?? createFetchTransport(globalThis.fetch);
  const signal = params.signal ?? new AbortController().signal;
  const response = await transport.send({
    url: endpoint.endpoint,
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model: params.settings.model, input: params.inputs }),
    signal,
  });
  if (!response.ok) {
    throw new HybridError('http', `Embedding エンドポイントが HTTP ${response.status} を返しました。`, {
      status: response.status,
    });
  }
  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HybridError('provider', 'Embedding の応答を JSON として読めませんでした。');
  }
  const data = (parsed as { data?: Array<{ embedding?: unknown; index?: number }> }).data;
  if (!Array.isArray(data) || data.length !== params.inputs.length) {
    throw new HybridError('provider', 'Embedding の応答件数が入力と一致しません。');
  }
  const vectors = data
    .slice()
    .sort((left, right) => (left.index ?? 0) - (right.index ?? 0))
    .map((entry) => {
      if (!Array.isArray(entry.embedding) || !entry.embedding.length) {
        throw new HybridError('provider', 'Embedding の応答にベクトルがありません。');
      }
      return entry.embedding as number[];
    });
  return { vectors, model: params.settings.model, vectorsDim: vectors[0]?.length ?? 0 };
}

export function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  if (!length) return 0;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] * left[index];
    rightNorm += right[index] * right[index];
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

/** The whole message an embedding test sends. It cannot carry user content. */
export const TEST_EMBEDDING_INPUT = 'connection test';

export interface EmbeddingTestResult {
  ok: boolean;
  message: string;
  dimensions?: number;
}

/** Sends one short string to the embedding endpoint and reports the vector size. */
export async function testEmbeddingConnection(params: {
  settings: EmbeddingSettings;
  apiKey: string | null;
  transport?: Transport;
}): Promise<EmbeddingTestResult> {
  if (!params.apiKey?.trim()) return { ok: false, message: 'Embedding の API キーが入力されていません。' };
  try {
    const result = await embedTexts({
      settings: params.settings,
      apiKey: params.apiKey,
      inputs: [TEST_EMBEDDING_INPUT],
      ...(params.transport ? { transport: params.transport } : {}),
    });
    return { ok: true, message: `接続しました（${result.vectorsDim} 次元）。`, dimensions: result.vectorsDim };
  } catch (cause) {
    return { ok: false, message: cause instanceof Error ? cause.message : 'Embedding を確認できませんでした。' };
  }
}
