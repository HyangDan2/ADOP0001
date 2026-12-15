/**
 * Which platform the UI is running on.
 *
 * The browser port is the default and is created lazily, so importing this module
 * (in the engine tests, in a Node host) never touches a DOM global. A wrapper calls
 * `installPlatform(createHostPlatform(bridge))` before the first render.
 */

import type { PlatformPort } from './contracts';
import { createWebPlatform } from './web';

let active: PlatformPort | undefined;

export function installPlatform(port: PlatformPort): PlatformPort {
  active = port;
  return port;
}

export function platform(): PlatformPort {
  active ??= createWebPlatform();
  return active;
}

/** Tests only: drop an injected port and fall back to the browser. */
export function resetPlatform(): void {
  active = undefined;
}

export type {
  FileFilter,
  HostBridge,
  HostMcpBridge,
  HostWorkspaceBridge,
  PickedFile,
  PlatformCapabilities,
  PlatformPort,
  SaveRequest,
  SaveResult,
} from './contracts';
