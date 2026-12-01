/**
 * WO-UAT-04 §4 — semantic retrieval over the project index.
 *
 * The existing symbol and dependency search stays the baseline; embeddings only
 * add recall. Four rules shape this module:
 *
 * 1. **No live call without approval.** `approved: false` never touches the
 *    network; it returns the local matches and says so (`local-only`).
 * 2. **No profile, no problem.** Without an embedding profile the result is the
 *    local search (`unconfigured`) — the project analysis keeps working.
 * 3. **Failure is a fallback, not an error.** A refused or broken endpoint
 *    returns the local matches with the reason (`fallback`).
 * 4. **Cache is per project, per file revision and per model.** A vector is keyed
 *    by the file's SHA-256 and the embedding fingerprint, so an edited file or a
 *    changed model is a miss; a project switch is a different key space.
 */

import type { ToolId } from '../../adapters/types';
import type { ProjectIndex } from './types';
import {
  cosineSimilarity,
  embeddingFingerprint,
  embedTexts,
  embeddingSettingsStore,
  isEmbeddingConfigured,
  sessionEmbeddingApiKey,
  type EmbeddingSettings,
} from '../hybrid/embedding';
import { sha256Hex } from '../../lib/util';

export const SEMANTIC_INDEX_VERSION = 'adop0001.semantic-index.v1';

/** Files whose text is embedded in one call (bounded, deterministic order). */
const MAX_EMBEDDED_FILES = 24;
/** Characters of a file that are embedded; the head decides most of the meaning. */
const MAX_FILE_CHARS = 4000;

export interface SemanticMatch {
  path: string;
  score: number;
  /** `embedding` when the score came from a vector, `local` for the fallback. */
  source: 'embedding' | 'local';
}

export type SemanticState = 'embedding' | 'unconfigured' | 'local-only' | 'fallback';

export interface SemanticSearchResult {
  state: SemanticState;
  matches: SemanticMatch[];
  /** Cache identity of the vector set that was used (absent without a call). */
  cacheKey?: string;
  reason?: string;
  /** What a live call would send, for the confirmation screen. */
  scope: { files: number; chars: number };
}

export interface SemanticSearchOptions {
  approved?: boolean;
  settings?: EmbeddingSettings;
  apiKey?: string | null;
  indexId?: string;
  projectRevision?: number;
  /** Test seam: a deterministic embedder (no network). */
  embedder?: (inputs: string[]) => Promise<number[][]>;
  signal?: AbortSignal;
  now?: () => number;
}

interface CacheEntry {
  key: string;
  createdAt: number;
  vectors: Map<string, number[]>;
}

/** One cache per (project id, file-revision set, embedding fingerprint). */
const documentCache = new Map<string, CacheEntry>();

export function clearSemanticCache(): void {
  documentCache.clear();
}

export function semanticCacheSize(): number {
  return documentCache.size;
}

function queryTerms(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/[^\p{L}\p{N}_$]+/u).filter((token) => token.length >= 2))];
}

/** Deterministic local scoring: path, symbol names and the first lines of a file. */
export function localMatches(index: ProjectIndex, query: string, limit = 8): SemanticMatch[] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const scored = index.analyses.map((analysis) => {
    const symbolText = analysis.symbols.map((symbol) => symbol.name).join(' ');
    const head = analysis.module.lines.slice(0, 80).join('\n');
    let score = 0;
    for (const term of terms) {
      if (analysis.file.path.toLowerCase().includes(term)) score += 3;
      if (symbolText.toLowerCase().includes(term)) score += 2;
      if (head.toLowerCase().includes(term)) score += 1;
    }
    return { path: analysis.file.path, score, source: 'local' as const };
  });
  return scored
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.path.localeCompare(right.path))
    .slice(0, limit);
}

