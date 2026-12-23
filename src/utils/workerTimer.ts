/**
 * Background-resilient interval timer backed by an inline Web Worker.
 *
 * Chrome/Edge aggressively throttle main-thread `window.setInterval` to >=1000 ms
 * when a tab is hidden or minimized. Running the tick source inside a dedicated
 * Web Worker keeps the Wingate stage clock, audio countdowns, and 5 Hz telemetry
 * logger unthrottled even if a researcher briefly switches windows.
 *
 * Falls back transparently to `window.setInterval` if Web Workers are unavailable.
 */
export function createPrecisionInterval(
  callback: () => void,
  intervalMs: number
): () => void {
  const safeMs = Math.max(10, Math.round(intervalMs));

  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
    try {
      const workerCode = `
        let timer = null;
        self.onmessage = function(e) {
          if (e.data && e.data.cmd === 'start') {
            if (timer !== null) clearInterval(timer);
            timer = setInterval(function() { self.postMessage(0); }, e.data.ms);
          } else if (e.data && e.data.cmd === 'stop') {
            if (timer !== null) clearInterval(timer);
            timer = null;
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const worker = new Worker(blobUrl);

      worker.onmessage = () => {
        callback();
      };
      worker.postMessage({ cmd: 'start', ms: safeMs });

      return () => {
        try {
          worker.postMessage({ cmd: 'stop' });
        } catch {
          // Ignore if already terminated
        }
        worker.terminate();
        URL.revokeObjectURL(blobUrl);
      };
    } catch {
      // Fallback to standard interval below
    }
  }

  const id = window.setInterval(callback, safeMs);
  return () => clearInterval(id);
}
