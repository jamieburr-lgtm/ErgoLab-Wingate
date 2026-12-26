import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bluetooth, CheckCircle2, Gauge, Play, RotateCcw, Scale, Square, X } from 'lucide-react';
import type {
  ConnectionState,
  DeviceHardwareInfo,
  ErgometerCalibration,
  ErgometerDriverType,
  ErgometerLiveReading,
  LabQcStamp,
  TorqueVerificationSummary,
} from '../types/ergometer';
import { calculateWingateLoad, torqueToWahooResistancePct } from '../utils/wingatePhysics';
import { labAudio } from '../utils/audioCues';
import { recordTorqueQcStamp } from '../utils/labBranding';
import { createPrecisionInterval } from '../utils/workerTimer';
import { getTrainerSmoothingGuidance } from '../utils/trainerGuidance';
import {
  PowerPedalCrossCheckPanel,
  type ReferencePedalTelemetry,
} from './PowerPedalCrossCheckPanel';

interface TorqueVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  bikeState: ConnectionState;
  bikeName: string;
  activeDriver: ErgometerDriverType | null;
  liveReading: ErgometerLiveReading;
  subjectWeightKg: number;
  resistanceFactorPct: number;
  calibration: ErgometerCalibration;
  onStartVerificationLoad: (targetTorqueNm: number, monarkKp: number) => void;
  onSetVerificationErgWatts: (watts: number) => void;
  onStopVerificationLoad: () => void;
  onApplyCalibratedGain: (newGain: number, summary: TorqueVerificationSummary) => void;
  onConnectSimulator: () => void;
  onOpenHardwareModal?: () => void;
  onRunningChange: (running: boolean) => void;
  onQcStampUpdated?: (stamp: LabQcStamp) => void;
  deviceInfo?: DeviceHardwareInfo | null;
}

interface VerificationSample {
  elapsedSec: number;
  torqueNm: number;
  cadenceRpm: number;
  powerW: number;
  refTorqueNm: number | null;
  refPowerW: number | null;
}

const INITIAL_REF_TELEMETRY: ReferencePedalTelemetry = {
  state: 'disconnected',
  deviceName: '',
  isSimulated: false,
  powerW: 0,
  cadenceRpm: null,
  torqueNm: null,
  pedalBalancePct: null,
  packetCount: 0,
  isStale: false,
};

