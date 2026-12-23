import type { ProtocolStage, TelemetrySample } from '../types/ergometer';
import { monarkKpToTorqueNm } from './wingatePhysics';

export type HiitLoadUnit = 'bw-pct' | 'torque-nm' | 'monark-kp' | 'fixed-watts';
export type HiitLoadPattern = 'uniform' | 'per-effort';

export interface HiitTrainingConfig {
  /** Number of all-out Wingate-style sprint efforts (2–16) */
  effortCount: number;
  /** Duration of each all-out sprint effort in seconds (5–60) */
  effortDurationSec: number;
  /** Recovery rest interval between efforts in seconds (10–360) */
  restDurationSec: number;
  /** Optional warm-up duration at 100 W before Effort 1 (0–600s) */
  warmupDurationSec: number;
  /** Short unloaded spin-up lead-in right before each sprint load drop (0–15s) */
  spinupDurationSec: number;
  /** Optional cool-down duration at 65 W after final effort (0–300s) */
  cooldownDurationSec: number;
  /** Active recovery power during rest intervals in Watts (0 = unloaded light spin) */
  restWatts: number;
  /** Visual maintenance bar percentage of Effort 1 benchmark (e.g. 85, 90, 95, 100) */
  targetCuePct: number;
  /** Whether the maintenance cue bar is anchored to Effort 1 Mean Power or Effort 1 Peak Power */
  targetCueBasis: 'mean' | 'peak';
  /** Effort load unit: % BW (Wingate default) or direct input in N·m, Monark kp, or fixed Watts */
  loadUnit: HiitLoadUnit;
  /** Whether all efforts share one resistance or each effort specifies its own load */
  loadPattern: HiitLoadPattern;
  /** Direct uniform load value when loadUnit !== 'bw-pct' and loadPattern === 'uniform' */
  uniformDirectValue: number;
  /** Per-effort load values (in active loadUnit) when loadPattern === 'per-effort' */
  perEffortValues: number[];
}

export interface HiitPreset {
  id: string;
  label: string;
  caption: string;
  patch: Partial<HiitTrainingConfig>;
}

export const DEFAULT_HIIT_CONFIG: HiitTrainingConfig = {
  effortCount: 4,
  effortDurationSec: 30,
  restDurationSec: 120,
  warmupDurationSec: 120,
  spinupDurationSec: 5,
  cooldownDurationSec: 120,
  restWatts: 60,
  targetCuePct: 100,
  targetCueBasis: 'mean',
  loadUnit: 'bw-pct',
  loadPattern: 'uniform',
  uniformDirectValue: 50,
  perEffortValues: [7.5, 7.5, 7.5, 7.5],
};

export const HIIT_PRESETS: HiitPreset[] = [
  {
    id: 'classic-sit',
    label: 'Classic SIT',
    caption: '4 × 30s · 4:00 rest',
    patch: { effortCount: 4, effortDurationSec: 30, restDurationSec: 240, spinupDurationSec: 5 },
  },
  {
    id: 'short-sit',
    label: 'Short SIT',
    caption: '6 × 20s · 2:00 rest',
    patch: { effortCount: 6, effortDurationSec: 20, restDurationSec: 120, spinupDurationSec: 5 },
  },
  {
    id: 'sprint-15-90',
    label: 'Sprint 15/90',
    caption: '8 × 15s · 1:30 rest',
    patch: { effortCount: 8, effortDurationSec: 15, restDurationSec: 90, spinupDurationSec: 5 },
  },
  {
    id: 'tabata-allout',
    label: 'Tabata All-Out',
    caption: '8 × 20s · 10s rest',
    patch: { effortCount: 8, effortDurationSec: 20, restDurationSec: 10, spinupDurationSec: 0 },
  },
];

export interface HiitBoutSummary {
  effortNumber: number;
  stageIndex: number;
  status: 'pending' | 'active' | 'completed';
  meanPowerW: number;
  peakPowerW: number;
  meanCadenceRpm: number;
  peakHrBpm: number;
  workKj: number;
  sampleCount: number;
  pctOfTarget: number | null;
}

export interface HiitSessionTracker {
  bouts: HiitBoutSummary[];
  effort1MeanW: number;
  effort1PeakW: number;
  benchmarkLocked: boolean;
  targetPowerW: number | null;
  targetLabel: string;
  activeEffortNumber: number | null;
  nextEffortNumber: number | null;
  completedEffortsCount: number;
}

const HIIT_CONFIG_STORAGE_KEY = 'guelph_hpl_hiit_config_v1';

