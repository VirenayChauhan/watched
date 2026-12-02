/**
 * Types shared by the Electron main process, the preload bridge, and (mirrored in
 * `src/lib/desktop.ts`) the web console. Keep this file dependency-free so the
 * renderer-side copy never drifts into pulling Electron code into the browser.
 */

export type ShieldMode = "frost" | "curtain";
export type Sensitivity = "relaxed" | "balanced" | "strict";

export interface ShieldPayload {
  active: boolean;
  faces: number;
  sensitivity: Sensitivity;
  triggerAt: number;
  /** Measured capture → blur on the guarded device, ms. */
  responseMs?: number;
  at: string;
  sessionCode?: string;
  reason?: string;
}

/** What an overlay window renders. Everything here is already public on screen. */
export interface OverlayState extends ShieldPayload {
  mode: ShieldMode;
  displays: number;
  captureProtected: boolean;
}

export interface DesktopConfig {
  /** Frosted glass where the OS supports it, opaque curtain everywhere else. */
  shieldMode: ShieldMode | "auto";
  /** Cover every attached display, not just the one the guard window is on. */
  coverAllDisplays: boolean;
  /** Exclude the guarded window from OS screen capture (macOS / Windows). */
  captureProtection: boolean;
  /** Swallow clicks/keys while shielded (the overlay still offers a logged lift). */
  blockInput: boolean;
  notifications: boolean;
  /** Policy mirrored from the web console so the tray can change it. */
  sensitivity: Sensitivity;
  openAtLogin: boolean;
}

export interface DesktopStatus {
  platform: string;
  osVersion: string;
  appVersion: string;
  /** "bundled" = local Next server, "remote" = WATCHED_URL, "dev" = localhost dev server. */
  serving: "bundled" | "remote" | "dev";
  origin: string;
  shieldMode: ShieldMode;
  captureProtection: boolean;
  captureProtectionSupported: boolean;
  displays: number;
  config: DesktopConfig;
}

export type DesktopCommand =
  | { type: "panic"; source: "tray" | "shortcut" }
  | { type: "lift"; source: "overlay" | "tray" | "shortcut"; logged: boolean }
  | { type: "sensitivity"; value: Sensitivity }
  | { type: "config"; config: DesktopConfig };

export const IPC = {
  status: "watched:status",
  getConfig: "watched:get-config",
  setConfig: "watched:set-config",
  arm: "watched:arm",
  lift: "watched:lift",
  panic: "watched:panic",
  notify: "watched:notify",
  command: "watched:command",
  // overlay window
  overlayState: "watched:overlay-state",
  overlayLift: "watched:overlay-lift",
  overlayReady: "watched:overlay-ready",
} as const;
