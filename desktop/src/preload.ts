import { contextBridge, ipcRenderer } from "electron";
import {
  IPC,
  type DesktopCommand,
  type DesktopConfig,
  type DesktopStatus,
  type ShieldPayload,
} from "./shared";

/**
 * The only thing the web app can see of the native layer. Everything is
 * request/response over IPC with explicit payloads — no node, no fs, no shell.
 */
const bridge = {
  isDesktop: true as const,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
  getStatus: (): Promise<DesktopStatus> => ipcRenderer.invoke(IPC.status),
  getConfig: (): Promise<DesktopConfig> => ipcRenderer.invoke(IPC.getConfig),
  setConfig: (patch: Partial<DesktopConfig>): Promise<DesktopConfig> =>
    ipcRenderer.invoke(IPC.setConfig, patch),
  armShield: (payload: ShieldPayload): Promise<void> => ipcRenderer.invoke(IPC.arm, payload),
  liftShield: (): Promise<void> => ipcRenderer.invoke(IPC.lift),
  panic: (): Promise<void> => ipcRenderer.invoke(IPC.panic),
  notify: (payload: { title: string; body: string }): Promise<void> =>
    ipcRenderer.invoke(IPC.notify, payload),
  onCommand: (callback: (command: DesktopCommand) => void): (() => void) => {
    const handler = (_event: unknown, command: DesktopCommand) => callback(command);
    ipcRenderer.on(IPC.command, handler as (event: unknown, ...args: unknown[]) => void);
    return () => {
      ipcRenderer.removeListener(IPC.command, handler as (event: unknown, ...args: unknown[]) => void);
    };
  },
};

contextBridge.exposeInMainWorld("watchedDesktop", bridge);
