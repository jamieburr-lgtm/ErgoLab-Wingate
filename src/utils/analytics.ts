/**
 * Privacy-first Umami Analytics wrapper for WingateLab.
 *
 * - Manual pageviews reported as URL `/wingatelab`, title `WingateLab`
 * - All custom events prefixed with `wingatelab:` and tagged with `{ app: 'wingatelab' }`
 * - Zero PII: never sends participant names, IDs, weights, notes, or raw telemetry
 * - Offline-safe localStorage queue that automatically flushes when connectivity returns
 * - User opt-out toggle persisted in localStorage (also syncs Umami's native `umami.disabled`)
 */

export const UMAMI_WEBSITE_ID = 'd3406d67-322f-4eb4-9041-a783e66cb835';
export const UMAMI_SCRIPT_SRC = 'https://cloud.umami.is/script.js';
export const ANALYTICS_PAGE_URL = '/wingatelab';
export const ANALYTICS_PAGE_TITLE = 'WingateLab';
export const ANALYTICS_EVENT_PREFIX = 'wingatelab:';
export const ANALYTICS_APP_ID = 'wingatelab';

const OPT_OUT_STORAGE_KEY = 'wingatelab_analytics_opt_out_v1';
const QUEUE_STORAGE_KEY = 'wingatelab_analytics_queue_v1';
const UMAMI_NATIVE_DISABLED_KEY = 'umami.disabled';
const MAX_QUEUED_ITEMS = 100;

export type AnalyticsEventValue = string | number | boolean;
export type AnalyticsEventData = Record<string, AnalyticsEventValue>;

interface UmamiTracker {
  track: {
    (): void;
    (eventName: string, eventData?: AnalyticsEventData): void;
    (callback: (props: Record<string, unknown>) => Record<string, unknown>): void;
  };
}

declare global {
  interface Window {
    umami?: UmamiTracker;
  }
}

type QueuedAnalyticsItem =
  | {
      kind: 'pageview';
      queuedAtMs: number;
    }
  | {
      kind: 'event';
      name: string;
      data: AnalyticsEventData;
      queuedAtMs: number;
    };

let initialized = false;
let flushPollTimer: number | null = null;
let flushing = false;
let dynamicScriptInjecting = false;

