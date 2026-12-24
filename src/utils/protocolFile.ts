import type {
  ProtocolPresetMode,
  ProtocolStage,
  StageLoadMode,
  StageType,
} from '../types/ergometer';
import { SOFTWARE_VERSION } from './labBranding';
import { trackEvent } from './analytics';

export const PROTOCOL_FILE_FORMAT = 'wingatelab-protocol-v1' as const;

export interface ShareableProtocolFile {
  format: typeof PROTOCOL_FILE_FORMAT;
  softwareVersion: string;
  exportedAtIso: string;
  name: string;
  description?: string;
  mode: ProtocolPresetMode;
  resistanceFactorPct: number;
  blindedHud: boolean;
  stages: ProtocolStage[];
}

export interface ImportedProtocolPayload {
  name: string;
  description: string;
  mode: ProtocolPresetMode;
  resistanceFactorPct: number;
  blindedHud: boolean;
  stages: ProtocolStage[];
}

const VALID_STAGE_TYPES: ReadonlySet<StageType> = new Set([
  'warmup',
  'spinup',
  'sprint',
  'recovery',
  'cooldown',
]);

const VALID_LOAD_MODES: ReadonlySet<StageLoadMode> = new Set([
  'bw-factor',
  'fixed-torque',
  'fixed-watts',
  'unloaded',
]);

function sanitizeFilename(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36) || 'protocol'
  );
}

export function exportProtocolFile(params: {
  name: string;
  description?: string;
  mode: ProtocolPresetMode;
  resistanceFactorPct: number;
  blindedHud: boolean;
  stages: ProtocolStage[];
}): void {
  const payload: ShareableProtocolFile = {
    format: PROTOCOL_FILE_FORMAT,
    softwareVersion: SOFTWARE_VERSION,
    exportedAtIso: new Date().toISOString(),
    name: params.name.trim() || (params.mode === 'wingate-30s' ? 'Standard 30s Wingate' : 'Custom Interval Protocol'),
    description: params.description?.trim() || undefined,
    mode: params.mode,
    resistanceFactorPct: Number(params.resistanceFactorPct.toFixed(2)),
    blindedHud: Boolean(params.blindedHud),
    stages: params.stages.map((s) => ({ ...s })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `wingatelab_protocol_${sanitizeFilename(payload.name)}_${dateTag}.json`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  trackEvent('data_exported', { format: 'protocol_json' });
}

export function parseProtocolFile(rawJson: string): ImportedProtocolPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Could not parse file — please select a valid WingateLab protocol (.json) file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid protocol file structure.');
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.stages) || obj.stages.length === 0) {
    throw new Error('Protocol file does not contain any valid test stages.');
  }

  const mode: ProtocolPresetMode =
    obj.mode === 'wingate-30s' ? 'wingate-30s' : 'custom-intervals';

  const rawFactor =
    typeof obj.resistanceFactorPct === 'number' && Number.isFinite(obj.resistanceFactorPct)
      ? obj.resistanceFactorPct
      : 7.5;
  const resistanceFactorPct = Number(Math.max(0.5, Math.min(20, rawFactor)).toFixed(2));
  const blindedHud = Boolean(obj.blindedHud);

  const stages: ProtocolStage[] = [];
  obj.stages.forEach((rawStage, idx) => {
    if (!rawStage || typeof rawStage !== 'object') return;
    const s = rawStage as Record<string, unknown>;
    const rawType = typeof s.type === 'string' ? (s.type as StageType) : 'sprint';
    const type: StageType = VALID_STAGE_TYPES.has(rawType) ? rawType : 'sprint';

    const rawLoadMode = typeof s.loadMode === 'string' ? (s.loadMode as StageLoadMode) : 'bw-factor';
    const loadMode: StageLoadMode = VALID_LOAD_MODES.has(rawLoadMode) ? rawLoadMode : 'bw-factor';

    const rawDuration =
      typeof s.durationSec === 'number' && Number.isFinite(s.durationSec) ? s.durationSec : 30;
    const durationSec = Math.max(1, Math.min(7200, Math.round(rawDuration)));

    const bwFactorPct =
      typeof s.bwFactorPct === 'number' && Number.isFinite(s.bwFactorPct)
        ? Number(Math.max(0.5, Math.min(20, s.bwFactorPct)).toFixed(2))
        : null;

    const targetWatts =
      typeof s.targetWatts === 'number' && Number.isFinite(s.targetWatts)
        ? Math.max(0, Math.min(2000, Math.round(s.targetWatts)))
        : 100;

    const targetTorqueNm =
      typeof s.targetTorqueNm === 'number' && Number.isFinite(s.targetTorqueNm)
        ? Number(Math.max(5, Math.min(160, s.targetTorqueNm)).toFixed(2))
        : undefined;

    stages.push({
      id: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      name:
        typeof s.name === 'string' && s.name.trim().length > 0
          ? s.name.trim().slice(0, 60)
          : `Stage ${idx + 1}`,
      type,
      durationSec,
      loadMode,
      bwFactorPct,
      ...(targetTorqueNm !== undefined ? { targetTorqueNm } : {}),
      targetWatts,
    });
  });

  if (stages.length === 0) {
    throw new Error('No valid stages found in this protocol file.');
  }

  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 80)
      : mode === 'wingate-30s'
        ? 'Imported 30s Wingate'
        : 'Imported Interval Protocol';

  const totalSec = stages.reduce((sum, st) => sum + st.durationSec, 0);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const fallbackDesc = `${stages.length} stages · ${mins > 0 ? `${mins}m ${secs}s` : `${secs}s`} · ${resistanceFactorPct}% BW`;

  const description =
    typeof obj.description === 'string' && obj.description.trim().length > 0
      ? obj.description.trim().slice(0, 140)
      : fallbackDesc;

  return {
    name,
    description,
    mode,
    resistanceFactorPct,
    blindedHud,
    stages,
  };
}
