/**
 * Lightweight bridge between `virtual:pwa-register` and React UI so installed
 * lab PCs never reload silently mid-study. When a new build is detected,
 * subscribers receive a notification and can choose to reload or stay frozen
 * on the current version until their study block finishes.
 */

type UpdateListener = (available: boolean) => void;

let updateAvailable = false;
let applyUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const listeners = new Set<UpdateListener>();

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

export async function applyPendingPwaUpdate(): Promise<void> {
  if (applyUpdateFn) {
    await applyUpdateFn(true);
  } else {
    window.location.reload();
  }
}