export function isAnalyticsOptedOut(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return (
      window.localStorage.getItem(OPT_OUT_STORAGE_KEY) === 'true' ||
      window.localStorage.getItem(UMAMI_NATIVE_DISABLED_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export function setAnalyticsOptOut(optedOut: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OPT_OUT_STORAGE_KEY, optedOut ? 'true' : 'false');
    if (optedOut) {
      window.localStorage.setItem(UMAMI_NATIVE_DISABLED_KEY, '1');
      clearQueue();
    } else {
      window.localStorage.removeItem(UMAMI_NATIVE_DISABLED_KEY);
      ensureScriptLoadedAndFlush();
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function readQueue(): QueuedAnalyticsItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedAnalyticsItem[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedAnalyticsItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(QUEUE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        QUEUE_STORAGE_KEY,
        JSON.stringify(items.slice(-MAX_QUEUED_ITEMS))
      );
    }
  } catch {
    // Ignore storage errors
  }
}

function clearQueue(): void {
  writeQueue([]);
}

function enqueueItem(item: QueuedAnalyticsItem): void {
  if (isAnalyticsOptedOut()) return;
  const current = readQueue();
  current.push(item);
  writeQueue(current);
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function isUmamiReady(): boolean {
  return typeof window !== 'undefined' && typeof window.umami?.track === 'function';
}

function dispatchItemNow(item: QueuedAnalyticsItem): boolean {
  if (isAnalyticsOptedOut() || !isOnline() || !isUmamiReady()) {
    return false;
  }
  try {
    if (item.kind === 'pageview') {
      window.umami!.track((props) => ({
        ...props,
        url: ANALYTICS_PAGE_URL,
        title: ANALYTICS_PAGE_TITLE,
      }));
    } else {
      window.umami!.track((props) => ({
        ...props,
        url: ANALYTICS_PAGE_URL,
        title: ANALYTICS_PAGE_TITLE,
        name: item.name,
        data: item.data,
      }));
    }
    return true;
  } catch {
    return false;
  }
}

export function flushAnalyticsQueue(): void {
  if (typeof window === 'undefined' || flushing) return;
  if (isAnalyticsOptedOut()) {
    clearQueue();
    return;
  }
  if (!isOnline() || !isUmamiReady()) return;

  const queued = readQueue();
  if (queued.length === 0) return;

  flushing = true;
  try {
    const remaining: QueuedAnalyticsItem[] = [];
    for (const item of queued) {
      const sent = dispatchItemNow(item);
      if (!sent) {
        remaining.push(item);
      }
    }
    writeQueue(remaining);
  } finally {
    flushing = false;
  }
}

function startReadinessPoll(): void {
  if (typeof window === 'undefined' || flushPollTimer !== null) return;
  let attempts = 0;
  flushPollTimer = window.setInterval(() => {
    attempts += 1;
    if (isAnalyticsOptedOut()) {
      stopReadinessPoll();
      return;
    }
    if (isUmamiReady() && isOnline()) {
      flushAnalyticsQueue();
      stopReadinessPoll();
      return;
    }
    if (attempts >= 35) {
      stopReadinessPoll();
    }
  }, 400);
}

function stopReadinessPoll(): void {
  if (flushPollTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(flushPollTimer);
    flushPollTimer = null;
  }
}

/**
 * Ensures the Umami script is loaded (e.g., if the PWA originally launched offline and later came online),
 * then flushes any offline-queued events.
 */
function ensureScriptLoadedAndFlush(): void {
  if (typeof window === 'undefined' || isAnalyticsOptedOut() || !isOnline()) return;

  if (isUmamiReady()) {
    flushAnalyticsQueue();
    return;
  }

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${UMAMI_SCRIPT_SRC}"]`
  );

  // If the static script tag failed while offline, replace it once online so Umami boots cleanly
  if (!existing || (!dynamicScriptInjecting && document.readyState === 'complete')) {
    if (existing && !isUmamiReady()) {
      existing.remove();
    }
    dynamicScriptInjecting = true;
    const script = document.createElement('script');
    script.defer = true;
    script.src = UMAMI_SCRIPT_SRC;
    script.setAttribute('data-website-id', UMAMI_WEBSITE_ID);
    script.setAttribute('data-auto-track', 'false');
    script.onload = () => {
      dynamicScriptInjecting = false;
      flushAnalyticsQueue();
    };
    script.onerror = () => {
      dynamicScriptInjecting = false;
    };
    document.head.appendChild(script);
  }

  startReadinessPoll();
}

export function initAnalytics(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  // Keep native Umami flag synchronized with our persisted preference on boot
  if (isAnalyticsOptedOut()) {
    try {
      window.localStorage.setItem(UMAMI_NATIVE_DISABLED_KEY, '1');
    } catch {
      // Ignore
    }
    clearQueue();
  }

  window.addEventListener('online', () => {
    if (!isAnalyticsOptedOut()) {
      ensureScriptLoadedAndFlush();
    }
  });

  if (!isAnalyticsOptedOut() && isOnline()) {
    startReadinessPoll();
  }
}

export function trackPageview(): void {
  if (typeof window === 'undefined' || isAnalyticsOptedOut()) return;
  initAnalytics();

  const item: QueuedAnalyticsItem = {
    kind: 'pageview',
    queuedAtMs: Date.now(),
  };

  if (!dispatchItemNow(item)) {
    enqueueItem(item);
    if (isOnline()) {
      startReadinessPoll();
    }
  }
}

export function trackEvent(eventName: string, extraData?: AnalyticsEventData): void {
  if (typeof window === 'undefined' || isAnalyticsOptedOut()) return;
  initAnalytics();

  const prefixedName = eventName.startsWith(ANALYTICS_EVENT_PREFIX)
    ? eventName
    : `${ANALYTICS_EVENT_PREFIX}${eventName}`;

  const data: AnalyticsEventData = {
    app: ANALYTICS_APP_ID,
    ...extraData,
  };

  const item: QueuedAnalyticsItem = {
    kind: 'event',
    name: prefixedName,
    data,
    queuedAtMs: Date.now(),
  };

  if (!dispatchItemNow(item)) {
    enqueueItem(item);
    if (isOnline()) {
      startReadinessPoll();
    }
  }
}

export function getQueuedAnalyticsCount(): number {
  return readQueue().length;
}