export function loadStoredHiitConfig(): HiitTrainingConfig {
  try {
    const raw = localStorage.getItem(HIIT_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HIIT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<HiitTrainingConfig>;
    return {
      ...DEFAULT_HIIT_CONFIG,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_HIIT_CONFIG };
  }
}

export function saveStoredHiitConfig(cfg: HiitTrainingConfig): void {
  try {
    localStorage.setItem(HIIT_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveHiitEffortValue(
  config: HiitTrainingConfig,
  effortIndexZeroBased: number,
  resistanceFactorPct: number
): number {
  const fallback =
    config.loadUnit === 'bw-pct' ? resistanceFactorPct : config.uniformDirectValue;
  if (config.loadPattern === 'per-effort') {
    const raw = config.perEffortValues?.[effortIndexZeroBased];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return raw;
    }
  }
  return fallback;
}

export function formatHiitLoadValue(unit: HiitLoadUnit, value: number): string {
  switch (unit) {
    case 'bw-pct':
      return `${value.toFixed(1)}% BW`;
    case 'torque-nm':
      return `${value.toFixed(1)} N·m`;
    case 'monark-kp':
      return `${value.toFixed(2)} kp`;
    case 'fixed-watts':
      return `${Math.round(value)} W`;
  }
}

/**
 * Generates an executable ProtocolStage sequence for Wingate-style All-Out HIIT Training.
 * Supports uniform or per-effort loads in % BW, direct crank torque (N·m), Monark kp, or fixed Watts.
 */
export function buildHiitStages(
  config: HiitTrainingConfig,
  resistanceFactorPct: number
): ProtocolStage[] {
  const stages: ProtocolStage[] = [];
  const efforts = Math.max(2, Math.min(16, Math.round(config.effortCount)));
  const workSec = Math.max(5, Math.min(60, Math.round(config.effortDurationSec)));
  const restSec = Math.max(5, Math.min(600, Math.round(config.restDurationSec)));
  const warmupSec = Math.max(0, Math.min(600, Math.round(config.warmupDurationSec)));
  const spinupSec = Math.max(0, Math.min(15, Math.round(config.spinupDurationSec)));
  const cooldownSec = Math.max(0, Math.min(300, Math.round(config.cooldownDurationSec)));
  const restWatts = Math.max(0, Math.min(180, Math.round(config.restWatts)));
  const unit: HiitLoadUnit = config.loadUnit || 'bw-pct';

  if (warmupSec > 0) {
    stages.push({
      id: 'hiit-warmup',
      name: 'Training Warm-Up',
      type: 'warmup',
      durationSec: warmupSec,
      loadMode: 'fixed-watts',
      bwFactorPct: null,
      targetWatts: 100,
    });
  }

  for (let i = 1; i <= efforts; i++) {
    if (spinupSec > 0) {
      stages.push({
        id: `hiit-spinup-${i}`,
        name: `Effort ${i} Spin-Up`,
        type: 'spinup',
        durationSec: spinupSec,
        loadMode: 'unloaded',
        bwFactorPct: null,
        targetWatts: 0,
      });
    }

    const val = resolveHiitEffortValue(config, i - 1, resistanceFactorPct);
    const loadSuffix =
      config.loadPattern === 'per-effort' || unit !== 'bw-pct'
        ? ` (${formatHiitLoadValue(unit, val)})`
        : '';

    if (unit === 'fixed-watts') {
      stages.push({
        id: `hiit-effort-${i}`,
        name: `Effort ${i} Interval${loadSuffix}`,
        type: 'sprint',
        durationSec: workSec,
        loadMode: 'fixed-watts',
        bwFactorPct: null,
        targetWatts: Math.max(50, Math.min(2000, Math.round(val))),
      });
    } else if (unit === 'torque-nm' || unit === 'monark-kp') {
      const torqueNm =
        unit === 'monark-kp'
          ? monarkKpToTorqueNm(Math.max(0.5, Math.min(20, val)))
          : Math.max(5, Math.min(160, val));
      stages.push({
        id: `hiit-effort-${i}`,
        name: `Effort ${i} All-Out${loadSuffix}`,
        type: 'sprint',
        durationSec: workSec,
        loadMode: 'fixed-torque',
        bwFactorPct: null,
        targetTorqueNm: Number(torqueNm.toFixed(2)),
        targetWatts: 0,
      });
    } else {
      stages.push({
        id: `hiit-effort-${i}`,
        name: `Effort ${i} All-Out${loadSuffix}`,
        type: 'sprint',
        durationSec: workSec,
        loadMode: 'bw-factor',
        bwFactorPct: Math.max(0.5, Math.min(20, val)),
        targetWatts: 0,
      });
    }

    if (i < efforts) {
      stages.push({
        id: `hiit-rest-${i}`,
        name: `Rest ${i} of ${efforts - 1}`,
        type: 'recovery',
        durationSec: restSec,
        loadMode: restWatts > 0 ? 'fixed-watts' : 'unloaded',
        bwFactorPct: null,
        targetWatts: restWatts,
      });
    }
  }

  if (cooldownSec > 0) {
    stages.push({
      id: 'hiit-cooldown',
      name: 'Training Cool-Down',
      type: 'cooldown',
      durationSec: cooldownSec,
      loadMode: 'fixed-watts',
      bwFactorPct: null,
      targetWatts: 65,
    });
  }

  return stages;
}

/**
 * Tracks live & completed per-effort metrics and locks Effort 1 as the visual maintenance benchmark
 * as soon as Effort 1 completes.
 */
export function computeHiitTracker(
  samples: TelemetrySample[],
  stages: ProtocolStage[],
  currentStageIdx: number,
  testState: 'idle' | 'running' | 'completed',
  config: HiitTrainingConfig
): HiitSessionTracker {
  const sprintStages = stages
    .map((stage, idx) => ({ stage, idx }))
    .filter(({ stage }) => stage.type === 'sprint');

  const rawBouts: Array<Omit<HiitBoutSummary, 'pctOfTarget'>> = sprintStages.map(
    ({ idx }, i) => {
      const effortNumber = i + 1;
      const boutSamples = samples.filter((s) => s.stageIndex === idx);

      let status: 'pending' | 'active' | 'completed' = 'pending';
      if (testState === 'running') {
        if (idx < currentStageIdx) status = 'completed';
        else if (idx === currentStageIdx) status = 'active';
      } else if (testState === 'completed') {
        if (boutSamples.length > 0) status = 'completed';
      }

      let sumP = 0;
      let peakP = 0;
      let sumCad = 0;
      let peakHr = 0;
      let workJ = 0;

      for (let j = 0; j < boutSamples.length; j++) {
        const s = boutSamples[j];
        sumP += s.powerW;
        if (s.powerW > peakP) peakP = s.powerW;
        sumCad += s.cadenceRpm;
        if (s.heartRateBpm > peakHr) peakHr = s.heartRateBpm;
        if (j > 0) {
          const dt = Math.max(0, s.elapsedSec - boutSamples[j - 1].elapsedSec);
          workJ += ((s.powerW + boutSamples[j - 1].powerW) / 2) * dt;
        }
      }

      const meanPowerW = boutSamples.length > 0 ? sumP / boutSamples.length : 0;
      const meanCadenceRpm = boutSamples.length > 0 ? sumCad / boutSamples.length : 0;

      return {
        effortNumber,
        stageIndex: idx,
        status,
        meanPowerW: Math.round(meanPowerW),
        peakPowerW: Math.round(peakP),
        meanCadenceRpm: Number(meanCadenceRpm.toFixed(1)),
        peakHrBpm: Math.round(peakHr),
        workKj: Number((workJ / 1000).toFixed(2)),
        sampleCount: boutSamples.length,
      };
    }
  );

  const effort1 = rawBouts[0];
  const benchmarkLocked = Boolean(
    effort1 && effort1.status === 'completed' && effort1.sampleCount > 0 && effort1.meanPowerW > 0
  );
  const effort1MeanW = effort1 ? effort1.meanPowerW : 0;
  const effort1PeakW = effort1 ? effort1.peakPowerW : 0;

  const basisVal = config.targetCueBasis === 'peak' ? effort1PeakW : effort1MeanW;
  const targetPowerW =
    benchmarkLocked && basisVal > 0
      ? Math.round(basisVal * (config.targetCuePct / 100))
      : null;

  const targetLabel =
    config.targetCueBasis === 'peak'
      ? `${config.targetCuePct}% of Effort 1 Peak`
      : `${config.targetCuePct}% of Effort 1 Mean`;

  const bouts: HiitBoutSummary[] = rawBouts.map((b) => ({
    ...b,
    pctOfTarget:
      targetPowerW && targetPowerW > 0 && b.sampleCount > 0
        ? Math.round((b.meanPowerW / targetPowerW) * 100)
        : null,
  }));

  const activeBout = bouts.find((b) => b.status === 'active') || null;
  const nextBout = bouts.find((b) => b.status === 'pending') || null;
  const completedEffortsCount = bouts.filter((b) => b.status === 'completed').length;

  return {
    bouts,
    effort1MeanW,
    effort1PeakW,
    benchmarkLocked,
    targetPowerW,
    targetLabel,
    activeEffortNumber: activeBout ? activeBout.effortNumber : null,
    nextEffortNumber: nextBout ? nextBout.effortNumber : null,
    completedEffortsCount,
  };
}

export function formatShortDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${m}:00` : `${m}:${String(rem).padStart(2, '0')}`;
}
