import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  FileJson,
  Flame,
  Maximize2,
  Minus,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Square,
  Target,
} from 'lucide-react';
import type {
  ConnectionState,
  ErgometerCalibration,
  ErgometerDriverType,
  ErgometerLiveReading,
  ProtocolStage,
  RecordedSession,
  SubjectProfile,
  TelemetrySample,
} from '../types/ergometer';
import {
  HIIT_PRESETS,
  formatHiitLoadValue,
  formatShortDuration,
  resolveHiitEffortValue,
  type HiitLoadPattern,
  type HiitLoadUnit,
  type HiitSessionTracker,
  type HiitTrainingConfig,
} from '../utils/hiitProtocol';
import {
  calculateWingateLoad,
  exportSessionToCSV,
  exportSessionToJSON,
  kgToLbs,
  monarkKpToTorqueNm,
  torqueNmToMonarkKp,
} from '../utils/wingatePhysics';
import { TelemetryChart } from './TelemetryChart';

interface HiitTrainingViewProps {
  config: HiitTrainingConfig;
  onUpdateConfig: (patch: Partial<HiitTrainingConfig>) => void;
  stages: ProtocolStage[];
  chartStages: ProtocolStage[];
  tracker: HiitSessionTracker;
  subject: SubjectProfile;
  resistanceFactorPct: number;
  customFactors: number[];
  onChangeResistanceFactor: (val: number) => void;
  calibration: ErgometerCalibration;
  bikeState: ConnectionState;
  activeDriver: ErgometerDriverType | null;
  hrState: ConnectionState;
  hrName: string;
  liveReading: ErgometerLiveReading;
  /** Which workspace owns the currently running test, if any */
  activeRunContext: 'console' | 'training';
  testState: 'idle' | 'running' | 'completed';
  currentStageIdx: number;
  elapsedSec: number;
  stageElapsedSec: number;
  stageRemainingSec: number;
  totalRemainingSec: number;
  effectiveTotalDurationSec: number;
  recordedSamples: TelemetrySample[];
  needsHardwarePrompt: boolean;
  onDismissHardwarePromptAndPair: () => void;
  onLaunchSimAndStartTraining: () => void;
  onStartTraining: () => void;
  onSkipPhase: () => void;
  onStopTraining: () => void;
  onResetTrace: () => void;
  onOpenAthleteHud: () => void;
  onGoToConsole: () => void;
  latestCompletedSession: RecordedSession | null;
  onInspectLatestSession: (id: string) => void;
  startValidationError?: string | null;
}

