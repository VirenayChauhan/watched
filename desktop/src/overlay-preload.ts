import { contextBridge, ipcRenderer } from "electron";
import { IPC, type ShieldPayload } from "./shared";

/** Deliberately tiny: read the shield state, ask to lift. Nothing else. */
contextBridge.exposeInMainWorld("shieldOverlay", {
  onState: (callback: (state: ShieldPayload) => void): (() => void) => {
    const handler = (_event: unknown, state: ShieldPayload) => callback(state);
    ipcRenderer.on(IPC.overlayState, handler as (event: unknown, ...args: unknown[]) => void);
    return () => {
      ipcRenderer.removeListener(IPC.overlayState, handler as (event: unknown, ...args: unknown[]) => void);
    };
  },
  lift: (): void => ipcRenderer.send(IPC.overlayLift),
  ready: (): void => ipcRenderer.send(IPC.overlayReady),
});