export const TorqueVerificationModal: React.FC<TorqueVerificationModalProps> = ({
  isOpen,
  onClose,
  bikeState,
  bikeName,
  activeDriver,
  liveReading,
  subjectWeightKg,
  resistanceFactorPct,
  calibration,
  onStartVerificationLoad,
  onSetVerificationErgWatts,
  onStopVerificationLoad,
  onApplyCalibratedGain,
  onConnectSimulator,
  onOpenHardwareModal,
  onRunningChange,
  onQcStampUpdated,
  deviceInfo = null,
}) => {
  const [activeTab, setActiveTab] = useState<'torque' | 'pedal-check'>('torque');
  const [pedalCheckRunning, setPedalCheckRunning] = useState(false);
  const [refTelemetry, setRefTelemetry] = useState<ReferencePedalTelemetry>(INITIAL_REF_TELEMETRY);

  // Default 20s rapid pre-test verification (5s ramp-in + 15s steady-state) with optional 60s extended QC check
  const [totalDurationSec, setTotalDurationSec] = useState<60 | 20>(20);
  const rampSec = totalDurationSec === 60 ? 15 : 5;

  const [status, setStatus] = useState<'idle' | 'running' | 'complete'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [samples, setSamples] = useState<VerificationSample[]>([]);
  const [result, setResult] = useState<TorqueVerificationSummary | null>(null);
  const [resultRefMeanTorqueNm, setResultRefMeanTorqueNm] = useState<number | null>(null);
  const [appliedBanner, setAppliedBanner] = useState(false);

  const liveRef = useRef(liveReading);
  liveRef.current = liveReading;
  const refTelemetryRef = useRef(refTelemetry);
  refTelemetryRef.current = refTelemetry;

  // Stabilize callback references so liveReading re-renders never tear down the 5 Hz interval
  const onStopVerificationLoadRef = useRef(onStopVerificationLoad);
  onStopVerificationLoadRef.current = onStopVerificationLoad;
  const onQcStampUpdatedRef = useRef(onQcStampUpdated);
  onQcStampUpdatedRef.current = onQcStampUpdated;
  const onRunningChangeRef = useRef(onRunningChange);
  onRunningChangeRef.current = onRunningChange;

  const startMsRef = useRef<number>(0);
  const samplesRef = useRef<VerificationSample[]>([]);
  const lastBeepRef = useRef<number | null>(null);

  const loadCalc = useMemo(
    () =>
      calculateWingateLoad(
        subjectWeightKg >= 25 ? subjectWeightKg : 75,
        resistanceFactorPct
      ),
    [subjectWeightKg, resistanceFactorPct]
  );

  // Use 50% of full Wingate sprint torque for a comfortable steady-state 90 RPM verification
  // (e.g., for 75kg @ 7.5% BW = 52.7 N·m full sprint -> ~26.4 N·m steady check = ~249 W @ 90 RPM)
  const verificationTorqueNm = Number((loadCalc.crankTorqueNm * 0.5).toFixed(2));
  const verificationKp = Number((loadCalc.monarkKp * 0.5).toFixed(3));
  const expectedWattsAt90Rpm = Math.round((verificationTorqueNm * 2 * Math.PI * 90) / 60);
  const isConstantTorqueMode = calibration.wahooControlMode === 'dynamic-torque-erg';
  const commandedResistancePct = torqueToWahooResistancePct(
    verificationTorqueNm,
    calibration.wahooResistanceGainPctPerNm
  );

  useEffect(() => {
    onRunningChangeRef.current(status === 'running' || pedalCheckRunning);
  }, [status, pedalCheckRunning]);

  // Ensure bike is unloaded if modal closes while running
  useEffect(() => {
    if (!isOpen && (status === 'running' || pedalCheckRunning)) {
      setStatus('idle');
      setPedalCheckRunning(false);
      onStopVerificationLoadRef.current();
    }
    if (!isOpen) {
      setRefTelemetry(INITIAL_REF_TELEMETRY);
    }
  }, [isOpen, status, pedalCheckRunning]);

  useEffect(() => {
    if (status !== 'running') return;

    let stopped = false;
    const stopTimer = createPrecisionInterval(() => {
      if (stopped) return;

      const now = performance.now();
      const elapsed = (now - startMsRef.current) / 1000;
      const reading = liveRef.current;
      const refPedals = refTelemetryRef.current;

      // Audio cues: beep at end of ramp-in and final 3-2-1
      const rem = Math.ceil(totalDurationSec - elapsed);
      if (rem <= 3 && rem >= 1 && lastBeepRef.current !== rem) {
        lastBeepRef.current = rem;
        labAudio.playCountdownBeep(rem === 1);
      }
      if (elapsed >= rampSec && elapsed < rampSec + 0.25 && lastBeepRef.current !== 999) {
        lastBeepRef.current = 999;
        labAudio.playStageTransition();
      }

      if (elapsed >= rampSec && reading.cadenceRpm >= 55 && reading.cadenceRpm <= 135 && reading.torqueNm > 1) {
        const refConnectedAndActive =
          refPedals.state === 'connected' && refPedals.powerW >= 15 && refPedals.torqueNm !== null;
        samplesRef.current.push({
          elapsedSec: elapsed,
          torqueNm: reading.torqueNm,
          cadenceRpm: reading.cadenceRpm,
          powerW: reading.powerW,
          refTorqueNm: refConnectedAndActive ? refPedals.torqueNm : null,
          refPowerW: refConnectedAndActive ? refPedals.powerW : null,
        });
        setSamples([...samplesRef.current]);
      }

      if (elapsed >= totalDurationSec) {
        stopped = true;
        stopTimer();
        setElapsedSec(totalDurationSec);
        onStopVerificationLoadRef.current();
        labAudio.playConfirmationChime();

        const collected = samplesRef.current;
        const meanTorque =
          collected.length > 0
            ? collected.reduce((a, b) => a + b.torqueNm, 0) / collected.length
            : reading.torqueNm;
        const meanCadence =
          collected.length > 0
            ? collected.reduce((a, b) => a + b.cadenceRpm, 0) / collected.length
            : reading.cadenceRpm;

        const refTorqueSamples = collected
          .map((s) => s.refTorqueNm)
          .filter((v): v is number => v !== null);
        const meanRefTorque =
          refTorqueSamples.length >= 3
            ? Number(
                (refTorqueSamples.reduce((a, b) => a + b, 0) / refTorqueSamples.length).toFixed(2)
              )
            : null;
        setResultRefMeanTorqueNm(meanRefTorque);

        const safeMeasured = Math.max(1, meanTorque);
        const errorPct = ((safeMeasured - verificationTorqueNm) / verificationTorqueNm) * 100;
        // If measured torque is lower than target, increase gain (% per N·m); if higher, decrease gain.
        const rawRecGain =
          calibration.wahooResistanceGainPctPerNm * (verificationTorqueNm / safeMeasured);
        const clampedRecGain = Number(Math.max(0.4, Math.min(3.0, rawRecGain)).toFixed(3));

        const summary: TorqueVerificationSummary = {
          verifiedAtIso: new Date().toISOString(),
          targetTorqueNm: verificationTorqueNm,
          measuredTorqueNm: Number(safeMeasured.toFixed(2)),
          meanCadenceRpm: Number(meanCadence.toFixed(1)),
          errorPct: Number(errorPct.toFixed(2)),
          previousGainPctPerNm: calibration.wahooResistanceGainPctPerNm,
          recommendedGainPctPerNm: clampedRecGain,
          applied: false,
        };
        const savedStamp = recordTorqueQcStamp(summary);
        onQcStampUpdatedRef.current?.(savedStamp);
        setResult(summary);
        setStatus('complete');
        return;
      }

      setElapsedSec(elapsed);
    }, 200);

    return () => {
      stopped = true;
      stopTimer();
    };
  }, [
    status,
    totalDurationSec,
    rampSec,
    verificationTorqueNm,
    calibration.wahooResistanceGainPctPerNm,
  ]);

  if (!isOpen) return null;

  const handleStart = () => {
    labAudio.unlock();
    setResult(null);
    setResultRefMeanTorqueNm(null);
    setAppliedBanner(false);
    samplesRef.current = [];
    setSamples([]);
    setElapsedSec(0);
    lastBeepRef.current = null;
    startMsRef.current = performance.now();
    onStartVerificationLoad(verificationTorqueNm, verificationKp);
    setStatus('running');
    labAudio.playStageTransition();
  };

  const handleAbort = () => {
    setStatus('idle');
    setElapsedSec(0);
    onStopVerificationLoadRef.current();
  };

  const handleApply = () => {
    if (!result) return;
    const appliedSummary: TorqueVerificationSummary = { ...result, applied: true };
    const savedStamp = recordTorqueQcStamp(appliedSummary);
    onQcStampUpdatedRef.current?.(savedStamp);
    onApplyCalibratedGain(result.recommendedGainPctPerNm, appliedSummary);
    setResult(appliedSummary);
    setAppliedBanner(true);
    labAudio.playConfirmationChime();
  };

  const remainingSec = Math.max(0, totalDurationSec - elapsedSec);
  const inRamp = status === 'running' && elapsedSec < rampSec;
  const liveErrorPct =
    verificationTorqueNm > 0
      ? ((liveReading.torqueNm - verificationTorqueNm) / verificationTorqueNm) * 100
      : 0;
  const inTargetCadenceBand = liveReading.cadenceRpm >= 85 && liveReading.cadenceRpm <= 95;
  const progressPct = Math.min(100, (elapsedSec / totalDurationSec) * 100);
  const refPedalsPaired = refTelemetry.state === 'connected';
  const liveRefTorqueErrorPct =
    refPedalsPaired && refTelemetry.torqueNm !== null && verificationTorqueNm > 0
      ? ((refTelemetry.torqueNm - verificationTorqueNm) / verificationTorqueNm) * 100
      : null;
  const trainerGuidance = getTrainerSmoothingGuidance({
    connected: bikeState === 'connected',
    bikeName,
    activeDriver,
    deviceInfo,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="torque-verify-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            {activeTab === 'torque' ? (
              <Gauge className="w-4 h-4 text-[#9B1B2B] dark:text-[#E64559]" />
            ) : (
              <Scale className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            )}
            <div>
              <h2
                id="torque-verify-title"
                className="text-sm font-semibold text-neutral-900 dark:text-neutral-100"
              >
                {activeTab === 'torque'
                  ? `Torque Verification & Gain Calibration (${totalDurationSec}s)`
                  : 'Reference Power Meter / Pedal Accuracy Check'}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {activeTab === 'torque'
                  ? 'Verifies ergometer brake torque against theoretical Monark % BW Wingate load'
                  : 'Dual-recording comparison of trainer wattage & torque vs. calibrated power pedals'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (status === 'running' || pedalCheckRunning) {
                handleAbort();
                setPedalCheckRunning(false);
              }
              onClose();
            }}
            className="p-1.5 rounded text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            aria-label="Close verification dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#101014] flex items-center gap-2">
          <button
            type="button"
            disabled={status === 'running' || pedalCheckRunning}
            onClick={() => setActiveTab('torque')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
              activeTab === 'torque'
                ? 'bg-white dark:bg-[#1C1C22] text-neutral-900 dark:text-white border border-neutral-200 dark:border-neutral-700 font-semibold'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 border border-transparent'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            Torque Verification ({totalDurationSec}s)
          </button>
          <button
            type="button"
            disabled={status === 'running' || pedalCheckRunning}
            onClick={() => setActiveTab('pedal-check')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
              activeTab === 'pedal-check'
                ? 'bg-white dark:bg-[#1C1C22] text-neutral-900 dark:text-white border border-neutral-200 dark:border-neutral-700 font-semibold'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 border border-transparent'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            Power Pedal Check
            {refPedalsPaired && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                title={`Paired: ${refTelemetry.deviceName}`}
              />
            )}
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Keep PowerPedalCrossCheckPanel mounted while modal is open so switching tabs never drops paired BLE pedals */}
          <div className={activeTab === 'pedal-check' ? '' : 'hidden'}>
            <PowerPedalCrossCheckPanel
              bikeState={bikeState}
              bikeName={bikeName}
              activeDriver={activeDriver}
              liveReading={liveReading}
              onSetErgWatts={onSetVerificationErgWatts}
              onStopLoad={onStopVerificationLoad}
              onConnectSimulator={onConnectSimulator}
              onOpenHardwareModal={onOpenHardwareModal}
              onRunningChange={setPedalCheckRunning}
              onQcStampUpdated={onQcStampUpdated}
              onReferenceTelemetryChange={setRefTelemetry}
            />
          </div>

          {activeTab === 'torque' && (
            <>
              {/* Ergometer status notice */}
              {bikeState !== 'connected' ? (
                <div className="p-4 rounded-md bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-amber-800 dark:text-amber-300">
                    Connect your Bluetooth smart bike (or launch the Bench Simulator to preview the calibration math) before running verification.
                  </div>
                  <div className="flex items-center gap-2">
                    {onOpenHardwareModal && (
                      <button
                        type="button"
                        onClick={onOpenHardwareModal}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white whitespace-nowrap"
                      >
                        <Bluetooth className="w-3.5 h-3.5" />
                        Pair Ergometer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onConnectSimulator}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                        onOpenHardwareModal
                          ? 'border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                          : 'bg-[#9B1B2B] hover:bg-[#B41F32] text-white'
                      }`}
                    >
                      Launch Simulator
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800 text-xs font-mono">
                  <span className="text-neutral-600 dark:text-neutral-300">
                    Device: <strong className="text-neutral-900 dark:text-white">{bikeName}</strong>
                  </span>
                  <span className="text-neutral-500 dark:text-neutral-400">
                    Current Gain:{' '}
                    <strong className="text-[#9B1B2B] dark:text-[#E64559]">
                      {calibration.wahooResistanceGainPctPerNm.toFixed(3)} %/N·m
                    </strong>
                  </span>
                </div>
              )}

              {/* Protocol Parameters & Duration Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800">
                  <div className="text-[10px] font-sans text-neutral-500">Test Torque (50% Wingate)</div>
                  <div className="text-base font-bold text-[#9B1B2B] dark:text-[#E64559] mt-0.5">
                    {verificationTorqueNm.toFixed(1)} N·m
                  </div>
                </div>
                <div className="p-3 rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800">
                  <div className="text-[10px] font-sans text-neutral-500">Expected @ 90 RPM</div>
                  <div className="text-base font-bold text-neutral-900 dark:text-neutral-100 mt-0.5">
                    {expectedWattsAt90Rpm} W
                  </div>
                </div>
                <div className="p-3 rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800">
                  <div className="text-[10px] font-sans text-neutral-500">
                    {isConstantTorqueMode ? 'Control Loop' : 'Commanded Brake'}
                  </div>
                  <div className="text-base font-bold text-amber-700 dark:text-[#F5A623] mt-0.5">
                    {isConstantTorqueMode
                      ? liveReading.commandedWatts !== undefined
                        ? `${liveReading.commandedWatts} W`
                        : 'τ × RPM'
                      : `${commandedResistancePct.toFixed(1)}%`}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800">
                  <div className="text-[10px] font-sans text-neutral-500 mb-1">Routine Duration</div>
                  <div className="inline-flex rounded border border-neutral-300 dark:border-neutral-700 overflow-hidden text-[11px]">
                    <button
                      type="button"
                      disabled={status === 'running'}
                      onClick={() => setTotalDurationSec(20)}
                      className={`px-2 py-0.5 ${
                        totalDurationSec === 20
                          ? 'bg-[#9B1B2B] text-white font-semibold'
                          : 'text-neutral-500'
                      }`}
                    >
                      20s
                    </button>
                    <button
                      type="button"
                      disabled={status === 'running'}
                      onClick={() => setTotalDurationSec(60)}
                      className={`px-2 py-0.5 ${
                        totalDurationSec === 60
                          ? 'bg-[#9B1B2B] text-white font-semibold'
                          : 'text-neutral-500'
                      }`}
                    >
                      60s
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Readout Panel */}
              <div className="p-4 rounded-lg bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    {status === 'idle' &&
                      `Instructions: Hold a steady 85–95 RPM in your chosen virtual gear (${rampSec}s ramp-in + ${totalDurationSec - rampSec}s steady-state sample).`}
                    {status === 'running' &&
                      (inRamp
                        ? `PHASE 1 · RAMP-IN — Stabilize cadence at 85–95 RPM (${Math.ceil(rampSec - elapsedSec)}s)`
                        : `PHASE 2 · MEASURING TORQUE — Hold 85–95 RPM steady (${samples.length} valid samples)`)}
                    {status === 'complete' && 'Verification Complete — Review Measured Torque vs. Target'}
                  </div>
                  <div className="text-lg font-mono font-bold tabular-nums text-[#9B1B2B] dark:text-[#F5A623]">
                    {status === 'running' ? `${remainingSec.toFixed(1)}s` : `${totalDurationSec}.0s`}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2 w-full bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      inRamp ? 'bg-[#F5A623]' : 'bg-[#9B1B2B]'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Live Instruments */}
                <div className="grid grid-cols-3 gap-3 font-mono tabular-nums">
                  <div className="p-3 rounded bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800">
                    <div className="text-[10px] font-sans text-neutral-500">Measured Torque</div>
                    <div className="text-2xl font-bold text-neutral-900 dark:text-white mt-0.5">
                      {liveReading.torqueNm.toFixed(1)}
                      <span className="text-xs font-normal text-neutral-400 ml-1">N·m</span>
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        Math.abs(liveErrorPct) <= 3
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-[#F5A623]'
                      }`}
                    >
                      {liveErrorPct >= 0 ? '+' : ''}
                      {liveErrorPct.toFixed(1)}% vs target
                    </div>
                  </div>

                  <div className="p-3 rounded bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800">
                    <div className="text-[10px] font-sans text-neutral-500">Cadence (Target 85–95)</div>
                    <div
                      className={`text-2xl font-bold mt-0.5 ${
                        inTargetCadenceBand
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-[#F5A623]'
                      }`}
                    >
                      {liveReading.cadenceRpm.toFixed(0)}
                      <span className="text-xs font-normal text-neutral-400 ml-1">RPM</span>
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      {inTargetCadenceBand
                        ? 'In steady band'
                        : liveReading.cadenceRpm < 85
                          ? 'Spin slightly faster'
                          : 'Ease cadence slightly'}
                    </div>
                  </div>

                  <div className="p-3 rounded bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800">
                    <div className="text-[10px] font-sans text-neutral-500">Live Power</div>
                    <div className="text-2xl font-bold text-[#9B1B2B] dark:text-[#E64559] mt-0.5">
                      {Math.round(liveReading.powerW)}
                      <span className="text-xs font-normal text-neutral-400 ml-1">W</span>
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      Target ~{expectedWattsAt90Rpm} W
                    </div>
                  </div>
                </div>

                {/* Live Reference Power Pedals Cross-Verification Strip (shown automatically when pedals are paired) */}
                {refPedalsPaired && (
                  <div className="px-3 py-2 rounded bg-sky-500/8 border border-sky-500/25 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />
                      <span className="font-sans text-neutral-700 dark:text-neutral-200 truncate">
                        Reference Pedals ({refTelemetry.deviceName}):
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-neutral-900 dark:text-white">
                      <span className="font-semibold text-sky-700 dark:text-sky-300">
                        {refTelemetry.torqueNm !== null
                          ? `${refTelemetry.torqueNm.toFixed(1)} N·m`
                          : '— N·m'}
                      </span>
                      <span>{Math.round(refTelemetry.powerW)} W</span>
                      {liveRefTorqueErrorPct !== null && (
                        <span
                          className={
                            Math.abs(liveRefTorqueErrorPct) <= 3
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-[#F5A623]'
                          }
                        >
                          {liveRefTorqueErrorPct >= 0 ? '+' : ''}
                          {liveRefTorqueErrorPct.toFixed(1)}% vs target
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Calibration Result Card */}
              {result && (
                <div
                  className={`p-4 rounded-lg border space-y-3 ${
                    Math.abs(result.errorPct) <= 3
                      ? 'bg-emerald-500/10 border-emerald-500/35'
                      : 'bg-[#9B1B2B]/10 border-[#9B1B2B]/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      <CheckCircle2
                        className={`w-4 h-4 ${
                          Math.abs(result.errorPct) <= 3
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[#9B1B2B] dark:text-[#E64559]'
                        }`}
                      />
                      {Math.abs(result.errorPct) <= 3
                        ? 'Within ±3% Lab Tolerance — Brake Torque Verified'
                        : `Torque Offset Detected (${result.errorPct > 0 ? '+' : ''}${result.errorPct.toFixed(1)}%) — Gain Adjustment Recommended`}
                    </div>
                    <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                      Mean Cadence: {result.meanCadenceRpm.toFixed(1)} RPM
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                    <div>
                      <div className="text-[10px] font-sans text-neutral-500">Target vs Measured</div>
                      <div className="font-semibold text-neutral-900 dark:text-white mt-0.5">
                        {result.targetTorqueNm.toFixed(1)} vs {result.measuredTorqueNm.toFixed(1)} N·m
                      </div>
                      {resultRefMeanTorqueNm !== null && (
                        <div className="text-[10.5px] text-sky-700 dark:text-sky-300 mt-0.5">
                          Pedals: {resultRefMeanTorqueNm.toFixed(1)} N·m
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-neutral-500">Current Gain</div>
                      <div className="font-semibold text-neutral-700 dark:text-neutral-300 mt-0.5">
                        {result.previousGainPctPerNm.toFixed(3)} %/N·m
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-neutral-500">Calibrated Gain</div>
                      <div className="font-bold text-[#9B1B2B] dark:text-[#F5A623] mt-0.5">
                        {result.recommendedGainPctPerNm.toFixed(3)} %/N·m
                      </div>
                    </div>
                  </div>

                  {isConstantTorqueMode ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-xs text-neutral-600 dark:text-neutral-300">
                        Constant-Torque mode commands exact N·m directly via <span className="font-mono">P = τ × ω</span> — no brake % gain multiplier is needed.
                      </div>
                      <button
                        type="button"
                        onClick={handleStart}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Re-Run Check
                      </button>
                    </div>
                  ) : appliedBanner ? (
                    <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Calibrated gain ({result.recommendedGainPctPerNm.toFixed(3)} %/N·m) applied and saved locally. Run one more check if desired to confirm &lt; 3% error.
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleApply}
                        className="px-3.5 py-2 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors"
                      >
                        Apply Recommended Gain ({result.recommendedGainPctPerNm.toFixed(3)} %/N·m)
                      </button>
                      <button
                        type="button"
                        onClick={handleStart}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Re-Run Check
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Controls (Torque Verification tab) */}
        {activeTab === 'torque' && (
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0B0B0E]">
            <span className="text-[11px] font-mono text-neutral-500 leading-snug">
              {trainerGuidance.shortReminder}
            </span>
            <div className="flex items-center gap-2">
              {status === 'running' ? (
                <button
                  type="button"
                  onClick={handleAbort}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop &amp; Unload
                </button>
              ) : (
                <button
                  type="button"
                  disabled={bikeState !== 'connected'}
                  onClick={handleStart}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white disabled:opacity-40"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {status === 'complete' ? 'Run Verification Again' : `Start ${totalDurationSec}s Verification`}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