export const HiitTrainingView: React.FC<HiitTrainingViewProps> = ({
  config,
  onUpdateConfig,
  stages,
  chartStages,
  tracker,
  subject,
  resistanceFactorPct,
  customFactors,
  onChangeResistanceFactor,
  calibration,
  bikeState,
  activeDriver,
  hrState,
  hrName,
  liveReading,
  activeRunContext,
  testState,
  currentStageIdx,
  elapsedSec,
  stageElapsedSec,
  stageRemainingSec,
  totalRemainingSec,
  effectiveTotalDurationSec,
  recordedSamples,
  needsHardwarePrompt,
  onDismissHardwarePromptAndPair,
  onLaunchSimAndStartTraining,
  onStartTraining,
  onSkipPhase,
  onStopTraining,
  onResetTrace,
  onOpenAthleteHud,
  onGoToConsole,
  latestCompletedSession,
  onInspectLatestSession,
  startValidationError,
}) => {
  const isConsoleRunning = testState === 'running' && activeRunContext === 'console';
  const isTrainingRunning = testState === 'running' && activeRunContext === 'training';
  const isTrainingCompleted = testState === 'completed' && activeRunContext === 'training';
  const isConfigLocked = testState === 'running';

  const wingateLoad = useMemo(
    () => calculateWingateLoad(subject.weightKg, resistanceFactorPct),
    [subject.weightKg, resistanceFactorPct]
  );

  const loadUnit: HiitLoadUnit = config.loadUnit || 'bw-pct';
  const loadPattern: HiitLoadPattern = config.loadPattern || 'uniform';
  const [showLoadOptions, setShowLoadOptions] = useState(
    () => (config.loadUnit || 'bw-pct') !== 'bw-pct' || (config.loadPattern || 'uniform') !== 'uniform'
  );
  const loadOptionsExpanded =
    showLoadOptions || loadUnit !== 'bw-pct' || loadPattern !== 'uniform';

  // Effective reference torque for the HIIT TelemetryChart target line (undefined when running fixed-watts intervals)
  const effectiveChartTargetTorqueNm = useMemo(() => {
    if (loadUnit === 'fixed-watts') return undefined;
    const activeEffortIdx =
      tracker.activeEffortNumber !== null ? tracker.activeEffortNumber - 1 : 0;
    const val = resolveHiitEffortValue(config, activeEffortIdx, resistanceFactorPct);
    if (loadUnit === 'torque-nm') return Number(val.toFixed(1));
    if (loadUnit === 'monark-kp') return Number(monarkKpToTorqueNm(val).toFixed(1));
    return calculateWingateLoad(subject.weightKg, val).crankTorqueNm;
  }, [loadUnit, tracker.activeEffortNumber, config, resistanceFactorPct, subject.weightKg]);

  const handleSelectLoadUnit = (nextUnit: HiitLoadUnit) => {
    if (nextUnit === loadUnit) return;
    let seedValue = resistanceFactorPct;
    if (nextUnit === 'torque-nm') {
      seedValue = Number(wingateLoad.crankTorqueNm.toFixed(1));
    } else if (nextUnit === 'monark-kp') {
      seedValue = Number(wingateLoad.monarkKp.toFixed(2));
    } else if (nextUnit === 'fixed-watts') {
      seedValue = Math.max(100, Math.round(wingateLoad.powerAt100RpmW / 10) * 10);
    }
    const perEffortSeed = Array.from({ length: config.effortCount }, () => seedValue);
    onUpdateConfig({
      loadUnit: nextUnit,
      uniformDirectValue: seedValue,
      perEffortValues: perEffortSeed,
    });
  };

  const handleSelectLoadPattern = (nextPattern: HiitLoadPattern) => {
    if (nextPattern === loadPattern) return;
    if (nextPattern === 'per-effort') {
      const baseVal =
        loadUnit === 'bw-pct' ? resistanceFactorPct : config.uniformDirectValue;
      const seeded = Array.from({ length: config.effortCount }, (_, idx) => {
        const existing = config.perEffortValues?.[idx];
        return typeof existing === 'number' && Number.isFinite(existing) && existing > 0
          ? existing
          : baseVal;
      });
      onUpdateConfig({ loadPattern: nextPattern, perEffortValues: seeded });
    } else {
      onUpdateConfig({ loadPattern: nextPattern });
    }
  };

  const handlePerEffortChange = (idx: number, rawVal: number) => {
    const baseVal =
      loadUnit === 'bw-pct' ? resistanceFactorPct : config.uniformDirectValue;
    const next = Array.from({ length: config.effortCount }, (_, i) =>
      resolveHiitEffortValue(config, i, baseVal)
    );
    next[idx] = rawVal;
    onUpdateConfig({ perEffortValues: next });
  };

  const handleApplyProgressiveStep = (stepPct: number) => {
    const baseVal = resolveHiitEffortValue(config, 0, resistanceFactorPct);
    const next = Array.from({ length: config.effortCount }, (_, i) => {
      const scaled = baseVal * (1 + i * stepPct);
      if (loadUnit === 'fixed-watts') return Math.max(50, Math.min(2000, Math.round(scaled / 5) * 5));
      if (loadUnit === 'monark-kp') return Number(Math.max(0.5, Math.min(20, scaled)).toFixed(2));
      if (loadUnit === 'torque-nm') return Number(Math.max(5, Math.min(160, scaled)).toFixed(1));
      return Number(Math.max(0.5, Math.min(20, scaled)).toFixed(1));
    });
    onUpdateConfig({ perEffortValues: next });
  };

  const plannedTotalSec = useMemo(
    () => stages.reduce((sum, s) => sum + s.durationSec, 0),
    [stages]
  );

  const activeStage = stages[currentStageIdx] || stages[0];
  const nextStage = stages[currentStageIdx + 1];
  const isSpinUpActive = isTrainingRunning && activeStage?.type === 'spinup';
  const isSprintActive = isTrainingRunning && activeStage?.type === 'sprint';
  const isRestActive = isTrainingRunning && activeStage?.type === 'recovery';
  const imminentLoadDrop =
    isTrainingRunning && nextStage?.type === 'sprint' && stageRemainingSec <= 3.5;

  const activeBout =
    tracker.activeEffortNumber !== null
      ? tracker.bouts[tracker.activeEffortNumber - 1] || null
      : null;

  // Bar scale for the Hero Target Maintenance Power Bar
  const targetW = tracker.targetPowerW;
  const maxBarScaleW = Math.max(
    targetW ? targetW * 1.45 : 800,
    tracker.effort1PeakW * 1.15,
    liveReading.powerW * 1.12,
    wingateLoad.powerAt100RpmW * 1.35,
    400
  );
  const liveFillPct = Math.min(100, Math.max(0, (liveReading.powerW / maxBarScaleW) * 100));
  const targetMarkerPct =
    targetW && targetW > 0
      ? Math.min(86, Math.max(18, (targetW / maxBarScaleW) * 100))
      : null;
  const peakMarkerPct =
    tracker.effort1PeakW > 0
      ? Math.min(96, Math.max(25, (tracker.effort1PeakW / maxBarScaleW) * 100))
      : null;

  const liveRatioToTarget =
    targetW && targetW > 0 ? liveReading.powerW / targetW : null;
  const liveDeltaW = targetW ? Math.round(liveReading.powerW - targetW) : 0;

  const maintenanceStatus = useMemo(() => {
    if (!tracker.benchmarkLocked || !targetW) {
      if (isSprintActive && tracker.activeEffortNumber === 1) {
        return {
          label: 'SETTING EFFORT 1 BENCHMARK — GO ALL-OUT',
          tone: 'text-[#9B1B2B] dark:text-[#E64559]',
          barBg: 'bg-[#9B1B2B] dark:bg-[#E64559]',
        };
      }
      return {
        label: 'Awaiting Effort 1 completion to lock Target Maintenance Bar',
        tone: 'text-neutral-500 dark:text-neutral-400',
        barBg: 'bg-neutral-400 dark:bg-neutral-600',
      };
    }

    if (!isSprintActive) {
      return {
        label: isRestActive
          ? `RECOVER — NEXT EFFORT TARGET: ${targetW} W`
          : isSpinUpActive
            ? `SPIN UP FAST — HOLD ${targetW} W AT LOAD DROP`
            : `BENCHMARK LOCKED AT ${targetW} W`,
        tone: isSpinUpActive
          ? 'text-amber-700 dark:text-[#F5A623]'
          : 'text-emerald-700 dark:text-emerald-400',
        barBg: 'bg-neutral-400 dark:bg-neutral-600',
      };
    }

    if ((liveRatioToTarget ?? 0) >= 1.0) {
      return {
        label: `ON TARGET (+${liveDeltaW} W ABOVE BAR)`,
        tone: 'text-emerald-700 dark:text-emerald-400',
        barBg: 'bg-emerald-500',
      };
    }
    if ((liveRatioToTarget ?? 0) >= 0.88) {
      return {
        label: `HOLD PACE (${liveDeltaW} W FROM BAR)`,
        tone: 'text-amber-700 dark:text-[#F5A623]',
        barBg: 'bg-[#F5A623]',
      };
    }
    return {
      label: `DRIVE HARDER (${liveDeltaW} W BELOW BAR)`,
      tone: 'text-[#9B1B2B] dark:text-[#E64559]',
      barBg: 'bg-[#E64559]',
    };
  }, [
    tracker.benchmarkLocked,
    tracker.activeEffortNumber,
    targetW,
    isSprintActive,
    isRestActive,
    isSpinUpActive,
    liveRatioToTarget,
    liveDeltaW,
  ]);

  const workToRestRatio = (config.restDurationSec / Math.max(1, config.effortDurationSec)).toFixed(1);
  const totalSprintWorkKj = useMemo(
    () => tracker.bouts.reduce((sum, b) => sum + b.workKj, 0),
    [tracker.bouts]
  );

  // Max value for the Bout-by-Bout Comparison Bar Chart
  const boutChartMaxW = useMemo(() => {
    const maxBout = Math.max(
      400,
      targetW ? targetW * 1.3 : 400,
      ...tracker.bouts.map((b) => Math.max(b.meanPowerW, b.peakPowerW))
    );
    return Math.ceil((maxBout * 1.1) / 100) * 100;
  }, [tracker.bouts, targetW]);

  const allFactorButtons = useMemo(() => {
    const base = [7.5, 9.0, ...customFactors.filter((f) => f !== 7.5 && f !== 9.0)];
    return base.sort((a, b) => a - b);
  }, [customFactors]);

  return (
    <div className="max-w-[1600px] mx-auto px-6 py-5 grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5 items-start">
      {/* LEFT TRAINING CONFIGURATION COLUMN */}
      <aside className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg divide-y divide-neutral-200 dark:divide-neutral-800">
        {/* 1. Training Header & Presets */}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#9B1B2B] dark:text-[#E64559] shrink-0" />
              <h1 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                Wingate HIIT Training
              </h1>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              {formatClock(plannedTotalSec)} · 1:{workToRestRatio}
            </span>
          </div>

          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
            Repeated all-out Wingate efforts with fixed % body-weight braking torque. Effort 1 automatically sets the visual target bar to maintain across remaining bouts.
          </p>

          <div className="grid grid-cols-2 gap-1.5">
            {HIIT_PRESETS.map((preset) => {
              const active =
                config.effortCount === preset.patch.effortCount &&
                config.effortDurationSec === preset.patch.effortDurationSec &&
                config.restDurationSec === preset.patch.restDurationSec;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isConfigLocked}
                  onClick={() => onUpdateConfig(preset.patch)}
                  className={`p-2 rounded-md border text-left transition-colors disabled:opacity-55 ${
                    active
                      ? 'bg-[#9B1B2B]/14 border-[#9B1B2B] dark:border-[#E64559] text-neutral-900 dark:text-white'
                      : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0B0B0E] text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <div className="text-xs font-semibold">{preset.label}</div>
                  <div className="text-[10.5px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                    {preset.caption}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Effort Duration, Rest Interval & Number of Efforts */}
        <div className="p-4 space-y-3.5">
          <h2 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            Interval Structure
          </h2>

          {/* Number of All-Out Efforts */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Number of Efforts
              </label>
              <span className="text-[10.5px] text-neutral-500 dark:text-neutral-400">
                All-out Wingate bouts (2–16)
              </span>
            </div>
            <div className="inline-flex items-center rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0B0B0E] overflow-hidden">
              <button
                type="button"
                disabled={isConfigLocked || config.effortCount <= 2}
                onClick={() =>
                  onUpdateConfig({ effortCount: Math.max(2, config.effortCount - 1) })
                }
                className="p-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 disabled:opacity-40"
                aria-label="Decrease number of efforts"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-10 text-center text-sm font-mono font-bold tabular-nums text-neutral-900 dark:text-white">
                {config.effortCount}
              </span>
              <button
                type="button"
                disabled={isConfigLocked || config.effortCount >= 16}
                onClick={() =>
                  onUpdateConfig({ effortCount: Math.min(16, config.effortCount + 1) })
                }
                className="p-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 disabled:opacity-40"
                aria-label="Increase number of efforts"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Effort Duration & Rest Interval */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                  Effort Duration
                </label>
                <span className="text-[10.5px] font-mono text-[#9B1B2B] dark:text-[#E64559] font-semibold">
                  All-Out
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  min={5}
                  max={60}
                  step={5}
                  disabled={isConfigLocked}
                  value={config.effortDurationSec}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!Number.isNaN(v)) {
                      onUpdateConfig({ effortDurationSec: Math.max(5, Math.min(60, v)) });
                    }
                  }}
                  className="w-full px-2.5 py-2 pr-8 text-sm font-mono font-semibold tabular-nums rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-neutral-400">
                  s
                </span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                  Rest Interval
                </label>
                <span className="text-[10.5px] font-mono tabular-nums text-neutral-500">
                  {formatShortDuration(config.restDurationSec)}
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  min={10}
                  max={600}
                  step={10}
                  disabled={isConfigLocked}
                  value={config.restDurationSec}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!Number.isNaN(v)) {
                      onUpdateConfig({ restDurationSec: Math.max(5, Math.min(600, v)) });
                    }
                  }}
                  className="w-full px-2.5 py-2 pr-8 text-sm font-mono font-semibold tabular-nums rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-neutral-400">
                  s
                </span>
              </div>
            </div>
          </div>

          {/* Warm-Up, Lead-In Spin-Up, Rest Load, Cool-Down */}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-neutral-100 dark:border-neutral-800/80">
            <div>
              <label className="block text-[10.5px] text-neutral-500 dark:text-neutral-400 mb-1">
                Warm-Up (s · 100W)
              </label>
              <input
                type="number"
                min={0}
                max={600}
                step={30}
                disabled={isConfigLocked}
                value={config.warmupDurationSec}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) {
                    onUpdateConfig({ warmupDurationSec: Math.max(0, Math.min(600, v)) });
                  }
                }}
                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[10.5px] text-neutral-500 dark:text-neutral-400 mb-1">
                Lead-In Spin-Up (s)
              </label>
              <input
                type="number"
                min={0}
                max={15}
                step={1}
                disabled={isConfigLocked}
                value={config.spinupDurationSec}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) {
                    onUpdateConfig({ spinupDurationSec: Math.max(0, Math.min(15, v)) });
                  }
                }}
                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[10.5px] text-neutral-500 dark:text-neutral-400 mb-1">
                Rest Load (W · 0=Free)
              </label>
              <input
                type="number"
                min={0}
                max={180}
                step={10}
                disabled={isConfigLocked}
                value={config.restWatts}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) {
                    onUpdateConfig({ restWatts: Math.max(0, Math.min(180, v)) });
                  }
                }}
                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[10.5px] text-neutral-500 dark:text-neutral-400 mb-1">
                Cool-Down (s · 65W)
              </label>
              <input
                type="number"
                min={0}
                max={300}
                step={30}
                disabled={isConfigLocked}
                value={config.cooldownDurationSec}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) {
                    onUpdateConfig({ cooldownDurationSec: Math.max(0, Math.min(300, v)) });
                  }
                }}
                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        {/* 3. Wingate / Custom HIIT Effort Load */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
              All-Out Effort Load
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  subject.weightKg >= 25
                    ? 'text-neutral-500 dark:text-neutral-400'
                    : 'text-rose-600 dark:text-rose-400 font-semibold'
                }`}
              >
                {subject.weightKg >= 25
                  ? subject.weightUnit === 'kg'
                    ? `${subject.weightKg.toFixed(1)} kg`
                    : `${kgToLbs(subject.weightKg)} lb`
                  : 'Weight req.'}
              </span>
              <button
                type="button"
                disabled={isConfigLocked}
                onClick={() => {
                  if (loadOptionsExpanded && (loadUnit !== 'bw-pct' || loadPattern !== 'uniform')) {
                    onUpdateConfig({ loadUnit: 'bw-pct', loadPattern: 'uniform' });
                    setShowLoadOptions(false);
                  } else {
                    setShowLoadOptions((v) => !v);
                  }
                }}
                className="text-[11px] font-medium text-[#9B1B2B] dark:text-[#E64559] hover:underline whitespace-nowrap disabled:opacity-50"
                title="Switch between % BW, N·m, kp, or Watts, or assign different loads per effort"
              >
                {loadOptionsExpanded
                  ? loadUnit !== 'bw-pct' || loadPattern !== 'uniform'
                    ? 'Reset % BW'
                    : 'Simple'
                  : 'Custom load…'}
              </button>
            </div>
          </div>

          {/* Progressive Disclosure: Load Unit & Uniform vs. Per-Effort Selector */}
          {loadOptionsExpanded && (
            <div className="grid grid-cols-1 gap-2 pt-0.5">
              <div className="inline-flex rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0B0B0E] p-0.5 text-[11px] font-mono">
                {(
                  [
                    { id: 'bw-pct', label: '% BW' },
                    { id: 'torque-nm', label: 'N·m' },
                    { id: 'monark-kp', label: 'kp' },
                    { id: 'fixed-watts', label: 'Watts' },
                  ] as const
                ).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    disabled={isConfigLocked}
                    onClick={() => handleSelectLoadUnit(u.id)}
                    className={`flex-1 py-1 px-1.5 rounded font-semibold transition-colors disabled:opacity-55 ${
                      loadUnit === u.id
                        ? 'bg-[#9B1B2B] text-white'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0B0B0E] p-0.5 text-[11px]">
                <button
                  type="button"
                  disabled={isConfigLocked}
                  onClick={() => handleSelectLoadPattern('uniform')}
                  className={`flex-1 py-1 px-2 rounded font-medium transition-colors disabled:opacity-55 ${
                    loadPattern === 'uniform'
                      ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  Same Each Effort
                </button>
                <button
                  type="button"
                  disabled={isConfigLocked}
                  onClick={() => handleSelectLoadPattern('per-effort')}
                  className={`flex-1 py-1 px-2 rounded font-medium transition-colors disabled:opacity-55 ${
                    loadPattern === 'per-effort'
                      ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  Per-Effort Loads
                </button>
              </div>
            </div>
          )}

          {loadPattern === 'uniform' ? (
            loadUnit === 'bw-pct' ? (
              <div className="flex flex-wrap gap-1.5">
                {allFactorButtons.map((fac) => {
                  const selected = Math.abs(resistanceFactorPct - fac) < 0.001;
                  return (
                    <button
                      key={fac}
                      type="button"
                      disabled={isConfigLocked}
                      onClick={() => onChangeResistanceFactor(fac)}
                      className={`px-2.5 py-1.5 rounded text-xs font-mono font-semibold tabular-nums border transition-colors disabled:opacity-55 ${
                        selected
                          ? 'bg-[#9B1B2B]/15 border-[#9B1B2B] dark:border-[#E64559] text-[#9B1B2B] dark:text-[#E64559]'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0B0B0E] text-neutral-600 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-700'
                      }`}
                    >
                      {fac.toFixed(1)}% BW
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={loadUnit === 'fixed-watts' ? 50 : loadUnit === 'monark-kp' ? 0.5 : 5}
                  max={loadUnit === 'fixed-watts' ? 2000 : loadUnit === 'monark-kp' ? 20 : 160}
                  step={loadUnit === 'fixed-watts' ? 10 : loadUnit === 'monark-kp' ? 0.25 : 1}
                  disabled={isConfigLocked}
                  value={config.uniformDirectValue}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v) && v > 0) {
                      onUpdateConfig({ uniformDirectValue: v });
                    }
                  }}
                  className="flex-1 px-2.5 py-1.5 text-sm font-mono font-semibold tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
                />
                <span className="text-xs font-mono font-semibold text-neutral-600 dark:text-neutral-400 shrink-0">
                  {loadUnit === 'torque-nm'
                    ? 'N·m (All Efforts)'
                    : loadUnit === 'monark-kp'
                      ? 'kp (All Efforts)'
                      : 'W ERG (All Efforts)'}
                </span>
              </div>
            )
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                <span>Load per effort ({loadUnit === 'bw-pct' ? '% BW' : loadUnit === 'torque-nm' ? 'N·m' : loadUnit === 'monark-kp' ? 'kp' : 'W'})</span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isConfigLocked}
                    onClick={() => handleApplyProgressiveStep(0)}
                    className="px-1.5 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 disabled:opacity-50"
                    title="Copy Effort #1 load to every bout"
                  >
                    Copy #1
                  </button>
                  <button
                    type="button"
                    disabled={isConfigLocked}
                    onClick={() => handleApplyProgressiveStep(0.1)}
                    className="px-1.5 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 disabled:opacity-50"
                    title="Increase load by +10% on each successive effort"
                  >
                    +10% Ramp
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
                {Array.from({ length: config.effortCount }, (_, idx) => {
                  const val = resolveHiitEffortValue(config, idx, resistanceFactorPct);
                  return (
                    <div key={idx} className="flex items-center gap-1.5">
                      <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 w-7 shrink-0">
                        #{idx + 1}
                      </span>
                      <input
                        type="number"
                        min={loadUnit === 'fixed-watts' ? 50 : loadUnit === 'monark-kp' ? 0.5 : loadUnit === 'torque-nm' ? 5 : 0.5}
                        max={loadUnit === 'fixed-watts' ? 2000 : loadUnit === 'monark-kp' ? 20 : loadUnit === 'torque-nm' ? 160 : 20}
                        step={loadUnit === 'fixed-watts' ? 10 : loadUnit === 'monark-kp' ? 0.25 : loadUnit === 'torque-nm' ? 1 : 0.5}
                        disabled={isConfigLocked}
                        value={val}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          if (!Number.isNaN(parsed) && parsed > 0) {
                            handlePerEffortChange(idx, parsed);
                          }
                        }}
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-neutral-100 dark:border-neutral-800/80 text-[11px] font-mono tabular-nums">
            {loadUnit === 'fixed-watts' ? (
              <>
                <div>
                  <div className="text-neutral-400 dark:text-neutral-500">Control Mode</div>
                  <div className="text-neutral-800 dark:text-neutral-200 font-semibold">
                    Fixed ERG Watts
                  </div>
                </div>
                <div>
                  <div className="text-neutral-400 dark:text-neutral-500">Effort 1 Target</div>
                  <div className="text-neutral-800 dark:text-neutral-200 font-semibold">
                    {formatHiitLoadValue('fixed-watts', resolveHiitEffortValue(config, 0, resistanceFactorPct))}
                  </div>
                </div>
              </>
            ) : (
              (() => {
                const eff1Val = resolveHiitEffortValue(config, 0, resistanceFactorPct);
                const eff1Torque =
                  loadUnit === 'torque-nm'
                    ? eff1Val
                    : loadUnit === 'monark-kp'
                      ? monarkKpToTorqueNm(eff1Val)
                      : calculateWingateLoad(subject.weightKg, eff1Val).crankTorqueNm;
                const eff1Kp = torqueNmToMonarkKp(eff1Torque);
                const eff1RefW = (eff1Torque * 2 * Math.PI * 100) / 60;
                return (
                  <>
                    <div>
                      <div className="text-neutral-400 dark:text-neutral-500">
                        {loadPattern === 'per-effort' ? 'Effort 1 Torque' : 'Sprint Torque'}
                      </div>
                      <div className="text-neutral-800 dark:text-neutral-200 font-semibold">
                        {eff1Torque.toFixed(1)} N·m ({eff1Kp.toFixed(2)} kp)
                      </div>
                    </div>
                    <div>
                      <div className="text-neutral-400 dark:text-neutral-500">Ref @ 100 RPM</div>
                      <div className="text-neutral-800 dark:text-neutral-200 font-semibold">
                        {Math.round(eff1RefW)} W
                      </div>
                    </div>
                  </>
                );
              })()
            )}
          </div>
        </div>

        {/* 4. Training Execution Controls */}
        <div className="p-4 space-y-2.5 bg-neutral-50/70 dark:bg-[#101014] rounded-b-lg">
          {isConsoleRunning ? (
            <div className="p-3 rounded-md bg-amber-500/10 border border-amber-500/40 space-y-2">
              <div className="text-xs font-semibold text-amber-800 dark:text-[#F5A623]">
                Wingate Console test is active
              </div>
              <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                Finish or stop the current test on the Console tab before starting a HIIT Training session.
              </p>
              <button
                type="button"
                onClick={onGoToConsole}
                className="w-full py-1.5 px-3 rounded text-xs font-semibold bg-[#9B1B2B] hover:bg-[#B41F32] text-white"
              >
                Return to Active Console Test
              </button>
            </div>
          ) : (
            <>
              {needsHardwarePrompt && bikeState !== 'connected' && (
                <div className="p-3 rounded-md bg-[#F5A623]/12 border border-[#F5A623]/40 space-y-2">
                  <div className="text-xs font-semibold text-amber-800 dark:text-[#F5A623]">
                    No ergometer paired yet
                  </div>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    Connect your Wahoo KICKR Bike / Lode / Velotron, or run training on the Bench Simulator.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onDismissHardwarePromptAndPair}
                      className="flex-1 py-1.5 px-2 text-[11px] font-semibold rounded bg-[#9B1B2B] text-white hover:bg-[#B41F32]"
                    >
                      Pair Bike
                    </button>
                    <button
                      type="button"
                      onClick={onLaunchSimAndStartTraining}
                      className="flex-1 py-1.5 px-2 text-[11px] font-semibold rounded border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200/50 dark:hover:bg-neutral-800"
                    >
                      Use Simulator
                    </button>
                  </div>
                </div>
              )}

              {startValidationError && !isTrainingRunning && (
                <div
                  role="alert"
                  className="p-2.5 rounded-md bg-rose-500/10 border border-rose-500/40 text-xs text-rose-800 dark:text-rose-200 space-y-1.5"
                >
                  <div>{startValidationError}</div>
                  <button
                    type="button"
                    onClick={onGoToConsole}
                    className="text-[11px] font-semibold text-[#9B1B2B] dark:text-[#E64559] hover:underline"
                  >
                    Enter Athlete Profile on Console &rarr;
                  </button>
                </div>
              )}

              {!isTrainingRunning ? (
                <button
                  type="button"
                  onClick={onStartTraining}
                  className="w-full py-2.5 px-4 rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Play className="w-4 h-4" />
                  Start {config.effortCount}×{config.effortDurationSec}s HIIT Training
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onSkipPhase}
                    className="py-2.5 px-3 rounded-md bg-[#F5A623] hover:bg-[#e59819] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    Skip Phase
                  </button>
                  <button
                    type="button"
                    onClick={onStopTraining}
                    className="py-2.5 px-3 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Stop &amp; Save
                  </button>
                </div>
              )}

              {recordedSamples.length > 0 && !isTrainingRunning && activeRunContext === 'training' && (
                <button
                  type="button"
                  onClick={onResetTrace}
                  className="w-full py-2 px-3 rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear Training Trace
                </button>
              )}

              <div className="pt-1 flex items-center justify-between text-[10.5px] font-mono text-neutral-400 dark:text-neutral-500">
                <span>Space: {isTrainingRunning ? 'Skip Phase' : 'Start'}</span>
                <span>F: HUD · M: Audio</span>
              </div>
            </>
          )}
        </div>
      </aside>

      {/* RIGHT MAIN TRAINING STAGE */}
      <section className="space-y-4 min-w-0">
        {/* Active Phase & Effort Countdown Banner */}
        <div
          className={`rounded-lg border px-4 py-3.5 space-y-3 transition-all ${
            imminentLoadDrop
              ? 'bg-[#F5A623]/18 border-[#F5A623] text-amber-950 dark:text-amber-100 shadow-[0_0_28px_-6px_rgba(245,166,35,0.45)]'
              : isSpinUpActive
                ? 'bg-[#F5A623]/10 border-[#F5A623]/70 text-neutral-900 dark:text-white shadow-[0_0_24px_-8px_rgba(245,166,35,0.35)]'
                : isSprintActive
                  ? 'bg-[#9B1B2B]/15 border-[#9B1B2B] dark:border-[#E64559] text-neutral-900 dark:text-white shadow-[0_0_28px_-6px_rgba(155,27,43,0.48)]'
                  : isRestActive
                    ? 'bg-emerald-500/8 border-emerald-500/45 text-neutral-900 dark:text-white'
                    : 'bg-white dark:bg-[#141418] border-neutral-200 dark:border-neutral-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5 min-w-0">
              <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                {isTrainingRunning
                  ? `Effort ${tracker.activeEffortNumber ?? tracker.nextEffortNumber ?? config.effortCount} of ${config.effortCount} · Stage ${currentStageIdx + 1}/${stages.length}${nextStage ? ` · Next: ${nextStage.name}` : ' · Final Stage'}`
                  : isTrainingCompleted
                    ? `HIIT Training Complete · ${tracker.completedEffortsCount} of ${config.effortCount} Efforts Saved`
                    : `Wingate HIIT Training · ${config.effortCount} × ${config.effortDurationSec}s All-Out / ${formatShortDuration(config.restDurationSec)} Rest`}
              </div>
              <div className="text-base font-semibold truncate">
                {imminentLoadDrop
                  ? `LOAD DROP IN ${Math.ceil(stageRemainingSec)}… ACCELERATE TO MAX RPM`
                  : isTrainingRunning && activeStage
                    ? `${activeStage.name} — ${
                        activeStage.loadMode === 'bw-factor'
                          ? (() => {
                              const fac = activeStage.bwFactorPct ?? resistanceFactorPct;
                              const tq = calculateWingateLoad(subject.weightKg, fac).crankTorqueNm;
                              return `All-Out ${fac.toFixed(1)}% BW (${tq.toFixed(1)} N·m)`;
                            })()
                          : activeStage.loadMode === 'fixed-torque'
                            ? (() => {
                                const tq = activeStage.targetTorqueNm ?? wingateLoad.crankTorqueNm;
                                return `All-Out ${tq.toFixed(1)} N·m (${torqueNmToMonarkKp(tq).toFixed(2)} kp)`;
                              })()
                            : activeStage.loadMode === 'fixed-watts'
                              ? activeStage.type === 'sprint'
                                ? `All-Out ${activeStage.targetWatts} W ERG`
                                : `${activeStage.targetWatts} W ${
                                    activeStage.type === 'warmup'
                                      ? 'Warm-Up'
                                      : activeStage.type === 'cooldown'
                                        ? 'Cool-Down'
                                        : 'Active Recovery'
                                  }`
                              : activeStage.type === 'spinup'
                                ? 'Unloaded Spin-Up'
                                : 'Free-Spin Rest'
                      }`
                    : loadPattern === 'per-effort'
                      ? `Ready for ${config.effortCount} Efforts (Custom Per-Effort ${
                          loadUnit === 'bw-pct'
                            ? '% BW'
                            : loadUnit === 'torque-nm'
                              ? 'N·m'
                              : loadUnit === 'monark-kp'
                                ? 'kp'
                                : 'W'
                        })`
                      : `Ready for ${config.effortCount} All-Out Efforts at ${formatHiitLoadValue(
                          loadUnit,
                          resolveHiitEffortValue(config, 0, resistanceFactorPct)
                        )}`}
              </div>
            </div>

            <div className="flex items-center gap-5 font-mono tabular-nums shrink-0">
              <div className="text-right">
                <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                  {isSprintActive
                    ? 'EFFORT LEFT'
                    : isSpinUpActive
                      ? 'SPIN-UP'
                      : isRestActive
                        ? 'REST LEFT'
                        : 'PHASE'}
                </div>
                <div
                  className={`text-2xl font-bold leading-none mt-0.5 ${
                    imminentLoadDrop
                      ? 'text-amber-700 dark:text-[#F5A623]'
                      : isSprintActive
                        ? 'text-[#9B1B2B] dark:text-[#E64559]'
                        : isRestActive
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : ''
                  }`}
                >
                  {isTrainingRunning
                    ? formatClockPrecise(stageRemainingSec)
                    : formatClock(config.effortDurationSec)}
                </div>
              </div>

              <div className="h-8 w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true" />

              <div className="text-right">
                <div className="text-[10px] text-neutral-500 dark:text-neutral-400">WORKOUT END</div>
                <div className="text-2xl font-bold leading-none mt-0.5 text-neutral-900 dark:text-neutral-100">
                  {isTrainingRunning
                    ? formatClock(totalRemainingSec)
                    : isTrainingCompleted
                      ? '00:00'
                      : formatClock(plannedTotalSec)}
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenAthleteHud}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-sans font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
                title="Open Athlete HUD (shows Target Maintenance Bar on single or 2nd monitor)"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                HUD
              </button>
            </div>
          </div>

          {/* Overall Workout Progress Bar */}
          <div className="w-full h-1.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-[width] duration-150 ${
                isSprintActive
                  ? 'bg-[#9B1B2B] dark:bg-[#C82337]'
                  : isRestActive
                    ? 'bg-emerald-500'
                    : 'bg-[#F5A623]'
              }`}
              style={{
                width: `${
                  isTrainingRunning
                    ? Math.min(
                        100,
                        ((effectiveTotalDurationSec - totalRemainingSec) /
                          Math.max(1, effectiveTotalDurationSec)) *
                          100
                      )
                    : isTrainingCompleted
                      ? 100
                      : 0
                }%`,
              }}
            />
          </div>
        </div>

        {/* HERO VISUAL CUE: Effort 1 Target Maintenance Power Bar */}
        <div
          className={`bg-white dark:bg-[#141418] border rounded-lg p-4 space-y-3 transition-all ${
            tracker.benchmarkLocked && isSprintActive
              ? (liveRatioToTarget ?? 0) >= 1.0
                ? 'border-emerald-500/70 shadow-[0_0_24px_-8px_rgba(16,185,129,0.4)]'
                : (liveRatioToTarget ?? 0) >= 0.88
                  ? 'border-[#F5A623]/70 shadow-[0_0_24px_-8px_rgba(245,166,35,0.35)]'
                  : 'border-[#9B1B2B]/75 dark:border-[#E64559]/75 shadow-[0_0_24px_-8px_rgba(155,27,43,0.45)]'
              : 'border-neutral-200 dark:border-neutral-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Target
                className={`w-4 h-4 shrink-0 ${
                  tracker.benchmarkLocked
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-neutral-400 dark:text-neutral-500'
                }`}
              />
              <div className="min-w-0">
                <h2 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  Target Maintenance Bar
                  {tracker.benchmarkLocked && targetW ? (
                    <span className="ml-2 font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {targetW} W
                    </span>
                  ) : null}
                </h2>
                <div className={`text-[11px] font-mono tabular-nums ${maintenanceStatus.tone}`}>
                  {maintenanceStatus.label}
                </div>
              </div>
            </div>

            {/* Interactive Maintenance Cue Threshold Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 rounded-md bg-neutral-100 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800 text-[11px] font-mono">
                {(['mean', 'peak'] as const).map((basis) => (
                  <button
                    key={basis}
                    type="button"
                    onClick={() => onUpdateConfig({ targetCueBasis: basis })}
                    className={`px-2 py-1 rounded transition-colors whitespace-nowrap ${
                      config.targetCueBasis === basis
                        ? 'bg-white dark:bg-[#1E1E24] text-neutral-900 dark:text-white font-semibold shadow-2xs'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    {basis === 'mean' ? 'E1 Mean' : 'E1 Peak'}
                  </button>
                ))}
              </div>
              <div className="inline-flex items-center p-0.5 rounded-md bg-neutral-100 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800 text-[11px] font-mono tabular-nums">
                {[85, 90, 95, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => onUpdateConfig({ targetCuePct: pct })}
                    className={`px-2 py-1 rounded transition-colors whitespace-nowrap ${
                      config.targetCuePct === pct
                        ? 'bg-white dark:bg-[#1E1E24] text-emerald-700 dark:text-emerald-400 font-semibold shadow-2xs'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Precision Horizontal Power Meter with Fixed Effort 1 Target Bar */}
          <div className="space-y-1.5">
            <div className="relative w-full h-12 rounded-md bg-neutral-100 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800 overflow-hidden">
              {/* Subtle quarter gridlines */}
              {[25, 50, 75].map((pct) => (
                <div
                  key={pct}
                  className="absolute inset-y-0 w-px bg-neutral-200/80 dark:bg-neutral-800/80 pointer-events-none"
                  style={{ left: `${pct}%` }}
                />
              ))}

              {/* Shaded Target Maintenance Zone (to the right of the Effort 1 bar) */}
              {targetMarkerPct !== null && (
                <div
                  className="absolute inset-y-0 right-0 bg-emerald-500/8 pointer-events-none"
                  style={{ left: `${targetMarkerPct}%` }}
                />
              )}

              {/* Live Instantaneous Power Fill */}
              <div
                className={`h-full transition-[width] duration-75 ${maintenanceStatus.barBg}`}
                style={{ width: `${liveFillPct}%` }}
              />

              {/* Live Power Numeric Value inside or beside bar */}
              <div className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-bold tabular-nums text-neutral-900 dark:text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] pointer-events-none">
                {Math.round(liveReading.powerW)} W
              </div>

              {/* Effort 1 Peak Secondary Reference Tick */}
              {tracker.benchmarkLocked && peakMarkerPct !== null && config.targetCueBasis === 'mean' && (
                <div
                  className="absolute inset-y-0 border-r border-dashed border-amber-500/75 pointer-events-none"
                  style={{ left: `${peakMarkerPct}%` }}
                  title={`Effort 1 Peak: ${tracker.effort1PeakW} W`}
                />
              )}

              {/* FIXED TARGET MAINTENANCE BAR (locked right after Effort 1!) */}
              {targetMarkerPct !== null && targetW !== null && (
                <>
                  <div
                    className="absolute inset-y-0 w-1 bg-neutral-950 dark:bg-white shadow-[0_0_12px_rgba(16,185,129,0.75)] pointer-events-none"
                    style={{ left: `calc(${targetMarkerPct}% - 2px)` }}
                  />
                  <div
                    className="absolute top-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-neutral-950/90 dark:bg-black/85 border border-emerald-400/70 text-[11px] font-mono font-bold text-emerald-300 tabular-nums pointer-events-none whitespace-nowrap"
                    style={{
                      left:
                        targetMarkerPct > 68
                          ? `calc(${targetMarkerPct}% - 122px)`
                          : `calc(${targetMarkerPct}% + 8px)`,
                    }}
                  >
                    MAINTAIN {targetW} W
                  </div>
                </>
              )}
            </div>

            {/* Calibration Strip Under Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              <span>0 W</span>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {tracker.benchmarkLocked ? (
                  <>
                    <span>
                      Effort 1 Mean:{' '}
                      <strong className="text-neutral-800 dark:text-neutral-200">
                        {tracker.effort1MeanW} W
                      </strong>
                    </span>
                    <span>
                      Effort 1 Peak:{' '}
                      <strong className="text-amber-700 dark:text-[#F5A623]">
                        {tracker.effort1PeakW} W
                      </strong>
                    </span>
                    {activeBout && activeBout.effortNumber > 1 && activeBout.sampleCount > 0 && (
                      <span>
                        Effort {activeBout.effortNumber} Avg:{' '}
                        <strong className="text-neutral-900 dark:text-white">
                          {activeBout.meanPowerW} W ({activeBout.pctOfTarget ?? 0}%)
                        </strong>
                      </span>
                    )}
                  </>
                ) : (
                  <span>
                    Complete Effort 1 to set your personal {tracker.targetLabel} bar
                  </span>
                )}
              </div>
              <span>{Math.round(maxBarScaleW)} W</span>
            </div>
          </div>
        </div>

        {/* 4-Column Live Telemetry Strip */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <TrainingMetricTile
            label="Instantaneous Power"
            value={Math.round(liveReading.powerW).toString()}
            unit="W"
            detail={`${(liveReading.powerW / Math.max(1, subject.weightKg)).toFixed(2)} W/kg`}
            accent="text-[#9B1B2B] dark:text-[#E64559]"
            prominent
            activeGlow={isSprintActive ? 'sprint' : 'none'}
          />
          <TrainingMetricTile
            label="Pedal Cadence"
            value={liveReading.cadenceRpm.toFixed(0)}
            unit="RPM"
            detail={`Torque ${liveReading.torqueNm.toFixed(1)} N·m`}
            accent="text-amber-700 dark:text-[#F5A623]"
            prominent
            activeGlow={isSpinUpActive ? 'spinup' : 'none'}
          />
          <TrainingMetricTile
            label="Heart Rate"
            value={liveReading.heartRateBpm > 0 ? String(liveReading.heartRateBpm) : '—'}
            unit={liveReading.heartRateBpm > 0 ? 'BPM' : ''}
            detail={
              hrState === 'connected'
                ? hrName
                : activeDriver === 'simulator'
                  ? 'Simulated HR stream'
                  : 'Pair BLE HR strap'
            }
            accent="text-sky-600 dark:text-sky-400"
          />
          <TrainingMetricTile
            label={tracker.benchmarkLocked ? 'Vs. Effort 1 Bar' : 'All-Out Load'}
            value={
              tracker.benchmarkLocked && liveRatioToTarget !== null && isSprintActive
                ? `${Math.round(liveRatioToTarget * 100)}`
                : tracker.benchmarkLocked && targetW
                  ? String(targetW)
                  : resistanceFactorPct.toFixed(1)
            }
            unit={
              tracker.benchmarkLocked && liveRatioToTarget !== null && isSprintActive
                ? '%'
                : tracker.benchmarkLocked && targetW
                  ? 'W BAR'
                  : '% BW'
            }
            detail={
              tracker.benchmarkLocked
                ? `Effort 1 Mean ${tracker.effort1MeanW} W · ${resistanceFactorPct.toFixed(1)}% BW`
                : `${wingateLoad.crankTorqueNm.toFixed(1)} N·m · ${
                    calibration.wahooControlMode === 'dynamic-torque-erg'
                      ? 'Constant-Torque'
                      : 'Resistance'
                  }`
            }
            accent={
              tracker.benchmarkLocked && liveRatioToTarget !== null && isSprintActive
                ? liveRatioToTarget >= 1.0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : liveRatioToTarget >= 0.88
                    ? 'text-amber-700 dark:text-[#F5A623]'
                    : 'text-[#9B1B2B] dark:text-[#E64559]'
                : undefined
            }
          />
        </div>

        {/* Bout-by-Bout Power Maintenance Comparison Chart */}
        <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
              Effort-by-Effort Maintenance Profile ({tracker.completedEffortsCount} / {config.effortCount} completed)
            </h2>
            <div className="flex items-center gap-4 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
              <span>Mean Power (bar) · Peak Power (cap)</span>
              {targetW && (
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  — Target {targetW} W
                </span>
              )}
            </div>
          </div>

          <div className="px-4 py-3">
            <svg
              viewBox="0 0 880 180"
              className="w-full h-auto block select-none"
              role="img"
              aria-label="Comparison of mean and peak power across all HIIT sprint efforts against Effort 1 target bar"
            >
              {/* Horizontal gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
                const y = 148 - frac * 126;
                const val = Math.round(boutChartMaxW * frac);
                return (
                  <g key={idx}>
                    <line
                      x1={48}
                      y1={y}
                      x2={862}
                      y2={y}
                      className="stroke-neutral-200 dark:stroke-neutral-800"
                      strokeWidth={idx === 0 ? 1.1 : 0.75}
                      strokeDasharray={idx === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={42}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-neutral-400 dark:fill-neutral-500 text-[9.5px] font-mono tabular-nums"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Effort Columns */}
              {tracker.bouts.map((b, i) => {
                const slotW = (862 - 58) / Math.max(1, tracker.bouts.length);
                const barW = Math.min(54, Math.max(14, slotW * 0.56));
                const cx = 58 + slotW * i + slotW / 2;
                const meanH = (b.meanPowerW / boutChartMaxW) * 126;
                const peakY = 148 - (b.peakPowerW / boutChartMaxW) * 126;
                const barY = 148 - meanH;

                let fillColor = 'rgba(163, 163, 163, 0.22)';
                if (b.sampleCount > 0) {
                  if (b.effortNumber === 1) {
                    fillColor = '#9B1B2B';
                  } else if (targetW && b.meanPowerW >= targetW) {
                    fillColor = '#10B981';
                  } else if (targetW && b.meanPowerW >= targetW * 0.88) {
                    fillColor = '#F5A623';
                  } else {
                    fillColor = '#E64559';
                  }
                }

                return (
                  <g key={b.effortNumber}>
                    {/* Placeholder outline for pending bouts */}
                    <rect
                      x={cx - barW / 2}
                      y={22}
                      width={barW}
                      height={126}
                      rx={3}
                      className={
                        b.status === 'active'
                          ? 'fill-[#9B1B2B]/10 stroke-[#E64559]/70'
                          : 'fill-neutral-100/60 dark:fill-neutral-900/50 stroke-neutral-200/70 dark:stroke-neutral-800/70'
                      }
                      strokeWidth={b.status === 'active' ? 1.3 : 0.75}
                    />

                    {/* Mean Power Column */}
                    {b.sampleCount > 0 && meanH > 0 && (
                      <rect
                        x={cx - barW / 2}
                        y={barY}
                        width={barW}
                        height={meanH}
                        rx={3}
                        fill={fillColor}
                        opacity={b.status === 'active' ? 0.92 : 0.86}
                      />
                    )}

                    {/* Peak Power Cap Tick */}
                    {b.sampleCount > 0 && b.peakPowerW > b.meanPowerW && (
                      <>
                        <line
                          x1={cx}
                          y1={peakY}
                          x2={cx}
                          y2={barY}
                          stroke="#F5A623"
                          strokeWidth="1.2"
                          opacity="0.7"
                        />
                        <line
                          x1={cx - barW * 0.34}
                          y1={peakY}
                          x2={cx + barW * 0.34}
                          y2={peakY}
                          stroke="#F5A623"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                      </>
                    )}

                    {/* Mean Power numeric value above bar */}
                    {b.sampleCount > 0 && (
                      <text
                        x={cx}
                        y={Math.max(14, Math.min(barY, peakY) - 5)}
                        textAnchor="middle"
                        className="fill-neutral-700 dark:fill-neutral-200 text-[9.5px] font-mono font-semibold tabular-nums"
                      >
                        {b.meanPowerW}W
                      </text>
                    )}

                    {/* Bout Label */}
                    <text
                      x={cx}
                      y={164}
                      textAnchor="middle"
                      className={`text-[10px] font-mono tabular-nums ${
                        b.status === 'active'
                          ? 'fill-[#9B1B2B] dark:fill-[#E64559] font-bold'
                          : 'fill-neutral-500 dark:fill-neutral-400'
                      }`}
                    >
                      E{b.effortNumber}
                    </text>
                  </g>
                );
              })}

              {/* Horizontal Effort 1 Target Maintenance Reference Line */}
              {targetW && targetW > 0 && (
                <g>
                  <line
                    x1={48}
                    y1={148 - (targetW / boutChartMaxW) * 126}
                    x2={862}
                    y2={148 - (targetW / boutChartMaxW) * 126}
                    stroke="#10B981"
                    strokeWidth="1.8"
                    strokeDasharray="6 4"
                  />
                  <text
                    x={860}
                    y={Math.max(14, 148 - (targetW / boutChartMaxW) * 126 - 5)}
                    textAnchor="end"
                    className="fill-emerald-600 dark:fill-emerald-400 text-[9.5px] font-mono font-bold tabular-nums"
                  >
                    TARGET BAR {targetW} W ({config.targetCuePct}%)
                  </text>
                </g>
              )}
            </svg>
          </div>
        </div>

        {/* Real-Time Multi-Channel Telemetry Graph with Target Maintenance Line */}
        <TelemetryChart
          samples={activeRunContext === 'training' ? recordedSamples : []}
          stages={chartStages}
          weightKg={subject.weightKg}
          targetTorqueNm={effectiveChartTargetTorqueNm}
          targetPowerW={tracker.targetPowerW}
          targetPowerLabel={`Maintain ${tracker.targetLabel}`}
          plannedDurationSec={
            isTrainingCompleted ? undefined : effectiveTotalDurationSec
          }
          height={320}
          title="HIIT Training Real-Time Telemetry"
        />

        {/* Bottom Training Summary & Export Tray */}
        <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono tabular-nums">
            <div>
              <span className="text-neutral-400 dark:text-neutral-500">Effort 1 Benchmark: </span>
              <strong className="text-neutral-900 dark:text-neutral-100">
                {tracker.benchmarkLocked
                  ? `${tracker.effort1MeanW} W mean / ${tracker.effort1PeakW} W peak`
                  : 'Pending'}
              </strong>
            </div>
            <div>
              <span className="text-neutral-400 dark:text-neutral-500">Sprint Work: </span>
              <strong className="text-neutral-900 dark:text-neutral-100">
                {totalSprintWorkKj.toFixed(2)} kJ
              </strong>
            </div>
            <div>
              <span className="text-neutral-400 dark:text-neutral-500">Elapsed: </span>
              <strong className="text-neutral-900 dark:text-neutral-100">
                {formatClock(activeRunContext === 'training' ? elapsedSec : 0)}
              </strong>
            </div>
          </div>

          {latestCompletedSession && isTrainingCompleted && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onInspectLatestSession(latestCompletedSession.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors whitespace-nowrap"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Full Bout Analysis
              </button>
              <button
                type="button"
                onClick={() => exportSessionToCSV(latestCompletedSession)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => exportSessionToJSON(latestCompletedSession)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
              >
                <FileJson className="w-3.5 h-3.5" />
                JSON
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

function TrainingMetricTile({
  label,
  value,
  unit,
  detail,
  accent,
  prominent = false,
  activeGlow = 'none',
}: {
  label: string;
  value: string;
  unit: string;
  detail: string;
  accent?: string;
  prominent?: boolean;
  activeGlow?: 'sprint' | 'spinup' | 'none';
}) {
  const glowClasses =
    activeGlow === 'sprint'
      ? 'border-[#9B1B2B]/70 dark:border-[#E64559]/70 shadow-[0_0_24px_-6px_rgba(155,27,43,0.45)]'
      : activeGlow === 'spinup'
        ? 'border-[#F5A623]/75 shadow-[0_0_24px_-6px_rgba(245,166,35,0.38)]'
        : 'border-neutral-200 dark:border-neutral-800';

  return (
    <div
      className={`bg-white dark:bg-[#141418] border rounded-lg px-4 py-3.5 transition-all flex flex-col justify-between ${glowClasses}`}
    >
      <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span
          className={`${
            prominent ? 'text-4xl xl:text-5xl leading-none' : 'text-3xl leading-none'
          } font-mono font-bold tabular-nums tracking-tight ${
            accent || 'text-neutral-900 dark:text-neutral-100'
          }`}
        >
          {value}
        </span>
        {unit && (
          <span className="text-xs font-mono font-medium text-neutral-400 dark:text-neutral-500">
            {unit}
          </span>
        )}
      </div>
      <div className="mt-1.5 text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400 truncate">
        {detail}
      </div>
    </div>
  );
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatClockPrecise(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const rem = clamped % 60;
  const whole = Math.floor(rem);
  const tenth = Math.floor((rem - whole) * 10);
  return `${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenth}`;
}
