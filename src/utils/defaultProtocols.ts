import type {
  ErgometerCalibration,
  ProtocolStage,
  ProtocolTemplate,
  RecordedSession,
  SubjectProfile,
} from '../types/ergometer';

export const STANDARD_WINGATE_STAGES: ProtocolStage[] = [
  {
    id: 'w-warmup',
    name: 'Warm-Up',
    type: 'warmup',
    durationSec: 60,
    loadMode: 'fixed-watts',
    bwFactorPct: null,
    targetWatts: 100,
  },
  {
    id: 'w-spinup',
    name: 'Unloaded Spin-Up',
    type: 'spinup',
    durationSec: 10,
    loadMode: 'unloaded',
    bwFactorPct: null,
    targetWatts: 0,
  },
  {
    id: 'w-sprint',
    name: '30s Wingate Sprint',
    type: 'sprint',
    durationSec: 30,
    loadMode: 'bw-factor',
    bwFactorPct: null, // Inherits active resistance factor (7.5%, 9.0%, or custom)
    targetWatts: 0,
  },
  {
    id: 'w-cooldown',
    name: 'Active Cool-Down',
    type: 'cooldown',
    durationSec: 60,
    loadMode: 'fixed-watts',
    bwFactorPct: null,
    targetWatts: 75,
  },
];

export const BUILTIN_CUSTOM_TEMPLATES: ProtocolTemplate[] = [
  {
    id: 'tpl-repeated-wingate-3x30',
    name: 'Repeated Wingate (3 × 30s)',
    description: 'Three maximal 30-second Wingate sprints separated by 120-second active recovery.',
    mode: 'custom-intervals',
    stages: [
      { id: 'rw-1', name: 'Warm-Up', type: 'warmup', durationSec: 45, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 100 },
      { id: 'rw-2', name: 'Spin-Up 1', type: 'spinup', durationSec: 10, loadMode: 'unloaded', bwFactorPct: null, targetWatts: 0 },
      { id: 'rw-3', name: 'Sprint 1 (30s)', type: 'sprint', durationSec: 30, loadMode: 'bw-factor', bwFactorPct: null, targetWatts: 0 },
      { id: 'rw-4', name: 'Recovery 1', type: 'recovery', durationSec: 120, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 75 },
      { id: 'rw-5', name: 'Spin-Up 2', type: 'spinup', durationSec: 10, loadMode: 'unloaded', bwFactorPct: null, targetWatts: 0 },
      { id: 'rw-6', name: 'Sprint 2 (30s)', type: 'sprint', durationSec: 30, loadMode: 'bw-factor', bwFactorPct: null, targetWatts: 0 },
      { id: 'rw-7', name: 'Recovery 2', type: 'recovery', durationSec: 120, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 75 },
      { id: 'rw-8', name: 'Spin-Up 3', type: 'spinup', durationSec: 10, loadMode: 'unloaded', bwFactorPct: null, targetWatts: 0 },
      { id: 'rw-9', name: 'Sprint 3 (30s)', type: 'sprint', durationSec: 30, loadMode: 'bw-factor', bwFactorPct: null, targetWatts: 0 },
      { id: 'rw-10', name: 'Cool-Down', type: 'cooldown', durationSec: 60, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 70 },
    ],
  },
  {
    id: 'tpl-alactic-6x10',
    name: 'Alactic Sprint Profile (4 × 10s)',
    description: 'Short maximal phosphocreatine sprints with 30-second recovery for peak neuromuscular power.',
    mode: 'custom-intervals',
    stages: [
      { id: 'al-1', name: 'Warm-Up', type: 'warmup', durationSec: 30, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 90 },
      { id: 'al-2', name: 'Spin-Up 1', type: 'spinup', durationSec: 4, loadMode: 'unloaded', bwFactorPct: null, targetWatts: 0 },
      { id: 'al-3', name: 'Peak Sprint 1', type: 'sprint', durationSec: 10, loadMode: 'bw-factor', bwFactorPct: null, targetWatts: 0 },
      { id: 'al-4', name: 'Recovery 1', type: 'recovery', durationSec: 30, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 70 },
      { id: 'al-5', name: 'Spin-Up 2', type: 'spinup', durationSec: 4, loadMode: 'unloaded', bwFactorPct: null, targetWatts: 0 },
      { id: 'al-6', name: 'Peak Sprint 2', type: 'sprint', durationSec: 10, loadMode: 'bw-factor', bwFactorPct: null, targetWatts: 0 },
      { id: 'al-7', name: 'Recovery 2', type: 'recovery', durationSec: 30, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 70 },
      { id: 'al-8', name: 'Spin-Up 3', type: 'spinup', durationSec: 4, loadMode: 'unloaded', bwFactorPct: null, targetWatts: 0 },
      { id: 'al-9', name: 'Peak Sprint 3', type: 'sprint', durationSec: 10, loadMode: 'bw-factor', bwFactorPct: null, targetWatts: 0 },
      { id: 'al-10', name: 'Recovery 3', type: 'recovery', durationSec: 30, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 70 },
      { id: 'al-11', name: 'Spin-Up 4', type: 'spinup', durationSec: 4, loadMode: 'unloaded', bwFactorPct: null, targetWatts: 0 },
      { id: 'al-12', name: 'Peak Sprint 4', type: 'sprint', durationSec: 10, loadMode: 'bw-factor', bwFactorPct: null, targetWatts: 0 },
      { id: 'al-13', name: 'Cool-Down', type: 'cooldown', durationSec: 45, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 65 },
    ],
  },
  {
    id: 'tpl-quick-wingate-30s',
    name: 'Express Wingate (10s Spin + 30s Sprint)',
    description: 'Direct 10-second unloaded spin-up straight into a 30-second Wingate sprint with brief recovery.',
    mode: 'custom-intervals',
    stages: [
      { id: 'ex-1', name: 'Unloaded Spin-Up', type: 'spinup', durationSec: 10, loadMode: 'unloaded', bwFactorPct: null, targetWatts: 0 },
      { id: 'ex-2', name: '30s Wingate Sprint', type: 'sprint', durationSec: 30, loadMode: 'bw-factor', bwFactorPct: null, targetWatts: 0 },
      { id: 'ex-3', name: 'Cool-Down', type: 'cooldown', durationSec: 15, loadMode: 'fixed-watts', bwFactorPct: null, targetWatts: 70 },
    ],
  },
];

