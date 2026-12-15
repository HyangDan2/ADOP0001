export interface ChannelRecord {
  state: 'NONE' | 'DEPLOYED' | 'REMOVED';
  sourceSha: string | null;
  files: Record<string, string>;
  artifactSha256: string;
  deployedAt?: string;
  removedAt?: string;
  lastSourceSha?: string;
  note?: string;
}

/** The retired beta overlay: published history this release preserves untouched. */
export interface RetiredRecord {
  channel: 'beta';
  state: 'RETIRED';
  sourceSha: string | null;
  recordedAt?: string;
  files: Record<string, string>;
}

export interface SiteManifest {
  kind: string;
  updatedAt: string;
  channel: ChannelRecord;
  retired: RetiredRecord;
  deployments: Array<{
    action: string;
    channel: 'production';
    sourceSha: string | null;
    approvalReference: string | null;
    ciRunId: string | null;
    priorApproval?: string | null;
    priorRun?: string | null;
    deployedAt: string;
  }>;
}

export interface ProductionBaseline {
  kind: string;
  sourceSha: string;
  capturedAt: string;
  files: Record<string, string>;
  artifactSha256: string;
}

export const SITE_MANIFEST: string;
export const MANIFEST_VERSION: string;
export const LEGACY_MANIFEST_VERSION: string;
export const BASELINE_VERSION: string;
export const DEPLOY_ACTIONS: string[];
export const RETIRED_ACTIONS: string[];

export function sha256(data: Uint8Array | string): string;
export function canonicalJson(value: unknown): string;
export function safeRelative(input: string): string;
export function listFiles(root: string): Promise<string[]>;
export function isMetadata(file: string): boolean;
export function isRetired(file: string): boolean;
export function hashFiles(root: string, files: string[]): Promise<Record<string, string>>;
export function snapshot(root: string): Promise<{ published: Record<string, string>; retired: Record<string, string> }>;
export function diffHashes(expected: Record<string, string>, actual: Record<string, string>): string[];
export function emptyManifest(now: string): SiteManifest;
export function normalizeManifest(parsed: unknown, now?: string): SiteManifest | null;
export function productionBaseline(productionFiles: Record<string, string>, sourceSha: string, now: string): ProductionBaseline;
export function readProductionBaseline(file: string): Promise<ProductionBaseline>;
export function verifyProductionBaseline(
  baseline: ProductionBaseline | null,
  liveProduction: Record<string, string>,
  expectedSha?: string,
): void;
export function verifyRollback(options: {
  manifest: SiteManifest | null;
  channel?: 'production';
  sourceSha: string;
  distPublished: Record<string, string>;
}): { approvalReference: string; record: ChannelRecord };
export function readManifest(root: string): Promise<SiteManifest | null>;
export function verifyBaseline(root: string, manifest: SiteManifest | null): Promise<void>;
export function copyTree(from: string, to: string, transform?: (file: string) => string): Promise<void>;
export function assembleSite(options: {
  action: string;
  liveDir: string;
  distDir: string;
  outDir: string;
  sourceSha: string;
  approvalReference: string;
  ciRunId: string;
  priorApproval?: string;
  priorRun?: string;
  now?: string;
}): Promise<{ manifest: SiteManifest; channel: 'production'; files: Record<string, string> }>;
export function discoverPaths(text: string, fromUrl: string, baseUrl: string, kind: 'html' | 'css' | 'json'): string[];
export function captureSite(options: {
  baseUrl: string;
  outDir: string;
  extraPaths?: string[];
  baseline?: ProductionBaseline | null;
  expectSha?: string;
}): Promise<{ manifest: SiteManifest; files: string[] }>;
export function verifyLive(options: { baseUrl: string; expectedManifest: SiteManifest }): Promise<SiteManifest>;