function fileScope(index: ProjectIndex, query: string): { path: string; text: string }[] {
  const terms = queryTerms(query);
  const ranked = index.analyses
    .map((analysis) => {
      const name = analysis.file.path.toLowerCase();
      let score = 0;
      for (const term of terms) if (name.includes(term)) score += 2;
      for (const symbol of analysis.symbols) {
        for (const term of terms) if (symbol.name.toLowerCase().includes(term)) score += 1;
      }
      return { analysis, score };
    })
    .sort((left, right) => right.score - left.score || left.analysis.file.path.localeCompare(right.analysis.file.path));
  return ranked.slice(0, MAX_EMBEDDED_FILES).map((entry) => ({
    path: entry.analysis.file.path,
    text: `${entry.analysis.file.path}\n${entry.analysis.module.lines.slice(0, 80).join('\n')}`.slice(0, MAX_FILE_CHARS),
  }));
}

async function documentKey(index: ProjectIndex, fingerprint: string, indexId: string): Promise<string> {
  const files = index.files.map((file) => `${file.path}:${file.sha256}`).sort().join('\n');
  const digest = await sha256Hex(`${SEMANTIC_INDEX_VERSION}\n${indexId}\n${fingerprint}\n${files}`);
  return digest;
}

/**
 * Runs semantic retrieval for a project query. The caller decides whether a live
 * call is allowed (`approved`); this function never approves anything itself.
 */
export async function semanticSearch(
  index: ProjectIndex,
  query: string,
  options: SemanticSearchOptions = {},
): Promise<SemanticSearchResult> {
  const settings = options.settings ?? embeddingSettingsStore.read();
  const scopeFiles = fileScope(index, query);
  const scope = {
    files: scopeFiles.length,
    chars: scopeFiles.reduce((total, file) => total + file.text.length, 0),
  };
  const local = localMatches(index, query);

  if (!isEmbeddingConfigured(settings)) {
    return { state: 'unconfigured', matches: local, scope };
  }
  if (!options.approved) {
    return { state: 'local-only', matches: local, scope, reason: '送信の承認がありません。' };
  }

  const fingerprint = embeddingFingerprint(settings);
  const indexId = options.indexId ?? 'workspace';
  const key = await documentKey(index, fingerprint, indexId);
  const cached = documentCache.get(key);
  try {
    let vectors = cached?.vectors;
    if (!vectors) {
      const embedded = await embedTexts({
        settings,
        apiKey: options.apiKey ?? sessionEmbeddingApiKey.get(),
        inputs: scopeFiles.map((file) => file.text),
        ...(options.embedder ? { embedder: options.embedder } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      });
      vectors = new Map(scopeFiles.map((file, position) => [file.path, embedded.vectors[position] ?? []]));
      documentCache.clear();
      documentCache.set(key, { key, createdAt: (options.now ?? Date.now)(), vectors });
    }
    const queryVector = (
      await embedTexts({
        settings,
        apiKey: options.apiKey ?? sessionEmbeddingApiKey.get(),
        inputs: [query],
        ...(options.embedder ? { embedder: options.embedder } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      })
    ).vectors[0];
    const matches: SemanticMatch[] = [];
    for (const [path, vector] of vectors) {
      matches.push({ path, score: cosineSimilarity(queryVector, vector), source: 'embedding' });
    }
    matches.sort((left, right) => right.score - left.score || left.path.localeCompare(right.path));
    return { state: 'embedding', matches: matches.filter((match) => match.score > 0).slice(0, 8), cacheKey: key, scope };
  } catch (cause) {
    return {
      state: 'fallback',
      matches: local,
      scope,
      reason: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

/**
 * The context selector's view of the same retrieval: embedding hits become extra
 * symbol-match seeds, so dependency expansion still decides what is pulled in.
 * A fallback or an unapproved call contributes nothing and the local selection is
 * exactly what it was before WO-UAT-04.
 */
export function semanticQueryTerms(result: SemanticSearchResult | null): string[] {
  if (!result || result.state !== 'embedding') return [];
  return result.matches.slice(0, 3).map((match) => (match.path.split('/').pop() ?? match.path).replace(/\.[^.]+$/, ''));
}

/** Convenience: semantic retrieval for one tool's project request. */
export async function semanticRetrievalFor(
  toolId: ToolId,
  index: ProjectIndex,
  query: string,
  options: SemanticSearchOptions = {},
): Promise<{ toolId: ToolId; result: SemanticSearchResult }> {
  return { toolId, result: await semanticSearch(index, query, options) };
}