export const DEFAULT_SUBJECT: SubjectProfile = {
  name: '',
  subjectId: '',
  weightKg: 0,
  weightUnit: 'kg',
  crankLengthMm: 172.5,
  notes: '',
};

export const DEFAULT_CALIBRATION: ErgometerCalibration = {
  wahooControlMode: 'dynamic-torque-erg',
  wahooResistanceGainPctPerNm: 1.25,
  unloadedResistancePct: 4.0,
  serialBaudRate: 38400,
  sampleRateHz: 5,
  calibrationVersion: 2,
};

const KEYS = {
  SESSIONS: 'ergolab_wingate_sessions_v1',
  SUBJECT: 'ergolab_wingate_subject_v1',
  ID_ONLY_MODE: 'ergolab_wingate_id_only_mode',
  CUSTOM_FACTORS: 'ergolab_wingate_custom_factors_v1',
  CUSTOM_TEMPLATES: 'ergolab_wingate_custom_templates_v1',
  CALIBRATION: 'ergolab_wingate_calibration_v1',
  THEME: 'ergolab_wingate_theme_v1',
};

export function loadIdOnlyMode(): boolean {
  try {
    return localStorage.getItem(KEYS.ID_ONLY_MODE) === 'true';
  } catch {
    return false;
  }
}

export function saveIdOnlyMode(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.ID_ONLY_MODE, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function loadStoredSessions(): RecordedSession[] {
  try {
    const raw = localStorage.getItem(KEYS.SESSIONS);
    return raw ? (JSON.parse(raw) as RecordedSession[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredSessions(sessions: RecordedSession[]): void {
  try {
    localStorage.setItem(KEYS.SESSIONS, JSON.stringify(sessions));
  } catch {
    // Storage quota exceeded safeguard
  }
}

export function loadStoredSubject(): SubjectProfile {
  try {
    const raw = localStorage.getItem(KEYS.SUBJECT);
    return raw ? { ...DEFAULT_SUBJECT, ...(JSON.parse(raw) as Partial<SubjectProfile>) } : DEFAULT_SUBJECT;
  } catch {
    return DEFAULT_SUBJECT;
  }
}

export function saveStoredSubject(subject: SubjectProfile): void {
  try {
    localStorage.setItem(KEYS.SUBJECT, JSON.stringify(subject));
  } catch {
    // Ignore
  }
}

export function loadStoredCustomFactors(): number[] {
  try {
    const raw = localStorage.getItem(KEYS.CUSTOM_FACTORS);
    return raw ? (JSON.parse(raw) as number[]) : [8.5, 10.0];
  } catch {
    return [8.5, 10.0];
  }
}

export function saveStoredCustomFactors(factors: number[]): void {
  try {
    localStorage.setItem(KEYS.CUSTOM_FACTORS, JSON.stringify(factors));
  } catch {
    // Ignore
  }
}

export function loadStoredCustomTemplates(): ProtocolTemplate[] {
  try {
    const raw = localStorage.getItem(KEYS.CUSTOM_TEMPLATES);
    if (!raw) return BUILTIN_CUSTOM_TEMPLATES;
    const parsed = JSON.parse(raw) as ProtocolTemplate[];
    return parsed.length > 0 ? parsed : BUILTIN_CUSTOM_TEMPLATES;
  } catch {
    return BUILTIN_CUSTOM_TEMPLATES;
  }
}

export function saveStoredCustomTemplates(templates: ProtocolTemplate[]): void {
  try {
    localStorage.setItem(KEYS.CUSTOM_TEMPLATES, JSON.stringify(templates));
  } catch {
    // Ignore
  }
}

export function loadStoredCalibration(): ErgometerCalibration {
  try {
    const raw = localStorage.getItem(KEYS.CALIBRATION);
    if (!raw) return DEFAULT_CALIBRATION;
    const parsed = JSON.parse(raw) as Partial<ErgometerCalibration>;
    // Auto-migrate v1 configs (which defaulted to unsupported FTMS 0x04 on KICKR Bike) once to Constant-Torque mode
    if (!parsed.calibrationVersion || parsed.calibrationVersion < 2) {
      return {
        ...DEFAULT_CALIBRATION,
        ...parsed,
        wahooControlMode: 'dynamic-torque-erg',
        calibrationVersion: 2,
      };
    }
    return { ...DEFAULT_CALIBRATION, ...parsed };
  } catch {
    return DEFAULT_CALIBRATION;
  }
}

export function saveStoredCalibration(calibration: ErgometerCalibration): void {
  try {
    localStorage.setItem(KEYS.CALIBRATION, JSON.stringify(calibration));
  } catch {
    // Ignore
  }
}

export function loadStoredTheme(): 'dark' | 'light' {
  try {
    const raw = localStorage.getItem(KEYS.THEME);
    return raw === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveStoredTheme(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // Ignore
  }
}
