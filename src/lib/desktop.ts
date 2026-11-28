/**
 * The native shell's surface, as seen from the web app.
 *
 * `desktop/src/preload.ts` is the source of truth; this file mirrors its shape so
 * the console can type-check in the browser build, where the bridge simply does
 * not exist. Nothing here imports Electron — the web bundle must stay clean.
 *
 * The division of labour: the web app still owns detection, policy, and the audit
 * trail. The shell only owns *coverage* — a native window over every display, and
 * the OS call that keeps that window out of screen captures.
 */

export type DesktopShieldStyle = "frost" | "curtain";
export type DesktopSensitivity = "relaxed" | "balanced" | "strict";

export interface DesktopConfig {
  shieldMode: DesktopShieldStyle | "auto";
  coverAllDisplays: boolean;
  captureProtection: boolean;
  blockInput: boolean;
  notifications: boolean;
  sensitivity: DesktopSensitivity;
  openAtLogin: boolean;
}

export interface DesktopStatus {
  platform: string;
  osVersion: string;
  appVersion: string;
  serving: "bundled" | "remote" | "dev";
  origin: string;
  shieldMode: DesktopShieldStyle;
  captureProtection: boolean;
  captureProtectionSupported: boolean;
  displays: number;
  config: DesktopConfig;
}

export interface DesktopShieldPayload {
  active: boolean;
  faces: number;
  sensitivity: DesktopSensitivity;
  triggerAt: number;
  responseMs?: number;
  at: string;
  sessionCode?: string;
  reason?: string;
}

export type DesktopCommand =
  | { type: "panic"; source: "tray" | "shortcut" }
  | { type: "lift"; source: "overlay" | "tray" | "shortcut"; logged: boolean }
  | { type: "sensitivity"; value: DesktopSensitivity }
  | { type: "config"; config: DesktopConfig };

export interface WatchedDesktopBridge {
  isDesktop: true;
  platform: string;
  versions: { electron: string; chrome: string };
  getStatus(): Promise<DesktopStatus>;
  getConfig(): Promise<DesktopConfig>;
  setConfig(patch: Partial<DesktopConfig>): Promise<DesktopConfig>;
  armShield(payload: DesktopShieldPayload): Promise<void>;
  liftShield(): Promise<void>;
  panic(): Promise<void>;
  notify(payload: { title: string; body: string }): Promise<void>;
  onCommand(callback: (command: DesktopCommand) => void): () => void;
}

export function getDesktopBridge(): WatchedDesktopBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { watchedDesktop?: WatchedDesktopBridge }).watchedDesktop;
  return bridge && bridge.isDesktop ? bridge : null;
}
