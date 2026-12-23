import type {
  ErgometerLiveReading,
  ProtocolStage,
  SubjectProfile,
} from '../types/ergometer';

export const HUD_BROADCAST_CHANNEL = 'guelph-hpl-athlete-hud-v1';
export const HUD_SNAPSHOT_STORAGE_KEY = 'guelph_hpl_hud_snapshot_v1';

export interface HudSyncPayload {
  testState: 'idle' | 'running' | 'completed';
  activeStage: ProtocolStage | undefined;
  activeStageIndex: number;
  totalStages: number;
  stageRemainingSec: number;
  totalRemainingSec: number;
  liveReading: ErgometerLiveReading;
  subject: SubjectProfile;
  resistanceFactorPct: number;
  livePeakW: number;
  liveMeanW: number;
  liveFatigueIndexPct: number;
  audioEnabled: boolean;
  wakeLockActive: boolean;
  /** Optional HIIT Training target maintenance power (W) set after Effort 1 */
  targetMaintainPowerW?: number | null;
  targetMaintainLabel?: string;
  effort1PeakW?: number;
  /** Optional custom lab header displayed in the Athlete HUD */
  labName?: string;
  showGuelphCrest?: boolean;
  labLogoSrc?: string;
  /** When true, hides live watts, cadence, torque, and HR on the Athlete HUD for blinded research trials */
  blindedMode?: boolean;
  sentAtMs: number;
}

export type HudRemoteCommand = 'start' | 'skip' | 'stop' | 'toggle-audio' | 'toggle-blinded';

export type HudBroadcastMessage =
  | { type: 'state'; payload: HudSyncPayload }
  | { type: 'hello' }
  | { type: 'command'; action: HudRemoteCommand };

/**
 * Returns the same-origin URL that launches the standalone Dual-Monitor Athlete HUD.
 * Uses a hash fragment so offline installed PWAs always hit the cached root document.
 */
export function getAthleteHudUrl(): string {
  if (typeof window === 'undefined') return '#athlete-hud';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '#athlete-hud';
  return url.toString();
}

export function isStandaloneHudWindow(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hash === '#athlete-hud' ||
    new URLSearchParams(window.location.search).get('hud') === '1'
  );
}

export function saveHudSnapshot(payload: HudSyncPayload): void {
  try {
    localStorage.setItem(HUD_SNAPSHOT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export function loadHudSnapshot(): HudSyncPayload | null {
  try {
    const raw = localStorage.getItem(HUD_SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HudSyncPayload;
    if (!parsed || typeof parsed.sentAtMs !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}
