/**
 * ADOP-WO-0002 B04 — platform port.
 *
 * The common product runs in a browser today and in a native host (WebView2 or a
 * desktop shell) next. Everything that differs between those two lives behind this
 * port: picking a file, saving one, the clipboard, and — only where a host exists —
 * a bounded workspace and the MCP module.
 *
 * The engine and the tool adapters never import this module. They take bytes and
 * return bytes; the UI asks the platform to move them. That is what keeps the same
 * build runnable in a browser, in Node (tests, MCP module) and in a host without a
 * second implementation of any product feature.
 *
 * The contracts are deliberately narrow and typed: a wrapper implements
 * `HostBridge`, not UI.
 */

import type { PlatformId } from '../product/contracts';

export interface FileFilter {
  /** Shown by a native dialog; ignored by the browser adapter. */
  description: string;
  /** Lower-case extensions without the dot, e.g. `['docx']`. */
  extensions: string[];
}

export interface PickedFile {
  /** Base name, e.g. `report.docx`. */
  name: string;
  /** Host path when the platform has one; absent in the browser. */
  path?: string;
  bytes: Uint8Array;
}

export interface SaveRequest {
  name: string;
  bytes: Uint8Array;
  mime: string;
}

export interface SaveResult {
  saved: boolean;
  /** Where the host wrote it, when it can say. */
  path?: string;
  /** True when the person dismissed the save dialog. */
  canceled?: boolean;
}

/** A bounded workspace: a host only ever reads and writes inside the opened root. */
export interface HostWorkspaceBridge {
  /** Root the person opened; reads and writes outside it must be refused by the host. */
  readonly root: string;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, bytes: Uint8Array): Promise<void>;
  listFiles(): Promise<{ path: string; size?: number }[]>;
}

/** MCP module control — present only in a host that ships the module. */
export interface HostMcpBridge {
  status(): Promise<{ running: boolean; tools: string[] }>;
  attach(): Promise<void>;
  detach(): Promise<void>;
}

/** What a native wrapper implements and injects before the product starts. */
export interface HostBridge {
  /** Wrapper id, reported in diagnostics only (`codedesk`, `codeworks-host`). */
  readonly id: string;
  openFile(filter: FileFilter): Promise<PickedFile | null>;
  saveFile(request: SaveRequest): Promise<SaveResult>;
  copyText?(text: string): Promise<boolean>;
  workspace?: HostWorkspaceBridge;
  mcp?: HostMcpBridge;
}

export interface PlatformCapabilities {
  /** The port can pick an existing file. */
  openFile: boolean;
  /** The port can write a file out (download or host write). */
  saveFile: boolean;
  clipboard: boolean;
  /** A bounded workspace is available for reading a folder's files. */
  workspace: boolean;
  mcp: boolean;
  /** `browser` keeps user data in localStorage/IndexedDB; `host` may do either. */
  storage: 'browser' | 'host';
}

export interface PlatformPort {
  readonly id: PlatformId;
  readonly capabilities: PlatformCapabilities;
  openFile(filter: FileFilter): Promise<PickedFile | null>;
  saveFile(request: SaveRequest): Promise<SaveResult>;
  copyText(text: string): Promise<boolean>;
  /** Set by a host adapter; the browser adapter leaves it undefined. */
  readonly host?: HostBridge;
}
