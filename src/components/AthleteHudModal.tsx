import React, { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  MonitorUp,
  Play,
  SkipForward,
  Square,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ErgometerLiveReading,
  ProtocolStage,
  SubjectProfile,
} from '../types/ergometer';
import { getAthleteHudUrl } from '../utils/hudBroadcast';
import { HudCircularTimer } from './HudCircularTimer';

interface AthleteHudModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** True when rendered inside a dedicated second-monitor browser window (?hud=1) */
  standalone?: boolean;
  /** Live sync status with the main Researcher Console (standalone mode only) */
  consoleLinked?: boolean;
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
  onToggleAudio: () => void;
  wakeLockActive: boolean;
  /** Optional HIIT Training Effort 1 maintenance power target (W) */
  targetMaintainPowerW?: number | null;
  targetMaintainLabel?: string;
  effort1PeakW?: number;
  /** Optional custom lab header configured by the adopting lab */
  labName?: string;
  showGuelphCrest?: boolean;
  labLogoSrc?: string;
  /** Hides power, cadence, torque, and HR from athlete view during blinded research trials */
  blindedMode?: boolean;
  onToggleBlinded?: () => void;
  onStartTest: () => void;
  onSkipStage: () => void;
  onStopTest: () => void;
}

export const AthleteHudModal: React.FC<AthleteHudModalProps> = ({
  isOpen,
  onClose,
  standalone = false,
  consoleLinked = true,
  testState,
  activeStage,
  activeStageIndex,
  totalStages,
  stageRemainingSec,
  totalRemainingSec,
  liveReading,
  subject,
  resistanceFactorPct,
  livePeakW,
  liveMeanW,
  liveFatigueIndexPct,
  audioEnabled,
  onToggleAudio,
  wakeLockActive,
  targetMaintainPowerW,
  targetMaintainLabel,
  effort1PeakW,
  labName,
  showGuelphCrest = false,
  labLogoSrc,
  blindedMode = false,
  onToggleBlinded,
  onStartTest,
  onSkipStage,
  onStopTest,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser or iframe blocked fullscreen transition
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // In single-monitor modal mode, auto-request Fullscreen & bind Escape to exit.
  // In standalone 2nd-monitor mode, let the researcher drag the window to Monitor 2 first, then toggle Full Screen via button or F.
  useEffect(() => {
    if (!isOpen) return;

    if (!standalone) {
      const enterFs = async () => {
        try {
          if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
          }
        } catch {
          // Embedded iframe or browser policy blocked native fullscreen; fixed overlay still fills viewport cleanly
        }
      };
      enterFs();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!standalone && e.key === 'Escape') {
        onClose();
        return;
      }
      if (standalone) {
        if (e.code === 'KeyF') {
          e.preventDefault();
          toggleFullscreen();
        } else if (e.code === 'KeyM') {
          e.preventDefault();
          onToggleAudio();
        } else if (e.code === 'Space') {
          e.preventDefault();
          if (testState === 'running') {
            onSkipStage();
          } else {
            onStartTest();
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (!standalone && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [isOpen, standalone, onClose, toggleFullscreen, onToggleAudio, testState, onSkipStage, onStartTest]);

  if (!isOpen) return null;

  const isSpinup = testState === 'running' && activeStage?.type === 'spinup';
  const isSprint = testState === 'running' && activeStage?.type === 'sprint';
  const stageDuration = Math.max(1, activeStage?.durationSec || 30);
  const stageElapsedSec =
    testState === 'running'
      ? Math.max(0, Math.min(stageDuration, stageDuration - stageRemainingSec))
      : testState === 'completed'
        ? stageDuration
        : 0;
  const relWatts = liveReading.powerW / Math.max(1, subject.weightKg);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0B0E] text-neutral-100 flex flex-col justify-between select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Full-Screen Athlete Wingate HUD"
    >
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-neutral-800/90 bg-[#101014]">
        <div className="flex items-center gap-3.5 min-w-0">
          {labLogoSrc || showGuelphCrest ? (
            <div className="bg-white rounded px-2 py-1 border border-neutral-700 shrink-0">
              <img
                src={labLogoSrc || '/assets/aistudio/HPL_Logo_847fa1d2.jpg'}
                alt={labName?.trim() || 'Lab Crest'}
                referrerPolicy="no-referrer"
                className="h-7 w-auto max-w-[120px] object-contain block"
              />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-md bg-neutral-900 border border-neutral-700/80 flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 text-[#E64559]"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="2.5" />
                <path d="M12 3v6.5M19.8 16.5l-5.6-3.25M4.2 16.5l5.6-3.25" />
              </svg>
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight text-white truncate">
              {labName && labName.trim().length > 0 ? (
                <>
                  {labName.trim()} <span className="text-neutral-400 font-normal">· Athlete HUD</span>
                </>
              ) : (
                <>
                  Wingate<span className="text-[#E64559]">Lab</span>{' '}
                  <span className="text-neutral-400 font-normal">HUD</span>
                </>
              )}
            </div>
            <div className="text-xs font-mono text-neutral-400 truncate">
              {blindedMode ? (
                <>
                  {subject.name || subject.subjectId || 'Participant'} · Blinded Telemetry Mode
                </>
              ) : (
                <>
                  {subject.name || subject.subjectId || 'Participant'} · {subject.weightKg.toFixed(1)} kg ·{' '}
                  {resistanceFactorPct.toFixed(2)}% BW
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {standalone && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-mono border ${
                consoleLinked
                  ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                  : 'text-amber-300 bg-amber-500/10 border-amber-500/30'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  consoleLinked ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {consoleLinked ? 'Synced to Console' : 'Waiting for Console…'}
            </span>
          )}
          {wakeLockActive && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/25">
              <Sun className="w-3.5 h-3.5" />
              Screen Awake
            </span>
          )}
          {onToggleBlinded && (
            <button
              type="button"
              onClick={onToggleBlinded}
              title="Hide live watts, cadence, torque, and heart rate from the athlete screen for blinded trials"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                blindedMode
                  ? 'bg-sky-500/15 border-sky-400/50 text-sky-300'
                  : 'border-neutral-700 text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {blindedMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {blindedMode ? 'Blinded HUD' : 'Blind HUD'}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleAudio}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              audioEnabled
                ? 'bg-[#9B1B2B]/15 border-[#9B1B2B]/50 text-[#E64559]'
                : 'border-neutral-700 text-neutral-400 hover:text-neutral-200'
            }`}
          >
            {audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {audioEnabled ? 'Audio On' : 'Muted'}
          </button>
          {standalone ? (
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-neutral-100 transition-colors"
              title="Toggle full-screen display on this monitor (Shortcut: F)"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-4 h-4" />
                  Exit Full Screen
                </>
              ) : (
                <>
                  <Maximize2 className="w-4 h-4" />
                  Full Screen
                </>
              )}
            </button>
          ) : (
            <>
              <a
                href={getAthleteHudUrl()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold border border-[#F5A623]/45 bg-[#F5A623]/12 hover:bg-[#F5A623]/20 text-[#F5A623] transition-colors whitespace-nowrap"
                title="Open Athlete HUD in a separate window to drag onto a second monitor"
              >
                <MonitorUp className="w-4 h-4" />
                2nd Monitor
              </a>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-neutral-100 transition-colors"
              >
                <Minimize2 className="w-4 h-4" />
                Exit HUD
              </button>
            </>
          )}
        </div>
      </header>

      {/* Center Hero Phase & Dynamic Circular Chronometer */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-6 py-4 gap-5 max-w-7xl w-full mx-auto">
        {/* Phase Banner + Circular Countdown Ring */}
        <div
          className={`w-full rounded-xl border px-7 sm:px-9 py-6 flex flex-col lg:flex-row items-center justify-between gap-6 transition-colors ${
            isSprint
              ? 'bg-gradient-to-br from-[#9B1B2B]/22 via-[#181116] to-[#121216] border-[#E64559]/80'
              : isSpinup
                ? 'bg-gradient-to-br from-[#F5A623]/16 via-[#191611] to-[#121216] border-[#F5A623]/75'
                : testState === 'completed'
                  ? 'bg-gradient-to-br from-emerald-500/12 via-[#121816] to-[#121216] border-emerald-500/50'
                  : 'bg-[#141418] border-neutral-800'
          }`}
        >
          <div className="flex-1 min-w-0 text-center lg:text-left space-y-3">
            {/* Protocol Stage Sequence Bar */}
            <div className="space-y-1.5">
              <div className="text-xs font-mono tracking-widest uppercase text-neutral-400">
                {testState === 'running'
                  ? `STAGE ${activeStageIndex + 1} OF ${totalStages} · TEST END IN ${formatClock(totalRemainingSec)}`
                  : testState === 'completed'
                    ? 'TEST COMPLETE — COOL DOWN'
                    : `READY · ${totalStages} STAGES · ${formatClock(totalRemainingSec)} TOTAL`}
              </div>
              {totalStages > 1 && totalStages <= 24 && (
                <div
                  className="flex items-center justify-center lg:justify-start gap-1.5 max-w-md mx-auto lg:mx-0"
                  aria-hidden="true"
                >
                  {Array.from({ length: totalStages }).map((_, idx) => {
                    const completed =
                      testState === 'completed' ||
                      (testState === 'running' && idx < activeStageIndex);
                    const current = testState === 'running' && idx === activeStageIndex;
                    return (
                      <div
                        key={idx}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${
                          completed
                            ? 'bg-emerald-400/80'
                            : current
                              ? isSprint
                                ? 'bg-[#E64559]'
                                : isSpinup
                                  ? 'bg-[#F5A623]'
                                  : 'bg-sky-400'
                              : 'bg-neutral-800'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            <div
              className={`text-3xl sm:text-5xl font-bold tracking-tight leading-tight ${
                isSprint
                  ? 'text-[#FF6477]'
                  : isSpinup
                    ? 'text-[#F5A623]'
                    : testState === 'completed'
                      ? 'text-emerald-400'
                      : 'text-white'
              }`}
            >
              {testState === 'running'
                ? isSprint
                  ? 'ALL-OUT WINGATE SPRINT'
                  : isSpinup
                    ? 'SPIN-UP — ACCELERATE!'
                    : activeStage?.name || 'ACTIVE STAGE'
                : testState === 'completed'
                  ? 'SPRINT COMPLETE'
                  : 'STANDING BY'}
            </div>

            <div className="text-sm sm:text-base font-mono text-neutral-300">
              {isSpinup
                ? 'Build cadence to maximum before resistance drops!'
                : isSprint
                  ? 'Drive maximum cadence all the way to 0.0 s!'
                  : testState === 'running'
                    ? `Current phase: ${activeStage?.name || ''}`
                    : testState === 'completed'
                      ? 'Spin easy against light load to recover.'
                      : 'Press Start Test below or on the researcher console.'}
            </div>

            {testState === 'running' && (
              <div className="pt-1 flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-neutral-400">
                <span>
                  Elapsed:{' '}
                  <strong className="text-neutral-200">
                    {isSprint || isSpinup
                      ? `${stageElapsedSec.toFixed(1)} s`
                      : formatClock(stageElapsedSec)}
                  </strong>
                </span>
                <span>
                  Stage Length:{' '}
                  <strong className="text-neutral-200">
                    {isSprint || isSpinup ? `${stageDuration} s` : formatClock(stageDuration)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* Dynamic Circular Progress & Countdown Gauge */}
          <HudCircularTimer
            testState={testState}
            stageType={activeStage?.type}
            stageDurationSec={stageDuration}
            stageRemainingSec={stageRemainingSec}
            totalRemainingSec={totalRemainingSec}
            large={blindedMode}
          />
        </div>

        {/* HIIT Training Target Maintenance Bar (hidden in Blinded Research Mode) */}
        {!blindedMode && targetMaintainPowerW && targetMaintainPowerW > 0 && (() => {
          const maxScaleW = Math.max(
            targetMaintainPowerW * 1.45,
            (effort1PeakW || 0) * 1.12,
            liveReading.powerW * 1.08,
            400
          );
          const targetMarkerPct = Math.min(88, Math.max(20, (targetMaintainPowerW / maxScaleW) * 100));
          const liveFillPct = Math.min(100, Math.max(0, (liveReading.powerW / maxScaleW) * 100));
          const deltaW = Math.round(liveReading.powerW - targetMaintainPowerW);
          const ratio = liveReading.powerW / targetMaintainPowerW;
          const barColor = !isSprint
            ? 'bg-neutral-600'
            : ratio >= 1.0
              ? 'bg-emerald-500'
              : ratio >= 0.88
                ? 'bg-[#F5A623]'
                : 'bg-[#E64559]';
          const statusLabel = !isSprint
            ? `NEXT EFFORT TARGET: ${Math.round(targetMaintainPowerW)} W`
            : ratio >= 1.0
              ? `ON TARGET (+${deltaW} W)`
              : ratio >= 0.88
                ? `HOLD PACE (${deltaW} W)`
                : `DRIVE HARDER (${deltaW} W)`;
          const statusTextColor = !isSprint
            ? 'text-neutral-300'
            : ratio >= 1.0
              ? 'text-emerald-400'
              : ratio >= 0.88
                ? 'text-[#F5A623]'
                : 'text-[#E64559]';
          return (
            <div className="w-full rounded-xl bg-[#141418] border border-neutral-800 px-6 py-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <div className="text-neutral-300">
                  <span className="font-sans font-semibold text-white">Target Maintenance Bar</span>
                  <span className="text-neutral-500 mx-2">·</span>
                  <span className="text-emerald-400 font-semibold">
                    {Math.round(targetMaintainPowerW)} W
                  </span>
                  {targetMaintainLabel && (
                    <span className="text-neutral-400 ml-1.5">({targetMaintainLabel})</span>
                  )}
                </div>
                <div className={`font-bold tracking-wide ${statusTextColor}`}>
                  {statusLabel}
                </div>
              </div>

              <div className="relative w-full h-10 bg-[#0B0B0E] rounded-lg border border-neutral-800 overflow-hidden">
                {/* Live Power Fill */}
                <div
                  className={`h-full transition-all duration-100 ${barColor}`}
                  style={{ width: `${liveFillPct}%` }}
                />
                {/* Fixed Effort 1 Target Maintenance Marker Bar */}
                <div
                  className="absolute inset-y-0 w-1 bg-white shadow-[0_0_14px_rgba(255,255,255,0.95)]"
                  style={{ left: `calc(${targetMarkerPct}% - 2px)` }}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-black/75 border border-white/30 text-[11px] font-mono font-bold text-white tabular-nums pointer-events-none"
                  style={{
                    left:
                      targetMarkerPct > 68
                        ? `calc(${targetMarkerPct}% - 104px)`
                        : `calc(${targetMarkerPct}% + 8px)`,
                  }}
                >
                  BAR {Math.round(targetMaintainPowerW)} W
                </div>
              </div>
            </div>
          );
        })()}

        {/* Giant 3-Channel Telemetry Readouts (or Blinded Research Mode Effort Panel) */}
        {blindedMode ? (
          <div className="w-full rounded-xl bg-[#141418] border border-neutral-800 px-8 py-10 flex flex-col items-center justify-center text-center gap-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-sky-400">
              <EyeOff className="w-4 h-4" />
              Blinded Research Display Active
            </div>
            <div className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {isSprint
                ? 'Maximum All-Out Effort Until 0.0 s'
                : isSpinup
                  ? 'Accelerate Rapidly — Load Drops at Zero'
                  : testState === 'running'
                    ? 'Maintain Comfortable Steady Pedaling'
                    : testState === 'completed'
                      ? 'Test Complete — Spin Easy to Cool Down'
                      : 'Telemetry Hidden for Trial Integrity'}
            </div>
            <p className="text-xs font-mono text-neutral-400 max-w-xl">
              Live power, cadence, torque, and heart rate are concealed from the participant display while recording normally on the researcher console.
            </p>
          </div>
        ) : (
          <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-4 font-mono tabular-nums">
            <div className="rounded-xl bg-[#141418] border border-neutral-800 p-6 flex flex-col justify-between">
              <div className="text-xs font-sans uppercase tracking-wider text-neutral-400">
                Instantaneous Power
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-6xl sm:text-7xl font-bold text-[#E64559]">
                  {Math.round(liveReading.powerW)}
                </span>
                <span className="text-xl text-neutral-400">W</span>
              </div>
              <div className="mt-2 text-sm text-neutral-400">
                {relWatts.toFixed(2)} W/kg · Peak {Math.round(livePeakW)} W
              </div>
            </div>

            <div className="rounded-xl bg-[#141418] border border-neutral-800 p-6 flex flex-col justify-between">
              <div className="text-xs font-sans uppercase tracking-wider text-neutral-400">
                Cadence
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-6xl sm:text-7xl font-bold text-[#F5A623]">
                  {Math.round(liveReading.cadenceRpm)}
                </span>
                <span className="text-xl text-neutral-400">RPM</span>
              </div>
              <div className="mt-2 text-sm text-neutral-400">
                Torque {liveReading.torqueNm.toFixed(1)} N·m · Res {liveReading.resistancePct.toFixed(0)}%
              </div>
            </div>

            <div className="rounded-xl bg-[#141418] border border-neutral-800 p-6 flex flex-col justify-between">
              <div className="text-xs font-sans uppercase tracking-wider text-neutral-400">
                Heart Rate
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-6xl sm:text-7xl font-bold text-sky-400">
                  {liveReading.heartRateBpm > 0 ? liveReading.heartRateBpm : '—'}
                </span>
                <span className="text-xl text-neutral-400">BPM</span>
              </div>
              <div className="mt-2 text-sm text-neutral-400">
                Mean {Math.round(liveMeanW)} W · Fatigue{' '}
                {liveFatigueIndexPct > 0 ? `${liveFatigueIndexPct.toFixed(1)}%` : '—'}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Controls Strip */}
      <footer className="px-6 py-4 border-t border-neutral-800/90 bg-[#101014] flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs font-mono text-neutral-400">
          {standalone ? (
            <>
              Drag this window to the athlete&apos;s monitor and press{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200">F</kbd> for Full Screen · Live-synced with Researcher Console
            </>
          ) : (
            <>
              Press <kbd className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200">Esc</kbd> to return to Researcher Console (test continues uninterrupted)
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          {testState !== 'running' ? (
            <button
              type="button"
              onClick={onStartTest}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Test
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onSkipStage}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-md border border-neutral-700 hover:bg-neutral-800 text-neutral-200 transition-colors"
              >
                <SkipForward className="w-4 h-4" />
                Next Stage
              </button>
              <button
                type="button"
                onClick={onStopTest}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors"
              >
                <Square className="w-4 h-4 fill-current" />
                Stop &amp; Unload
              </button>
            </>
          )}
        </div>
      </footer>
    </div>
  );
};

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}
