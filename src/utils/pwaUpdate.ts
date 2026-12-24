/**
 * Lightweight bridge between `virtual:pwa-register` and React UI.
 *
 * Default behavior: auto-updates are ON when the app is idle (never mid-test
 * or while inspecting an active/just-completed trace). Researchers running a
 * multi-week study can pause auto-updates in About & Lab Settings to keep their
 * workstation locked on the current release until data collection wraps up.
 */

const AUTO_UPDATE_STORAGE_KEY = 'wingatelab_auto_update_v1';

type UpdateListener = (available: boolean) => void;

let updateAvailable = false;
let applyUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const listeners = new Set<UpdateListener>();

export function isAutoUpdateEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTO_UPDATE_STORAGE_KEY);
    // Enabled by default unless explicitly paused by the researcher
    return raw !== 'paused';
  } catch {
    return true;
  }
}

export function setAutoUpdateEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_UPDATE_STORAGE_KEY, enabled ? 'auto' : 'paused');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function notifyPwaUpdateAvailable(
  updater: (reloadPage?: boolean) => Promise<void>
): void {
  applyUpdateFn = updater;
  updateAvailable = true;
  listeners.forEach((fn) => fn(true));
}

export function isPwaUpdateAvailable(): boolean {
  return updateAvailable;
}

export function subscribePwaUpdate(listener: UpdateListener): () => void {
  listeners.add(listener);
  if (updateAvailable) {
    listener(true);
  }
  return () => {
    listeners.delete(listener);
  };
}

const LAST_RELOAD_KEY = 'wingatelab_last_sw_reload_ms';

export async function applyPendingPwaUpdate(manual = false): Promise<void> {
  if (!manual) {
    try {
      const last = Number(window.sessionStorage.getItem(LAST_RELOAD_KEY) || '0');
      if (Date.now() - last < 15_000) {
        return;
      }
      window.sessionStorage.setItem(LAST_RELOAD_KEY, String(Date.now()));
    } catch {
      // Ignore storage access errors
    }
  }
  if (applyUpdateFn) {
    await applyUpdateFn(true);
  } else {
    window.location.reload();
  }
}
