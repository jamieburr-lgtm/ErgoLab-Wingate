import React, { useMemo, useState } from 'react';
import {
  Award,
  Building2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  FileJson,
  FileText,
  GitCompare,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { RecordedSession, SubjectProfile } from '../types/ergometer';
import {
  WINGATE_NORM_THRESHOLDS,
  computeSprintTorqueFidelity,
  evaluateWingateNorms,
  exportSessionToCSV,
  exportSessionToJSON,
  formatDeviceInfoSummary,
  type WingateNormTier,
} from '../utils/wingatePhysics';
import {
  ORIGIN_LAB_FULL,
  SOFTWARE_ATTRIBUTION_LINE,
  SOFTWARE_VERSION,
  formatQcStampLine,
  getActiveLabLogoSrc,
  getDisplayLabTitle,
  type LabBrandingConfig,
} from '../utils/labBranding';
import { TelemetryChart } from './TelemetryChart';

interface AnalysisViewProps {
  session: RecordedSession | null;
  allSessions: RecordedSession[];
  onSelectSession: (id: string) => void;
  onUpdateSessionSubject: (sessionId: string, patch: Partial<SubjectProfile>) => void;
  onGoToConsole: () => void;
  onLoadSampleSession?: () => void;
  labBranding: LabBrandingConfig;
  onOpenLabBranding: () => void;
}

export const AnalysisView: React.FC<AnalysisViewProps> = ({
  session,
  allSessions,
  onSelectSession,
  onUpdateSessionSubject,
  onGoToConsole,
  onLoadSampleSession,
  labBranding,
  onOpenLabBranding,
}) => {
  const [selectedSprintIdx, setSelectedSprintIdx] = useState(0);
  const [sprintOnlyChart, setSprintOnlyChart] = useState(true);
  const [compareSessionId, setCompareSessionId] = useState<string>('');
  const [showTorqueQc, setShowTorqueQc] = useState(false);
  const [reportMode, setReportMode] = useState<'researcher' | 'athlete'>('researcher');
  const [normRefSexFallback, setNormRefSexFallback] = useState<'M' | 'F'>('M');

  // Sort candidate comparison trials with same Subject ID / name first
  const comparisonCandidates = useMemo(() => {
    if (!session) return [];
    const others = allSessions.filter((s) => s.id !== session.id);
    const curId = (session.subject.subjectId || '').trim().toLowerCase();
    const curName = (session.subject.name || '').trim().toLowerCase();
    return [...others].sort((a, b) => {
      const aMatch =
        (curId && (a.subject.subjectId || '').trim().toLowerCase() === curId) ||
        (curName && (a.subject.name || '').trim().toLowerCase() === curName);
      const bMatch =
        (curId && (b.subject.subjectId || '').trim().toLowerCase() === curId) ||
        (curName && (b.subject.name || '').trim().toLowerCase() === curName);
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
      return b.createdAtIso.localeCompare(a.createdAtIso);
    });
  }, [allSessions, session]);

  const compareSession = useMemo(
    () => allSessions.find((s) => s.id === compareSessionId && s.id !== session?.id) || null,
    [allSessions, compareSessionId, session?.id]
  );

  const comparisonSamples = useMemo(() => {
    if (!compareSession) return undefined;
    if (sprintOnlyChart) {
      const sp = compareSession.samples.filter((s) => s.stageType === 'sprint');
      return sp.length > 0 ? sp : compareSession.samples;
    }
    return compareSession.samples;
  }, [compareSession, sprintOnlyChart]);

  if (!session) {
    return (
      <div className="max-w-5xl mx-auto px-6 py-16 text-center">
        <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg p-10 space-y-3">
          <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            No Recorded Session Selected
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
            Complete a 30-second Wingate or Custom Interval test in the Console (using a connected Wahoo KICKR Bike, Lode, Velotron, or Bench Simulator) to analyze peak power, fatigue index, and 5-second splits.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onGoToConsole}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors"
            >
              Return to Test Console
            </button>
            {onLoadSampleSession && (
              <button
                type="button"
                onClick={onLoadSampleSession}
                className="px-4 py-2 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
              >
                Load Sample 30s Wingate
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const sprintBlocks = session.analysis.sprintBlocks;
  const activeSprint =
    sprintBlocks[Math.min(selectedSprintIdx, sprintBlocks.length - 1)] || session.analysis.primary;
  const maxSplitPower = Math.max(1, ...activeSprint.splits5s.map((s) => s.meanPowerW));

  const minPowerInst = activeSprint.minPowerInstantW ?? activeSprint.minPower5sW;
  const fatigueIndexInst =
    activeSprint.fatigueIndexInstantPct ??
    (activeSprint.peakPowerInstantW > 0
      ? Number(
          Math.max(
            0,
            ((activeSprint.peakPowerInstantW - minPowerInst) / activeSprint.peakPowerInstantW) * 100
          ).toFixed(1)
        )
      : 0);
  const fatigueSlopeRel =
    activeSprint.fatigueSlopeRelWkgPerSec ??
    Number((activeSprint.fatigueSlopeWPerSec / Math.max(1, session.subject.weightKg)).toFixed(3));

  const compPrimary = compareSession?.analysis.primary || null;
  const peakNorm = evaluateWingateNorms(
    activeSprint.peakPowerRelativeWkg,
    'peak',
    session.subject.sex
  );
  const meanNorm = evaluateWingateNorms(
    activeSprint.meanPowerRelativeWkg,
    'mean',
    session.subject.sex
  );
  const torqueQc = computeSprintTorqueFidelity(
    session.samples,
    session.stages,
    session.targetCrankTorqueNm,
    selectedSprintIdx
  );

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
      {/* Lab Report Letterhead & Offline Export Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex flex-wrap items-start gap-4">
          {getActiveLabLogoSrc(labBranding) && (
            <div className="bg-white rounded-md px-2.5 py-1.5 border border-neutral-200 dark:border-neutral-700 shrink-0">
              <img
                src={getActiveLabLogoSrc(labBranding)!}
                alt={getDisplayLabTitle(labBranding) || ORIGIN_LAB_FULL}
                referrerPolicy="no-referrer"
                className="h-11 w-auto max-w-[160px] object-contain block"
              />
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 font-medium">
              <span>{getDisplayLabTitle(labBranding)}</span>
              <span aria-hidden="true" className="text-neutral-400">
                ·
              </span>
              <span className="text-neutral-500 dark:text-neutral-400 font-normal">
                {labBranding.labSubtitle.trim() || 'Anaerobic Performance Report'}
              </span>
            </div>
            <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100 mt-1">
              {session.subject.name || session.subject.subjectId || 'Unnamed Subject'} —{' '}
              {session.protocolName}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 font-mono mt-1">
              <span>{new Date(session.createdAtIso).toLocaleString()}</span>
              <span aria-hidden="true">·</span>
              <span>{session.deviceName}</span>
              <span aria-hidden="true">·</span>
              <span>
                {(() => {
                  const firstSprint = session.stages.find((s) => s.type === 'sprint');
                  if (firstSprint?.loadMode === 'fixed-torque') {
                    return `Fixed Torque (${session.targetCrankTorqueNm.toFixed(1)} N·m)`;
                  }
                  if (firstSprint?.loadMode === 'fixed-watts') {
                    return `Fixed ERG (${firstSprint.targetWatts} W)`;
                  }
                  return `${session.resistanceFactorPct.toFixed(2)}% BW (${session.targetCrankTorqueNm.toFixed(1)} N·m)`;
                })()}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400 mt-1 font-mono tabular-nums">
              <span>ID: {session.subject.subjectId || '—'}</span>
              {session.subject.sex && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Sex: {session.subject.sex}</span>
                </>
              )}
              {session.subject.ageYears && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Age: {session.subject.ageYears} yr</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Mass: {session.subject.weightKg.toFixed(1)} kg</span>
              <span aria-hidden="true">·</span>
              <span>
                Braking Force: {session.brakingForceN.toFixed(1)} N ({session.monarkKp.toFixed(2)} kp)
              </span>
              <span aria-hidden="true">·</span>
              <span>Crank: {session.subject.crankLengthMm} mm</span>
              {session.subject.seatHeightCm != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Seat: {session.subject.seatHeightCm} cm</span>
                </>
              )}
              {session.subject.virtualGear && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Gear: {session.subject.virtualGear}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {allSessions.length > 1 && (
            <select
              value={session.id}
              onChange={(e) => {
                setSelectedSprintIdx(0);
                onSelectSession(e.target.value);
              }}
              aria-label="Switch analyzed session"
              className="px-2.5 py-2 text-xs font-mono rounded-md bg-white dark:bg-[#141418] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
            >
              {allSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.subject.name || s.subject.subjectId || 'Unnamed'} · {s.resistanceFactorPct}% BW ·{' '}
                  {new Date(s.createdAtIso).toLocaleDateString()}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => exportSessionToCSV(session)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportSessionToJSON(session)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {reportMode === 'athlete' ? 'Print 1-Page Summary' : 'Print Report'}
          </button>
          <button
            type="button"
            onClick={onOpenLabBranding}
            title="Customize laboratory name, subtitle, and logo shown on printed reports"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
          >
            <Building2 className="w-3.5 h-3.5" />
            Lab Header
          </button>
        </div>
      </div>

      {/* Report Layout Toggle (Researcher Full Analysis vs. 1-Page Athlete Take-Home Summary) */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex p-1 rounded-md bg-neutral-200/80 dark:bg-neutral-800/90 border border-neutral-300/60 dark:border-neutral-700/80">
          <button
            type="button"
            onClick={() => setReportMode('researcher')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
              reportMode === 'researcher'
                ? 'bg-white dark:bg-[#0B0B0E] text-neutral-900 dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Researcher Report
          </button>
          <button
            type="button"
            onClick={() => setReportMode('athlete')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
              reportMode === 'athlete'
                ? 'bg-white dark:bg-[#0B0B0E] text-[#9B1B2B] dark:text-[#E64559] shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Athlete Summary (1-Page PDF)
          </button>
        </div>

        {/* Multi-Sprint Selector (if Custom Interval had multiple sprint blocks) */}
        {sprintBlocks.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">Sprint Block:</span>
            {sprintBlocks.map((blk, idx) => (
              <button
                key={blk.sprintIndex}
                type="button"
                onClick={() => setSelectedSprintIdx(idx)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  selectedSprintIdx === idx
                    ? 'bg-[#9B1B2B]/15 border-[#9B1B2B] text-[#9B1B2B] dark:text-[#E64559]'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                Sprint {blk.sprintIndex} ({blk.stageName})
              </button>
            ))}
          </div>
        )}
      </div>

      {reportMode === 'athlete' ? (
        <div className="space-y-5">
          {/* 4 Bold Athlete Headline Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 print-avoid-break">
            <MetricCard
              label="Peak Power (5s Best)"
              value={activeSprint.peakPower5sW.toFixed(0)}
              unit="W"
              sub={`${activeSprint.peakPowerRelativeWkg.toFixed(2)} W/kg · Peak ${activeSprint.peakPowerInstantW} W`}
              accent="text-[#9B1B2B] dark:text-[#E64559]"
              norm={peakNorm}
              normSex={session.subject.sex}
            />
            <MetricCard
              label="Average Power"
              value={activeSprint.meanPowerW.toFixed(0)}
              unit="W"
              sub={`${activeSprint.meanPowerRelativeWkg.toFixed(2)} W/kg over ${activeSprint.durationSec.toFixed(0)}s`}
              norm={meanNorm}
              normSex={session.subject.sex}
            />
            <MetricCard
              label="Fatigue Index"
              value={activeSprint.fatigueIndexPct.toFixed(1)}
              unit="%"
              sub={`Power drop from peak to end`}
              accent="text-amber-700 dark:text-[#F5A623]"
            />
            <MetricCard
              label="Total Work & Speed"
              value={activeSprint.totalWorkKj.toFixed(1)}
              unit="kJ"
              sub={`Peak ${activeSprint.peakCadenceRpm} RPM · Avg ${activeSprint.meanCadenceRpm.toFixed(0)} RPM`}
            />
          </div>

          {/* Clean Single-Page Sprint Power Curve */}
          <div className="print-avoid-break">
            <TelemetryChart
              samples={session.samples}
              stages={session.stages}
              weightKg={session.subject.weightKg}
              targetTorqueNm={session.targetCrankTorqueNm}
              height={280}
              title="Sprint Power & Cadence Curve"
              sprintOnly
              hasSprintData={session.samples.some((s) => s.stageType === 'sprint')}
            />
          </div>

          {/* Visual Normative W/kg Benchmark Bands (shown for standard 30s Wingate efforts) */}
          {activeSprint.durationSec >= 25 && activeSprint.durationSec <= 36 && (() => {
            const hasExplicitSex = session.subject.sex === 'M' || session.subject.sex === 'F';
            const refSex: 'M' | 'F' = hasExplicitSex
              ? (session.subject.sex as 'M' | 'F')
              : normRefSexFallback;
            const refPeakNorm = evaluateWingateNorms(activeSprint.peakPowerRelativeWkg, 'peak', refSex);
            const refMeanNorm = evaluateWingateNorms(activeSprint.meanPowerRelativeWkg, 'mean', refSex);
            return (
              <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-3.5 print-avoid-break">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      Normative Anaerobic Power Reference ({refSex === 'M' ? 'Male' : 'Female'} 30s Wingate · W/kg)
                    </h2>
                    <p className="text-[10.5px] text-neutral-500 dark:text-neutral-400">
                      Collegiate &amp; young-adult reference tiers (Maud &amp; Shultz, 1989; Zupan et al., 2009)
                    </p>
                  </div>
                  {!hasExplicitSex && (
                    <div className="inline-flex rounded border border-neutral-300 dark:border-neutral-700 overflow-hidden text-[10.5px] font-mono no-print">
                      <button
                        type="button"
                        onClick={() => setNormRefSexFallback('M')}
                        className={`px-2 py-0.5 font-semibold ${
                          refSex === 'M'
                            ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        Male Ref
                      </button>
                      <button
                        type="button"
                        onClick={() => setNormRefSexFallback('F')}
                        className={`px-2 py-0.5 font-semibold ${
                          refSex === 'F'
                            ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        Female Ref
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <NormativeBenchmarkBar
                    label="Peak Power (5s)"
                    valueWkg={activeSprint.peakPowerRelativeWkg}
                    thresholds={WINGATE_NORM_THRESHOLDS[refSex].peak}
                    norm={refPeakNorm}
                  />
                  <NormativeBenchmarkBar
                    label="Mean Power (30s)"
                    valueWkg={activeSprint.meanPowerRelativeWkg}
                    thresholds={WINGATE_NORM_THRESHOLDS[refSex].mean}
                    norm={refMeanNorm}
                  />
                </div>
              </div>
            );
          })()}

          {/* Plain-Language Anaerobic Profile Highlights for the Athlete */}
          <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-3 print-avoid-break">
            <h2 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
              Understanding Your Wingate Performance Profile
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
              <div className="space-y-1">
                <div className="font-semibold text-[#9B1B2B] dark:text-[#E64559]">
                  1. Explosive Power ({activeSprint.peakPowerRelativeWkg.toFixed(2)} W/kg)
                </div>
                <p>
                  Your highest 5-second output ({activeSprint.peakPower5sW.toFixed(0)} W, reached at{' '}
                  {activeSprint.timeToPeakSec.toFixed(1)} s) reflects immediate phosphocreatine
                  (ATP-PCr) sprint power and rapid neuromuscular recruitment.
                  {peakNorm ? ` Relative to norms, this ranks ${peakNorm.label} (${peakNorm.percentileRange}).` : ''}
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                  2. Anaerobic Capacity ({activeSprint.meanPowerRelativeWkg.toFixed(2)} W/kg)
                </div>
                <p>
                  Sustaining {activeSprint.meanPowerW.toFixed(0)} W ({activeSprint.totalWorkKj.toFixed(1)} kJ
                  of total work) across the effort measures your anaerobic glycolytic engine—key for
                  repeated high-intensity sprints and accelerations.
                  {meanNorm ? ` This sits in the ${meanNorm.label} tier (${meanNorm.percentileRange}).` : ''}
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-amber-700 dark:text-[#F5A623]">
                  3. Fatigue Resistance ({activeSprint.fatigueIndexPct.toFixed(1)}% drop)
                </div>
                <p>
                  Power declined by {activeSprint.fatigueIndexPct.toFixed(1)}% from your best 5-second
                  window to your final 5-second window ({activeSprint.minPower5sW.toFixed(0)} W).{' '}
                  {activeSprint.fatigueIndexPct < 38
                    ? 'A lower drop indicates strong sprint-endurance and pacing resilience.'
                    : activeSprint.fatigueIndexPct <= 52
                      ? 'This reflects a balanced all-out anaerobic sprint profile.'
                      : 'A steep drop typically accompanies a very explosive fast-twitch start.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>

      {/* Wingate Anaerobic KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 print-avoid-break">
        <MetricCard
          label="Peak Power (5s Avg)"
          value={activeSprint.peakPower5sW.toFixed(0)}
          unit="W"
          sub={`${activeSprint.peakPowerRelativeWkg.toFixed(2)} W/kg · Inst ${activeSprint.peakPowerInstantW} W`}
          accent="text-[#9B1B2B] dark:text-[#E64559]"
          norm={peakNorm}
          normSex={session.subject.sex}
          showNormPrompt={!peakNorm}
        />
        <MetricCard
          label="Mean Power"
          value={activeSprint.meanPowerW.toFixed(0)}
          unit="W"
          sub={`${activeSprint.meanPowerRelativeWkg.toFixed(2)} W/kg · Min ${activeSprint.minPower5sW.toFixed(0)} W`}
          norm={meanNorm}
          normSex={session.subject.sex}
        />
        <MetricCard
          label="Fatigue Index (5s)"
          value={activeSprint.fatigueIndexPct.toFixed(1)}
          unit="%"
          sub={`Inst FI ${fatigueIndexInst.toFixed(1)}% · ${activeSprint.fatigueSlopeWPerSec.toFixed(1)} W/s`}
          accent="text-amber-700 dark:text-[#F5A623]"
        />
        <MetricCard
          label="Total Sprint Work"
          value={activeSprint.totalWorkKj.toFixed(2)}
          unit="kJ"
          sub={`${activeSprint.workPerKgJ.toFixed(0)} J/kg · Peak @ ${activeSprint.timeToPeakSec.toFixed(1)}s`}
        />
        <MetricCard
          label="Peak Cadence"
          value={String(activeSprint.peakCadenceRpm)}
          unit="RPM"
          sub={`Mean ${activeSprint.meanCadenceRpm.toFixed(1)} RPM`}
        />
        <MetricCard
          label="Peak Heart Rate"
          value={activeSprint.peakHrBpm > 0 ? String(activeSprint.peakHrBpm) : '—'}
          unit={activeSprint.peakHrBpm > 0 ? 'BPM' : ''}
          sub={activeSprint.meanHrBpm > 0 ? `Mean ${activeSprint.meanHrBpm} BPM` : 'No HR recorded'}
          accent="text-sky-600 dark:text-sky-400"
        />
      </div>

      {/* Explicit Fatigue Index Calculation Breakdown */}
      <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 print-avoid-break">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <h2 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Fatigue Index Calculation Breakdown
          </h2>
          <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
            FI (%) = [(Peak Power − Min Post-Peak Power) / Peak Power] × 100
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 text-xs font-mono tabular-nums">
          <div className="space-y-1">
            <div className="text-[11px] font-sans font-medium text-neutral-500 dark:text-neutral-400">
              Bar-Or 5-Second Rolling Standard
            </div>
            <div className="text-lg font-bold text-amber-700 dark:text-[#F5A623]">
              {activeSprint.fatigueIndexPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              ({activeSprint.peakPower5sW.toFixed(1)} W − {activeSprint.minPower5sW.toFixed(1)} W) /{' '}
              {activeSprint.peakPower5sW.toFixed(1)} W × 100
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] font-sans font-medium text-neutral-500 dark:text-neutral-400">
              Instantaneous Peak-to-Min Drop
            </div>
            <div className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              {fatigueIndexInst.toFixed(1)}%
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              ({activeSprint.peakPowerInstantW} W − {Math.round(minPowerInst)} W) /{' '}
              {activeSprint.peakPowerInstantW} W × 100
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] font-sans font-medium text-neutral-500 dark:text-neutral-400">
              Anaerobic Fatigue Slope
            </div>
            <div className="text-lg font-bold text-[#9B1B2B] dark:text-[#E64559]">
              −{activeSprint.fatigueSlopeWPerSec.toFixed(2)} W/s
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Relative decline: −{fatigueSlopeRel.toFixed(3)} W·kg⁻¹·s⁻¹
            </div>
          </div>
        </div>
      </div>

      {/* Trial Overlay Comparison Control & Side-by-Side Delta Summary */}
      {comparisonCandidates.length > 0 && (
        <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 no-print">
            <div className="flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-violet-500 shrink-0" />
              <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                Trial Overlay Comparison (Sprint-Aligned Dashed Curve)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={compareSessionId}
                onChange={(e) => setCompareSessionId(e.target.value)}
                aria-label="Select comparison trial to overlay"
                className="px-2.5 py-1.5 text-xs font-mono rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
              >
                <option value="">No Overlay</option>
                {comparisonCandidates.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subject.name || s.subject.subjectId || 'Unnamed'}
                    {s.subject.name && s.subject.subjectId ? ` (${s.subject.subjectId})` : ''} · {s.resistanceFactorPct}% BW · Peak{' '}
                    {s.analysis.primary.peakPower5sW.toFixed(0)} W ·{' '}
                    {new Date(s.createdAtIso).toLocaleDateString()}
                  </option>
                ))}
              </select>
              {compareSession && (
                <button
                  type="button"
                  onClick={() => setCompareSessionId('')}
                  className="px-2 py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {compareSession && compPrimary && (
            <div className="px-4 py-3 bg-violet-500/5 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
              <DeltaStat
                label="Δ Peak Power (5s)"
                current={activeSprint.peakPower5sW}
                baseline={compPrimary.peakPower5sW}
                unit="W"
                decimals={0}
              />
              <DeltaStat
                label="Δ Relative Peak"
                current={activeSprint.peakPowerRelativeWkg}
                baseline={compPrimary.peakPowerRelativeWkg}
                unit="W/kg"
                decimals={2}
              />
              <DeltaStat
                label="Δ Mean Power"
                current={activeSprint.meanPowerW}
                baseline={compPrimary.meanPowerW}
                unit="W"
                decimals={0}
              />
              <DeltaStat
                label="Δ Fatigue Index"
                current={activeSprint.fatigueIndexPct}
                baseline={compPrimary.fatigueIndexPct}
                unit="%"
                decimals={1}
                lowerIsBetter
              />
              <DeltaStat
                label="Δ Total Work"
                current={activeSprint.totalWorkKj}
                baseline={compPrimary.totalWorkKj}
                unit="kJ"
                decimals={2}
              />
            </div>
          )}
        </div>
      )}

      {/* Multi-Channel Analysis Chart */}
      <div className="print-avoid-break">
        <TelemetryChart
          samples={session.samples}
          stages={session.stages}
          weightKg={session.subject.weightKg}
          targetTorqueNm={session.targetCrankTorqueNm}
          comparisonSamples={comparisonSamples}
          comparisonLabel={
            compareSession
              ? `${compareSession.subject.name || compareSession.subject.subjectId || 'Comparison'} (${compareSession.resistanceFactorPct}% BW · ${new Date(compareSession.createdAtIso).toLocaleDateString()})`
              : undefined
          }
          height={380}
          title={
            sprintOnlyChart
              ? 'Wingate Sprint Power, Cadence & Heart Rate Profile'
              : 'Complete Test Telemetry'
          }
          sprintOnly={sprintOnlyChart}
          onToggleSprintOnly={() => setSprintOnlyChart((v) => !v)}
          hasSprintData={session.samples.some((s) => s.stageType === 'sprint')}
        />
      </div>

      {/* Researcher Post-Test Biomarkers & Lab Notes (auto-saved into archived session & CSV export) */}
      <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-3 print-avoid-break">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#9B1B2B] dark:text-[#E64559]" />
            <h2 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
              Researcher Notes &amp; Post-Test Biomarkers
            </h2>
          </div>
          <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
            Auto-saved to archive &amp; included in CSV/Print reports
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
              Sex (Norms)
            </label>
            <select
              value={session.subject.sex || ''}
              onChange={(e) =>
                onUpdateSessionSubject(session.id, {
                  sex: e.target.value as SubjectProfile['sex'],
                })
              }
              className="w-full px-2.5 py-1.5 font-mono rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
            >
              <option value="">—</option>
              <option value="M">M</option>
              <option value="F">F</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
              Borg RPE (6–20 / 1–10)
            </label>
            <input
              type="number"
              step="0.5"
              min="1"
              max="20"
              placeholder="e.g. 19"
              value={session.subject.rpeBorg ?? ''}
              onChange={(e) =>
                onUpdateSessionSubject(session.id, {
                  rpeBorg: e.target.value === '' ? null : parseFloat(e.target.value),
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
              Post-Test Lactate (mmol/L)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="35"
              placeholder="e.g. 13.2"
              value={session.subject.lactatePostMmol ?? ''}
              onChange={(e) =>
                onUpdateSessionSubject(session.id, {
                  lactatePostMmol: e.target.value === '' ? null : parseFloat(e.target.value),
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
              Virtual Gear / Ratio
            </label>
            <input
              type="text"
              placeholder="e.g. 52x15"
              value={session.subject.virtualGear || ''}
              onChange={(e) =>
                onUpdateSessionSubject(session.id, { virtualGear: e.target.value })
              }
              className="w-full px-2.5 py-1.5 font-mono rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
              Crank Length (mm)
            </label>
            <input
              type="number"
              step="2.5"
              min="150"
              max="190"
              value={session.subject.crankLengthMm}
              onChange={(e) =>
                onUpdateSessionSubject(session.id, {
                  crankLengthMm: parseFloat(e.target.value) || 172.5,
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
              Researcher Initials
            </label>
            <input
              type="text"
              placeholder="e.g. JB"
              value={session.subject.researcherInitials || ''}
              onChange={(e) =>
                onUpdateSessionSubject(session.id, { researcherInitials: e.target.value })
              }
              className="w-full px-2.5 py-1.5 font-mono rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
            Session Observations &amp; Lab Notes
          </label>
          <textarea
            rows={2}
            placeholder="Record saddle height, standing vs. seated effort, caffeine/intervention arm, verbal encouragement notes…"
            value={session.subject.notes || ''}
            onChange={(e) => onUpdateSessionSubject(session.id, { notes: e.target.value })}
            className="w-full px-2.5 py-2 text-xs rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] resize-y"
          />
        </div>
      </div>

      {/* 5-Second Split Breakdown Table */}
      <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden print-avoid-break">
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            5-Second Interval Split Analysis — {activeSprint.stageName}
          </h2>
          <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">
            Duration: {activeSprint.durationSec}s
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-[#101014]">
                <th className="py-2.5 px-4">Window</th>
                <th className="py-2.5 px-4 text-right">Mean Power (W)</th>
                <th className="py-2.5 px-4 text-right">Relative (W/kg)</th>
                <th className="py-2.5 px-4 text-right">Peak (W)</th>
                <th className="py-2.5 px-4 text-right">Cadence (RPM)</th>
                <th className="py-2.5 px-4 text-right">Heart Rate (BPM)</th>
                <th className="py-2.5 px-4 text-right">Work (kJ)</th>
                <th className="py-2.5 px-4 w-44">Power Retention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs font-mono tabular-nums">
              {activeSprint.splits5s.map((sp) => {
                const retentionPct = Math.round((sp.meanPowerW / maxSplitPower) * 100);
                return (
                  <tr key={sp.label} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30">
                    <td className="py-2.5 px-4 font-semibold text-neutral-900 dark:text-neutral-100">
                      {sp.label}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#9B1B2B] dark:text-[#E64559] font-semibold">
                      {sp.meanPowerW.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-neutral-700 dark:text-neutral-300">
                      {sp.relativePowerWkg.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-neutral-700 dark:text-neutral-300">
                      {sp.peakPowerW}
                    </td>
                    <td className="py-2.5 px-4 text-right text-amber-700 dark:text-[#F5A623]">
                      {sp.meanCadenceRpm.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-sky-600 dark:text-sky-400">
                      {sp.meanHrBpm > 0 ? sp.meanHrBpm : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-neutral-700 dark:text-neutral-300">
                      {sp.workKj.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-neutral-200 dark:bg-neutral-800 rounded-xs overflow-hidden">
                          <div
                            className="h-full bg-[#9B1B2B] dark:bg-[#C82337]"
                            style={{ width: `${retentionPct}%` }}
                          />
                        </div>
                        <span className="w-9 text-right text-[11px] text-neutral-500">
                          {retentionPct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-Sprint Comparative Table (for custom interval protocols) */}
      {sprintBlocks.length > 1 && (
        <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden print-avoid-break">
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              Repeated Sprint Comparison
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[11px] text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-[#101014]">
                  <th className="py-2.5 px-4">Sprint</th>
                  <th className="py-2.5 px-4 text-right">Peak 5s (W)</th>
                  <th className="py-2.5 px-4 text-right">Peak (W/kg)</th>
                  <th className="py-2.5 px-4 text-right">Mean (W)</th>
                  <th className="py-2.5 px-4 text-right">Fatigue (%)</th>
                  <th className="py-2.5 px-4 text-right">Work (kJ)</th>
                  <th className="py-2.5 px-4 text-right">Peak RPM</th>
                  <th className="py-2.5 px-4 text-right">Peak HR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {sprintBlocks.map((b) => (
                  <tr key={b.sprintIndex} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30">
                    <td className="py-2.5 px-4 font-semibold text-neutral-900 dark:text-neutral-100">
                      #{b.sprintIndex} {b.stageName}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#9B1B2B] dark:text-[#E64559] font-semibold">
                      {b.peakPower5sW.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 text-right">{b.peakPowerRelativeWkg.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right">{b.meanPowerW.toFixed(1)}</td>
                    <td className="py-2.5 px-4 text-right text-amber-700 dark:text-[#F5A623]">
                      {b.fatigueIndexPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4 text-right">{b.totalWorkKj.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right">{b.peakCadenceRpm}</td>
                    <td className="py-2.5 px-4 text-right text-sky-600 dark:text-sky-400">
                      {b.peakHrBpm > 0 ? b.peakHrBpm : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Collapsible Detailed Load, Torque & Telemetry Integrity QC (Researcher Report only) */}
      {(torqueQc || session.telemetryQc || session.deviceInfo) && (
        <div
          className={`bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden print-avoid-break ${
            showTorqueQc ? '' : 'no-print'
          }`}
        >
          <button
            type="button"
            onClick={() => setShowTorqueQc((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
            aria-expanded={showTorqueQc}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
              <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                Torque Fidelity &amp; Telemetry Integrity QC
              </span>
              {torqueQc && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${
                    torqueQc.status === 'pass'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : torqueQc.status === 'caution'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : 'border-[#9B1B2B]/40 bg-[#9B1B2B]/10 text-[#9B1B2B] dark:text-[#E64559]'
                  }`}
                >
                  {torqueQc.status === 'pass'
                    ? 'Torque OK'
                    : torqueQc.status === 'caution'
                      ? 'Torque Caution'
                      : 'Review Torque'}
                </span>
              )}
              {session.telemetryQc?.dropoutFlag && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                  BLE Gap {session.telemetryQc.maxPacketGapMs}ms
                </span>
              )}
              {session.telemetryQc?.tabHiddenDuringSprint && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                  Tab Hidden
                </span>
              )}
              {formatDeviceInfoSummary(session.deviceInfo) && (
                <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 hidden md:inline">
                  · {formatDeviceInfoSummary(session.deviceInfo)}
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 shrink-0 no-print">
              {showTorqueQc ? 'Hide' : 'Inspect'}
              {showTorqueQc ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </button>

          {showTorqueQc && (
            <div className="px-4 pb-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-4">
              {torqueQc && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                      Prescribed Target Torque
                    </div>
                    <div className="text-base font-bold text-neutral-900 dark:text-neutral-100 mt-0.5">
                      {torqueQc.targetTorqueNm.toFixed(2)} N·m
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      {session.resistanceFactorPct.toFixed(2)}% BW ({session.monarkKp.toFixed(2)} kp)
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                      Measured Mean Torque
                    </div>
                    <div className="text-base font-bold text-violet-600 dark:text-violet-400 mt-0.5">
                      {torqueQc.meanActualTorqueNm.toFixed(2)} N·m
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      ±{torqueQc.stdDevTorqueNm.toFixed(2)} N·m SD
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                      Mean Tracking Bias
                    </div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        Math.abs(torqueQc.errorPct) <= 5
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : Math.abs(torqueQc.errorPct) <= 8
                            ? 'text-amber-600 dark:text-[#F5A623]'
                            : 'text-[#9B1B2B] dark:text-[#E64559]'
                      }`}
                    >
                      {torqueQc.errorPct > 0 ? '+' : ''}
                      {torqueQc.errorPct.toFixed(1)}%
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      {Math.abs(torqueQc.errorPct) <= 5
                        ? 'Within ±5% QC spec'
                        : Math.abs(torqueQc.errorPct) <= 8
                          ? 'Moderate load drift'
                          : 'Check ergometer load'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                      Torque RMSE
                    </div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        torqueQc.rmsePct <= 7
                          ? 'text-neutral-900 dark:text-neutral-100'
                          : 'text-amber-600 dark:text-[#F5A623]'
                      }`}
                    >
                      {torqueQc.rmseNm.toFixed(2)} N·m
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      {torqueQc.rmsePct.toFixed(1)}% of target
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                      Phase Lag (Early vs. Late)
                    </div>
                    <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100 mt-1 space-y-0.5">
                      <div>
                        <span className="font-normal text-neutral-500">{torqueQc.earlyWindowLabel}: </span>
                        <span
                          className={
                            torqueQc.earlyErrorPct !== null && Math.abs(torqueQc.earlyErrorPct) > 8
                              ? 'text-amber-600 dark:text-[#F5A623]'
                              : ''
                          }
                        >
                          {torqueQc.earlyErrorPct !== null
                            ? `${torqueQc.earlyErrorPct > 0 ? '+' : ''}${torqueQc.earlyErrorPct.toFixed(1)}%`
                            : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="font-normal text-neutral-500">{torqueQc.lateWindowLabel}: </span>
                        <span
                          className={
                            torqueQc.lateErrorPct !== null && Math.abs(torqueQc.lateErrorPct) > 8
                              ? 'text-amber-600 dark:text-[#F5A623]'
                              : ''
                          }
                        >
                          {torqueQc.lateErrorPct !== null
                            ? `${torqueQc.lateErrorPct > 0 ? '+' : ''}${torqueQc.lateErrorPct.toFixed(1)}%`
                            : '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                      Samples Within ±5%
                    </div>
                    <div className="text-base font-bold text-neutral-900 dark:text-neutral-100 mt-0.5">
                      {torqueQc.withinFivePctRatio.toFixed(0)}%
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      n = {torqueQc.sampleCount} ·{' '}
                      {torqueQc.excludedRampSec > 0
                        ? `excl. ${torqueQc.excludedRampSec.toFixed(0)}s ramp`
                        : 'full sprint'}
                    </div>
                  </div>
                </div>
              )}

              {(session.telemetryQc || session.deviceInfo) && (
                <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                      Hardware &amp; Firmware Audit
                    </div>
                    <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 mt-1 truncate">
                      {formatDeviceInfoSummary(session.deviceInfo) || session.deviceName}
                    </div>
                    <div className="text-[10px] text-neutral-500 mt-0.5 truncate">
                      {session.wahooControlMode === 'dynamic-torque-erg'
                        ? 'Constant-Torque (τ×ω)'
                        : session.wahooControlMode || session.deviceType}
                    </div>
                  </div>

                  {session.telemetryQc && (
                    <>
                      <div>
                        <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                          Fresh BLE Packet Rate
                        </div>
                        <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mt-0.5">
                          {session.telemetryQc.effectivePacketRateHz.toFixed(2)} Hz
                        </div>
                        <div className="text-[10px] text-neutral-500">
                          {session.telemetryQc.freshPacketRatioPct.toFixed(0)}% unique ({session.telemetryQc.freshPacketCount}/{session.telemetryQc.totalSprintSamples})
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                          Max BLE Packet Gap
                        </div>
                        <div
                          className={`text-sm font-bold mt-0.5 ${
                            session.telemetryQc.dropoutFlag
                              ? 'text-amber-600 dark:text-[#F5A623]'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {session.telemetryQc.maxPacketGapMs} ms
                        </div>
                        <div className="text-[10px] text-neutral-500">
                          {session.telemetryQc.dropoutFlag
                            ? 'Packet dropout (>=1.2s)'
                            : 'Continuous BLE stream'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                          Window Focus &amp; Clock
                        </div>
                        <div
                          className={`text-sm font-bold mt-0.5 ${
                            session.telemetryQc.tabHiddenDuringSprint
                              ? 'text-amber-600 dark:text-[#F5A623]'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {session.telemetryQc.tabHiddenDuringSprint
                            ? `Hidden ×${session.telemetryQc.tabHiddenCount}`
                            : 'Uninterrupted'}
                        </div>
                        <div className="text-[10px] text-neutral-500">
                          Max clock jitter {session.telemetryQc.maxTimerJitterMs} ms
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Quality-control audit comparing delivered crank torque (τ = P / ω) against prescribed Monark-equivalent load (including early acceleration vs. late fatigue phase bias), plus BLE packet freshness and clock integrity. All metrics are archived in CSV &amp; JSON exports.
              </p>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Discreet Report Attribution & QC Stamp Footer (visible subtly on screen and in PDF printouts) */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 text-[10.5px] font-mono text-neutral-500 dark:text-neutral-400 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{SOFTWARE_ATTRIBUTION_LINE}</span>
          <span>
            v{session.softwareVersion || SOFTWARE_VERSION}
            {formatDeviceInfoSummary(session.deviceInfo)
              ? ` · ${formatDeviceInfoSummary(session.deviceInfo)}`
              : ''}{' '}
            · Session {session.id} · {new Date().toLocaleDateString()}
          </span>
        </div>
        {formatQcStampLine(session.qcStamp) && (
          <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
            Lab Calibration QC: {formatQcStampLine(session.qcStamp)}
          </div>
        )}
      </div>
    </div>
  );
};

function DeltaStat({
  label,
  current,
  baseline,
  unit,
  decimals,
  lowerIsBetter = false,
}: {
  label: string;
  current: number;
  baseline: number;
  unit: string;
  decimals: number;
  lowerIsBetter?: boolean;
}) {
  const diff = current - baseline;
  const pct = baseline > 0 ? (diff / baseline) * 100 : 0;
  const improved = lowerIsBetter ? diff < 0 : diff > 0;
  const sign = diff > 0 ? '+' : '';
  return (
    <div>
      <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">{label}</div>
      <div
        className={`text-sm font-bold mt-0.5 ${
          Math.abs(diff) < 0.05
            ? 'text-neutral-600 dark:text-neutral-300'
            : improved
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-[#9B1B2B] dark:text-[#E64559]'
        }`}
      >
        {sign}
        {diff.toFixed(decimals)} {unit}
      </div>
      <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
        {sign}
        {pct.toFixed(1)}% vs {baseline.toFixed(decimals)}
      </div>
    </div>
  );
}

const NORM_TIER_TEXT: Record<WingateNormTier['tier'], string> = {
  elite: 'text-emerald-700 dark:text-emerald-400',
  high: 'text-emerald-600 dark:text-emerald-400',
  'above-avg': 'text-amber-700 dark:text-[#F5A623]',
  average: 'text-neutral-600 dark:text-neutral-300',
  'below-avg': 'text-neutral-500 dark:text-neutral-400',
};

function MetricCard({
  label,
  value,
  unit,
  sub,
  accent,
  norm,
  normSex,
  showNormPrompt = false,
}: {
  label: string;
  value: string;
  unit: string;
  sub: string;
  accent?: string;
  norm?: WingateNormTier | null;
  normSex?: SubjectProfile['sex'];
  showNormPrompt?: boolean;
}) {
  return (
    <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg p-3.5">
      <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span
          className={`text-2xl font-mono font-bold tabular-nums ${
            accent || 'text-neutral-900 dark:text-neutral-100'
          }`}
        >
          {value}
        </span>
        {unit && (
          <span className="text-xs font-mono text-neutral-400 dark:text-neutral-500">{unit}</span>
        )}
      </div>
      <div className="mt-1 text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 truncate">
        {sub}
      </div>
      {norm ? (
        <div
          className={`mt-1.5 pt-1.5 border-t border-neutral-100 dark:border-neutral-800/80 text-[10.5px] font-mono font-medium truncate ${NORM_TIER_TEXT[norm.tier]}`}
          title="Collegiate / young-adult Wingate anaerobic norms (Maud & Shultz; Zupan et al.)"
        >
          {norm.label} · {norm.percentileRange} ({normSex})
        </div>
      ) : showNormPrompt ? (
        <div className="mt-1.5 pt-1.5 border-t border-neutral-100 dark:border-neutral-800/80 text-[10px] text-neutral-400 dark:text-neutral-500 no-print truncate">
          Set Sex below for norms
        </div>
      ) : null}
    </div>
  );
}

function NormativeBenchmarkBar({
  label,
  valueWkg,
  thresholds,
  norm,
}: {
  label: string;
  valueWkg: number;
  thresholds: readonly [number, number, number, number];
  norm: WingateNormTier | null;
}) {
  // thresholds ordered [t90, t75, t55, t35]
  const [t90, t75, t55, t35] = thresholds;
  const span = Math.max(1, t90 - t35);
  const minScale = Math.max(0, t35 - span * 0.35);
  const maxScale = t90 + span * 0.35;
  const pct = (v: number) =>
    Math.max(0, Math.min(100, ((v - minScale) / Math.max(0.1, maxScale - minScale)) * 100));

  const p35 = pct(t35);
  const p55 = pct(t55);
  const p75 = pct(t75);
  const p90 = pct(t90);
  const markerPct = pct(valueWkg);

  const segments = [
    { label: 'Below', from: 0, to: p35, color: 'bg-neutral-300 dark:bg-neutral-700' },
    { label: 'Avg', from: p35, to: p55, color: 'bg-neutral-400/80 dark:bg-neutral-600' },
    { label: 'Above', from: p55, to: p75, color: 'bg-amber-400/75 dark:bg-amber-500/70' },
    { label: 'High', from: p75, to: p90, color: 'bg-emerald-500/75 dark:bg-emerald-500/70' },
    { label: 'Elite', from: p90, to: 100, color: 'bg-[#9B1B2B] dark:bg-[#E64559]' },
  ];

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs font-mono tabular-nums">
        <span className="font-sans font-medium text-neutral-700 dark:text-neutral-300">{label}</span>
        <span>
          <strong className="text-neutral-900 dark:text-white">{valueWkg.toFixed(2)} W/kg</strong>
          {norm && (
            <span className={`ml-1.5 text-[11px] font-semibold ${NORM_TIER_TEXT[norm.tier]}`}>
              · {norm.label} ({norm.percentileRange})
            </span>
          )}
        </span>
      </div>

      <div className="relative pt-1 pb-4">
        {/* Segmented Reference Bar */}
        <div className="h-2.5 w-full rounded overflow-hidden flex border border-neutral-200 dark:border-neutral-800">
          {segments.map((seg) => (
            <div
              key={seg.label}
              style={{ width: `${Math.max(0, seg.to - seg.from)}%` }}
              className={`${seg.color} h-full border-r border-white/50 dark:border-neutral-950/60 last:border-r-0`}
              title={seg.label}
            />
          ))}
        </div>

        {/* Athlete Position Marker */}
        <div
          style={{ left: `${markerPct}%` }}
          className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none"
        >
          <div className="w-2.5 h-4 rounded-xs bg-neutral-950 dark:bg-white border border-white dark:border-neutral-950 shadow-xs" />
        </div>

        {/* Numeric Threshold Ticks */}
        <div className="relative mt-1 h-3 text-[9.5px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
          <span style={{ left: `${p35}%` }} className="absolute -translate-x-1/2">
            {t35.toFixed(1)}
          </span>
          <span style={{ left: `${p55}%` }} className="absolute -translate-x-1/2">
            {t55.toFixed(1)}
          </span>
          <span style={{ left: `${p75}%` }} className="absolute -translate-x-1/2">
            {t75.toFixed(1)}
          </span>
          <span style={{ left: `${p90}%` }} className="absolute -translate-x-1/2 font-semibold text-[#9B1B2B] dark:text-[#E64559]">
            {t90.toFixed(1)}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between text-[9.5px] text-neutral-400 dark:text-neutral-500">
        <span>Below Avg</span>
        <span>Avg</span>
        <span>Above Avg</span>
        <span>Varsity / High</span>
        <span className="text-[#9B1B2B] dark:text-[#E64559] font-medium">Elite (≥90th)</span>
      </div>
    </div>
  );
}
