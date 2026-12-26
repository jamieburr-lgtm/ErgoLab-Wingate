import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bluetooth,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  Flame,
  Gauge,
  Heart,
  Maximize2,
  Moon,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Sliders,
  Square,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ConnectionState,
  DeviceHardwareInfo,
  ErgometerCalibration,
  ErgometerDriverType,
  ErgometerLiveReading,
  FtmsCapabilities,
  HardwareCommandEntry,
  LabQcStamp,
  ProtocolPresetMode,
  ProtocolStage,
  ProtocolTemplate,
  RecordedSession,
  SubjectProfile,
  TelemetryIntegrityQC,
  TelemetrySample,
  TorqueVerificationSummary,
} from './types/ergometer';
import { ErgometerManager } from './services/ergometerManager';
import {
  analyzeWingateSession,
  calculateWingateLoad,
  exportSessionToCSV,
  exportSessionToJSON,
  kgToLbs,
  lbsToKg,
  torqueNmToMonarkKp,
  torqueToWahooResistancePct,
} from './utils/wingatePhysics';
import {
  BUILTIN_CUSTOM_TEMPLATES,
  STANDARD_WINGATE_STAGES,
  loadIdOnlyMode,
  loadStoredCalibration,
  loadStoredCustomFactors,
  loadStoredCustomTemplates,
  loadStoredSessions,
  loadStoredSubject,
  loadStoredTheme,
  saveIdOnlyMode,
  saveStoredCalibration,
  saveStoredCustomFactors,
  saveStoredCustomTemplates,
  saveStoredSessions,
  saveStoredSubject,
  saveStoredTheme,
} from './utils/defaultProtocols';
import { labAudio } from './utils/audioCues';
import { createPrecisionInterval } from './utils/workerTimer';
import {
  applyPendingPwaUpdate,
  isAutoUpdateEnabled,
  setAutoUpdateEnabled,
  subscribePwaUpdate,
} from './utils/pwaUpdate';
import {
  acknowledgeTrainerSetup,
  buildTrainerAckKey,
  clearAcknowledgedTrainerSetups,
  getTrainerSmoothingGuidance,
  isTrainerSetupAcknowledged,
} from './utils/trainerGuidance';
import { useWakeLock } from './hooks/useWakeLock';
import { TelemetryChart } from './components/TelemetryChart';
import { HardwareModal } from './components/HardwareModal';
import { ProtocolBuilder } from './components/ProtocolBuilder';
import { AnalysisView } from './components/AnalysisView';
import { SessionsArchive } from './components/SessionsArchive';
import { HiitTrainingView } from './components/HiitTrainingView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { AthleteHudModal } from './components/AthleteHudModal';
import { TorqueVerificationModal } from './components/TorqueVerificationModal';
import { AboutLabModal, type AboutLabModalTab } from './components/AboutLabModal';
import { LabGuideModal } from './components/LabGuideModal';
import {
  COMPANION_TT_URL,
  SOFTWARE_VERSION,
  formatQcStampLine,
  getActiveLabLogoSrc,
  loadLabBranding,
  loadLabQcStamp,
  saveLabBranding,
  type LabBrandingConfig,
} from './utils/labBranding';
import {
  INITIAL_SMOOTHING_ASSESSMENT,
  PowerSmoothingDetector,
  type SmoothingAssessment,
} from './utils/smoothingDetector';
import {
  buildHiitStages,
  computeHiitTracker,
  formatShortDuration,
  loadStoredHiitConfig,
  saveStoredHiitConfig,
  type HiitTrainingConfig,
} from './utils/hiitProtocol';
import {
  HUD_BROADCAST_CHANNEL,
  saveHudSnapshot,
  type HudBroadcastMessage,
  type HudSyncPayload,
} from './utils/hudBroadcast';
import { initAnalytics, trackEvent, trackPageview } from './utils/analytics';
import type { ImportedProtocolPayload } from './utils/protocolFile';
import { createSampleWingateSession } from './utils/sampleSession';
import {
  loadStoredRoster,
  parseParticipantRosterCSV,
  saveStoredRoster,
  type RosterParticipant,
} from './utils/rosterImport';

type WorkspaceView = 'console' | 'protocols' | 'analysis' | 'sessions' | 'training';
type TestRunState = 'idle' | 'running' | 'completed';

export default function App() {
  const [view, setView] = useState<WorkspaceView>('console');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadStoredTheme());
  const [largeText, setLargeText] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('wingatelab_text_scale_v1') === 'large';
    } catch {
      return false;
    }
  });
  const [autoExportCsv, setAutoExportCsv] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('wingatelab_auto_export_csv_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [pwaUpdateReady, setPwaUpdateReady] = useState<boolean>(false);
  const [autoUpdateEnabled, setAutoUpdateEnabledState] = useState<boolean>(() =>
    isAutoUpdateEnabled()
  );
  const [labBranding, setLabBranding] = useState<LabBrandingConfig>(() => loadLabBranding());
  const [aboutModalTab, setAboutModalTab] = useState<AboutLabModalTab | null>(null);
  const [labGuideOpen, setLabGuideOpen] = useState(false);
  const [smoothingStatus, setSmoothingStatus] = useState<SmoothingAssessment>(
    INITIAL_SMOOTHING_ASSESSMENT
  );
  const [smoothingAlertDismissed, setSmoothingAlertDismissed] = useState(false);
  const smoothingDetectorRef = useRef<PowerSmoothingDetector>(new PowerSmoothingDetector());
  const [hardwareModalOpen, setHardwareModalOpen] = useState(false);
  const [athleteHudOpen, setAthleteHudOpen] = useState(false);
  const [torqueVerifyOpen, setTorqueVerifyOpen] = useState(false);
  const [torqueVerifyRunning, setTorqueVerifyRunning] = useState(false);
  const [lastVerification, setLastVerification] = useState<TorqueVerificationSummary | null>(null);
  const [showResearcherMeta, setShowResearcherMeta] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [blindedHud, setBlindedHud] = useState(false);
  const [labQcStamp, setLabQcStamp] = useState<LabQcStamp | undefined>(() => loadLabQcStamp());
  const [loadedReturningNotice, setLoadedReturningNotice] = useState<string | null>(null);
  const [rosterParticipants, setRosterParticipants] = useState<RosterParticipant[]>(() =>
    loadStoredRoster()
  );
  const rosterFileInputRef = useRef<HTMLInputElement | null>(null);

  // Privacy-first Umami analytics: manual /wingatelab pageview + app_launch event on startup
  useEffect(() => {
    initAnalytics();
    trackPageview();
    const standalonePwa =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    trackEvent('app_launch', { standalone_pwa: standalonePwa });
  }, []);

  // Subject, ID-Only Research Ethics Mode & Resistance Factor state
  const [idOnlyMode, setIdOnlyMode] = useState<boolean>(() => loadIdOnlyMode());
  const [profileCollapsed, setProfileCollapsed] = useState<boolean>(false);
  const [startValidationError, setStartValidationError] = useState<string | null>(null);
  const [subject, setSubject] = useState<SubjectProfile>(() => {
    const stored = loadStoredSubject();
    return loadIdOnlyMode() ? { ...stored, name: '' } : stored;
  });
  const [weightInputText, setWeightInputText] = useState<string>(() => {
    const stored = loadStoredSubject();
    if (!stored.weightKg || stored.weightKg < 25) return '';
    return stored.weightUnit === 'lbs'
      ? String(kgToLbs(stored.weightKg))
      : String(Number(stored.weightKg.toFixed(1)));
  });
  const [resistanceFactorPct, setResistanceFactorPct] = useState<number>(7.5);
  const [customFactors, setCustomFactors] = useState<number[]>(() => loadStoredCustomFactors());
  const [newFactorInput, setNewFactorInput] = useState<string>('');
  const [showCustomFactorInput, setShowCustomFactorInput] = useState(false);

  // Protocol state
  const [protocolMode, setProtocolMode] = useState<ProtocolPresetMode>('wingate-30s');
  const [wingateStages, setWingateStages] = useState<ProtocolStage[]>(() =>
    STANDARD_WINGATE_STAGES.map((s) => ({ ...s }))
  );
  const [customTemplates, setCustomTemplates] = useState<ProtocolTemplate[]>(() =>
    loadStoredCustomTemplates()
  );
  const [customStages, setCustomStages] = useState<ProtocolStage[]>(() =>
    BUILTIN_CUSTOM_TEMPLATES[0].stages.map((s) => ({ ...s }))
  );

  // Calibration & Hardware state
  const [calibration, setCalibration] = useState<ErgometerCalibration>(() => loadStoredCalibration());
  const [bikeState, setBikeState] = useState<ConnectionState>('disconnected');
  const [bikeName, setBikeName] = useState<string>('');
  const [reconnectableBikeName, setReconnectableBikeName] = useState<string | null>(null);
  const [activeDriver, setActiveDriver] = useState<ErgometerDriverType | null>(null);
  const [bikeError, setBikeError] = useState<string | null>(null);
  const [ftmsCapabilities, setFtmsCapabilities] = useState<FtmsCapabilities | null>(null);
  const [deviceInfo, setDeviceInfo] = useState<DeviceHardwareInfo | null>(null);
  const [trainerSetupAckTick, setTrainerSetupAckTick] = useState(0);
  const [bodyMassNeedsConfirm, setBodyMassNeedsConfirm] = useState(false);
  const [tabFocusWarning, setTabFocusWarning] = useState<string | null>(null);
  const [hrState, setHrState] = useState<ConnectionState>('disconnected');
  const [hrName, setHrName] = useState<string>('');
  const [commandLogs, setCommandLogs] = useState<HardwareCommandEntry[]>([]);

  // Live Telemetry & Test Runner state
  const [liveReading, setLiveReading] = useState<ErgometerLiveReading>({
    powerW: 0,
    cadenceRpm: 0,
    heartRateBpm: 0,
    torqueNm: 0,
    resistancePct: 0,
    speedKph: 0,
    timestampMs: 0,
  });
  const [testState, setTestState] = useState<TestRunState>('idle');
  const [currentStageIdx, setCurrentStageIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stageElapsedSec, setStageElapsedSec] = useState(0);
  const [recordedSamples, setRecordedSamples] = useState<TelemetrySample[]>([]);
  const [needsHardwarePrompt, setNeedsHardwarePrompt] = useState(false);
  /** Actual recorded duration (sec) for each stage that has finished, been skipped, or been truncated */
  const [actualStageDurations, setActualStageDurations] = useState<Record<number, number>>({});
  /** Number of executed stages once a test is finalized/truncated early (null while idle or running) */
  const [executedStageCount, setExecutedStageCount] = useState<number | null>(null);

  // HIIT Training state (Wingate-style all-out interval training)
  const [hiitConfig, setHiitConfig] = useState<HiitTrainingConfig>(() => loadStoredHiitConfig());
  const [activeRunContext, setActiveRunContext] = useState<'console' | 'training'>('console');

  // Sessions Archive
  const [sessions, setSessions] = useState<RecordedSession[]>(() => loadStoredSessions());
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string | null>(null);

  // Refs for real-time test timing loop
  const managerRef = useRef<ErgometerManager | null>(null);
  const testStartMsRef = useRef<number>(0);
  const stageStartMsRef = useRef<number>(0);
  const stageIdxRef = useRef<number>(0);
  const lastSampleMsRef = useRef<number>(0);
  const lastCountdownBeepSecRef = useRef<number>(-1);
  const halfwayBeepStageRef = useRef<number>(-1);
  const samplesBufferRef = useRef<TelemetrySample[]>([]);
  const actualStageDurationsRef = useRef<Record<number, number>>({});
  const liveReadingRef = useRef<ErgometerLiveReading>(liveReading);
  const lastRecordedBikeSeqRef = useRef<number>(-1);
  const lastSprintPacketArrivalMsRef = useRef<number>(0);
  const maxSprintPacketGapMsRef = useRef<number>(0);
  const lastTickPerfMsRef = useRef<number>(0);
  const maxSprintJitterMsRef = useRef<number>(0);
  const tabHiddenDuringSprintRef = useRef<boolean>(false);
  const tabHiddenCountRef = useRef<number>(0);
  const tabHiddenDurationMsRef = useRef<number>(0);
  const tabHiddenStartedAtMsRef = useRef<number | null>(null);
  const activeStageTargetTorqueNmRef = useRef<number>(0);
  const activeRunContextRef = useRef<'console' | 'training'>(activeRunContext);
  activeRunContextRef.current = activeRunContext;
  const hiitConfigRef = useRef<HiitTrainingConfig>(hiitConfig);
  hiitConfigRef.current = hiitConfig;

  // Screen Wake Lock stays active during any running test, calibration check, or Full-Screen Athlete HUD
  const { isLocked: wakeLockActive } = useWakeLock(
    testState === 'running' || athleteHudOpen || torqueVerifyRunning
  );

  const consoleStages = useMemo(
    () => (protocolMode === 'wingate-30s' ? wingateStages : customStages),
    [protocolMode, wingateStages, customStages]
  );

  const hiitStages = useMemo(
    () => buildHiitStages(hiitConfig, resistanceFactorPct),
    [hiitConfig, resistanceFactorPct]
  );

  const activeStages = useMemo(
    () => (activeRunContext === 'training' ? hiitStages : consoleStages),
    [activeRunContext, hiitStages, consoleStages]
  );

  // When idle, align activeRunContext to the focused workspace so Athlete HUD & charts preview the right sequence
  useEffect(() => {
    if (testState !== 'idle') return;
    if (view === 'training' && activeRunContext !== 'training') {
      setActiveRunContext('training');
    } else if (view === 'console' && activeRunContext !== 'console') {
      setActiveRunContext('console');
    }
  }, [view, testState, activeRunContext]);

  useEffect(() => {
    saveStoredHiitConfig(hiitConfig);
  }, [hiitConfig]);

  const prevProtocolModeRef = useRef(protocolMode);
  useEffect(() => {
    if (prevProtocolModeRef.current !== protocolMode) {
      prevProtocolModeRef.current = protocolMode;
      if (testState !== 'running') {
        actualStageDurationsRef.current = {};
        setActualStageDurations({});
        setExecutedStageCount(null);
      }
    }
  }, [protocolMode, testState]);

  const activeStagesRef = useRef(activeStages);
  activeStagesRef.current = activeStages;

  const hiitTracker = useMemo(
    () =>
      computeHiitTracker(
        activeRunContext === 'training' ? recordedSamples : [],
        hiitStages,
        activeRunContext === 'training' ? currentStageIdx : 0,
        activeRunContext === 'training' ? testState : 'idle',
        hiitConfig
      ),
    [activeRunContext, recordedSamples, hiitStages, currentStageIdx, testState, hiitConfig]
  );

  const subjectRef = useRef(subject);
  subjectRef.current = subject;

  const resistanceFactorRef = useRef(resistanceFactorPct);
  resistanceFactorRef.current = resistanceFactorPct;

  const calibrationRef = useRef(calibration);
  calibrationRef.current = calibration;

  const protocolModeRef = useRef(protocolMode);
  protocolModeRef.current = protocolMode;

  const bikeNameRef = useRef(bikeName);
  bikeNameRef.current = bikeName;

  const activeDriverRef = useRef(activeDriver);
  activeDriverRef.current = activeDriver;

  const deviceInfoRef = useRef(deviceInfo);
  deviceInfoRef.current = deviceInfo;

  const autoExportCsvRef = useRef(autoExportCsv);
  autoExportCsvRef.current = autoExportCsv;

  const idOnlyModeRef = useRef(idOnlyMode);
  idOnlyModeRef.current = idOnlyMode;

  const hasValidBodyWeight =
    Number.isFinite(subject.weightKg) && subject.weightKg >= 25 && subject.weightKg <= 220;

  const missingRequiredFields = useMemo(() => {
    const missing: string[] = [];
    if (idOnlyMode) {
      if (subject.subjectId.trim().length === 0) missing.push('Subject ID');
    } else if (subject.name.trim().length === 0 && subject.subjectId.trim().length === 0) {
      missing.push('Athlete Name or Subject ID');
    }
    if (!hasValidBodyWeight) {
      missing.push('Body Weight');
    }
    return missing;
  }, [idOnlyMode, subject.name, subject.subjectId, hasValidBodyWeight]);

  useEffect(() => {
    if (missingRequiredFields.length === 0 && startValidationError) {
      setStartValidationError(null);
    }
  }, [missingRequiredFields.length, startValidationError]);

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveStoredTheme(theme);
  }, [theme]);

  // Apply optional Large Text scale class to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('text-scale-lg', largeText);
    try {
      window.localStorage.setItem('wingatelab_text_scale_v1', largeText ? 'large' : 'standard');
    } catch {
      // Ignore storage errors
    }
  }, [largeText]);

  // Persist optional Auto-Download CSV on test completion
  useEffect(() => {
    try {
      window.localStorage.setItem('wingatelab_auto_export_csv_v1', autoExportCsv ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }, [autoExportCsv]);

  // Listen for PWA service worker updates
  useEffect(() => {
    return subscribePwaUpdate((available) => {
      if (available) {
        setPwaUpdateReady(true);
      }
    });
  }, []);

  // Auto-apply updates by default when idle and no recorded trace is on screen;
  // never interrupts an active test, and respects researcher "Pause for study" toggle.
  useEffect(() => {
    if (
      pwaUpdateReady &&
      autoUpdateEnabled &&
      testState === 'idle' &&
      recordedSamples.length === 0
    ) {
      applyPendingPwaUpdate();
    }
  }, [pwaUpdateReady, autoUpdateEnabled, testState, recordedSamples.length]);

  const handleToggleAutoUpdate = useCallback((enabled: boolean) => {
    setAutoUpdateEnabled(enabled);
    setAutoUpdateEnabledState(enabled);
  }, []);

  // Persist user preferences offline
  useEffect(() => {
    saveLabBranding(labBranding);
  }, [labBranding]);

  useEffect(() => {
    saveIdOnlyMode(idOnlyMode);
  }, [idOnlyMode]);

  useEffect(() => {
    saveStoredSubject(idOnlyMode ? { ...subject, name: '' } : subject);
  }, [subject, idOnlyMode]);

  useEffect(() => {
    saveStoredCustomFactors(customFactors);
  }, [customFactors]);

  useEffect(() => {
    saveStoredCustomTemplates(customTemplates);
  }, [customTemplates]);

  useEffect(() => {
    saveStoredCalibration(calibration);
    if (managerRef.current) {
      managerRef.current.calibration = calibration;
    }
  }, [calibration]);

  useEffect(() => {
    saveStoredSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    labAudio.setEnabled(audioEnabled);
  }, [audioEnabled]);

  // Initialize ErgometerManager once
  useEffect(() => {
    const manager = new ErgometerManager({
      onReading: (reading) => {
        liveReadingRef.current = reading;
        setLiveReading(reading);
        const prev = smoothingDetectorRef.current.getAssessment();
        const next = smoothingDetectorRef.current.ingest(reading, activeDriverRef.current);
        if (
          next.state !== prev.state ||
          next.sampleCount !== prev.sampleCount ||
          next.residualSdW !== prev.residualSdW ||
          next.exactLockPct !== prev.exactLockPct
        ) {
          if (next.state === 'suspected' && prev.state !== 'suspected') {
            setSmoothingAlertDismissed(false);
          } else if (next.clearedAfterWarning && !prev.clearedAfterWarning) {
            setSmoothingAlertDismissed(false);
          }
          setSmoothingStatus(next);
        }
      },
      onBikeStatusChange: (state, deviceName, driver, errorMsg) => {
        setBikeState(state);
        setBikeName(deviceName);
        setActiveDriver(driver);
        setBikeError(errorMsg || null);
        setReconnectableBikeName(
          state === 'disconnected' ? manager.getReconnectableBikeName() : null
        );
        const resetStatus = smoothingDetectorRef.current.reset(
          state === 'connected' ? driver : null
        );
        setSmoothingStatus(resetStatus);
        setSmoothingAlertDismissed(false);
        if (state === 'connected') {
          setNeedsHardwarePrompt(false);
        }
      },
      onHrStatusChange: (state, deviceName) => {
        setHrState(state);
        setHrName(deviceName);
      },
      onLog: (entry) => {
        setCommandLogs((prev) => [entry, ...prev].slice(0, 150));
      },
      onCapabilitiesDetected: (caps) => {
        setFtmsCapabilities(caps);
      },
      onDeviceInfoDetected: (info) => {
        setDeviceInfo(info);
      },
      onAutoControlModeChange: (mode) => {
        setCalibration((prev) =>
          prev.wahooControlMode === mode ? prev : { ...prev, wahooControlMode: mode }
        );
      },
    });
    manager.calibration = calibrationRef.current;
    managerRef.current = manager;

    return () => {
      manager.disconnectBike().catch(() => {});
      manager.disconnectHr().catch(() => {});
    };
  }, []);

  // Calculated Wingate biomechanics for active subject + resistance factor
  const wingateLoad = useMemo(
    () => calculateWingateLoad(subject.weightKg, resistanceFactorPct),
    [subject.weightKg, resistanceFactorPct]
  );

  const wahooBrakePct = useMemo(
    () =>
      torqueToWahooResistancePct(
        wingateLoad.crankTorqueNm,
        calibration.wahooResistanceGainPctPerNm
      ),
    [wingateLoad.crankTorqueNm, calibration.wahooResistanceGainPctPerNm]
  );

  const totalPlannedDurationSec = useMemo(
    () => activeStages.reduce((sum, s) => sum + s.durationSec, 0),
    [activeStages]
  );

  // Effective stage list for live & completed graph alignment:
  // Completed/skipped/truncated stages use their exact actual elapsed durations so Spin-Up / Sprint / Cool-Down bands align accurately
  const chartStages = useMemo(() => {
    const base =
      executedStageCount !== null ? activeStages.slice(0, executedStageCount) : activeStages;
    return base.map((st, idx) =>
      actualStageDurations[idx] !== undefined
        ? { ...st, durationSec: actualStageDurations[idx] }
        : st
    );
  }, [activeStages, actualStageDurations, executedStageCount]);

  const effectiveTotalDurationSec = useMemo(
    () => chartStages.reduce((sum, s) => sum + s.durationSec, 0),
    [chartStages]
  );

  // Dispatch load command for a given stage
  const dispatchStageLoad = useCallback((stage: ProtocolStage) => {
    const mgr = managerRef.current;
    if (!mgr) return;
    const weightKg = subjectRef.current.weightKg;
    const factorPct = stage.bwFactorPct ?? resistanceFactorRef.current;
    const load = calculateWingateLoad(weightKg, factorPct);

    if (stage.loadMode === 'unloaded') {
      activeStageTargetTorqueNmRef.current = 0;
      mgr
        .applyTargetLoad({
          mode: 'unloaded',
          torqueNm: 2.0,
          monarkKp: 0.2,
          targetWatts: 0,
          stageType: stage.type,
          subjectWeightKg: weightKg,
        })
        .catch(() => {});
    } else if (stage.loadMode === 'fixed-watts') {
      activeStageTargetTorqueNmRef.current = 0;
      mgr
        .applyTargetLoad({
          mode: 'watts',
          torqueNm: 10,
          monarkKp: 1,
          targetWatts: stage.targetWatts,
          stageType: stage.type,
          subjectWeightKg: weightKg,
        })
        .catch(() => {});
    } else if (stage.loadMode === 'fixed-torque') {
      const directTorqueNm = Math.max(5, Math.min(160, stage.targetTorqueNm ?? load.crankTorqueNm));
      const directKp = torqueNmToMonarkKp(directTorqueNm);
      activeStageTargetTorqueNmRef.current = directTorqueNm;
      mgr
        .applyTargetLoad({
          mode: 'torque',
          torqueNm: directTorqueNm,
          monarkKp: directKp,
          targetWatts: 0,
          stageType: stage.type,
          subjectWeightKg: weightKg,
        })
        .catch(() => {});
    } else {
      activeStageTargetTorqueNmRef.current = load.crankTorqueNm;
      mgr
        .applyTargetLoad({
          mode: 'torque',
          torqueNm: load.crankTorqueNm,
          monarkKp: load.monarkKp,
          targetWatts: 0,
          stageType: stage.type,
          subjectWeightKg: weightKg,
        })
        .catch(() => {});
    }
  }, []);

  // Finalize & save recorded session offline
  const finalizeTest = useCallback((completedNaturally: boolean) => {
    const now = performance.now();
    const curIdx = stageIdxRef.current;
    const stagesRefList = activeStagesRef.current;

    // Truncate the active stage (e.g. Cool-Down when Skip Phase or Stop & Save is pressed) to its actual elapsed time
    const updatedDurations: Record<number, number> = { ...actualStageDurationsRef.current };
    if (curIdx < stagesRefList.length && updatedDurations[curIdx] === undefined) {
      const actualCurSec = Math.max(0.1, Number(((now - stageStartMsRef.current) / 1000).toFixed(2)));
      updatedDurations[curIdx] = actualCurSec;
    }
    const finalStageCount = Math.min(stagesRefList.length, curIdx + 1);
    actualStageDurationsRef.current = updatedDurations;
    setActualStageDurations(updatedDurations);
    setExecutedStageCount(finalStageCount);

    setTestState('completed');
    managerRef.current?.setTestRunningState(false);

    // Drop bike back to light recovery load after test ends
    managerRef.current
      ?.applyTargetLoad({
        mode: 'watts',
        torqueNm: 8,
        monarkKp: 0.8,
        targetWatts: 65,
        stageType: 'cooldown',
        subjectWeightKg: subjectRef.current.weightKg,
      })
      .catch(() => {});

    if (completedNaturally) {
      labAudio.playTestComplete();
    }

    const finalSamples = [...samplesBufferRef.current];
    setRecordedSamples(finalSamples);

    if (finalSamples.length < 3) return;

    const stagesCopy = stagesRefList.slice(0, finalStageCount).map((s, idx) => ({
      ...s,
      durationSec: updatedDurations[idx] !== undefined ? updatedDurations[idx] : s.durationSec,
    }));
    const subjCopy = {
      ...subjectRef.current,
      ...(idOnlyModeRef.current ? { name: '' } : {}),
    };
    const factor = resistanceFactorRef.current;
    const load = calculateWingateLoad(subjCopy.weightKg, factor);
    const analysis = analyzeWingateSession(finalSamples, stagesCopy, subjCopy);

    // Close out any active hidden-tab duration before finalizing telemetry integrity QC
    if (tabHiddenStartedAtMsRef.current !== null) {
      tabHiddenDurationMsRef.current += Math.max(0, now - tabHiddenStartedAtMsRef.current);
      tabHiddenStartedAtMsRef.current = null;
    }

    const sprintSamples = finalSamples.filter((s) => s.stageType === 'sprint');
    const qcSourceSamples = sprintSamples.length > 0 ? sprintSamples : finalSamples;
    const totalSprintSamples = qcSourceSamples.length;
    const freshPacketCount = qcSourceSamples.filter((s) => s.isFreshPacket !== false).length;
    const freshPacketRatioPct =
      totalSprintSamples > 0
        ? Number(((freshPacketCount / totalSprintSamples) * 100).toFixed(1))
        : 100;
    const qcSpanSec =
      qcSourceSamples.length >= 2
        ? Math.max(
            0.2,
            qcSourceSamples[qcSourceSamples.length - 1].elapsedSec - qcSourceSamples[0].elapsedSec
          )
        : 0;
    const effectivePacketRateHz =
      qcSpanSec > 0 ? Number((freshPacketCount / qcSpanSec).toFixed(2)) : 0;
    const maxSampleAgeMs = qcSourceSamples.reduce(
      (max, s) => Math.max(max, s.packetAgeMs ?? 0),
      0
    );
    const maxPacketGapMs = Math.round(Math.max(maxSprintPacketGapMsRef.current, maxSampleAgeMs));

    const telemetryQc: TelemetryIntegrityQC = {
      totalSprintSamples,
      freshPacketCount,
      freshPacketRatioPct,
      effectivePacketRateHz,
      maxPacketGapMs,
      dropoutFlag: maxPacketGapMs >= 1200,
      tabHiddenDuringSprint: tabHiddenDuringSprintRef.current,
      tabHiddenCount: tabHiddenCountRef.current,
      tabHiddenDurationMs: Math.round(tabHiddenDurationMsRef.current),
      maxTimerJitterMs: Math.round(maxSprintJitterMsRef.current),
    };

    const isHiitRun = activeRunContextRef.current === 'training';
    const hc = hiitConfigRef.current;
    // Resolve effective target torque from the first sprint stage when using fixed-torque,
    // stage-overridden % BW, or fixed-watts intervals so QC & reports match actual prescribed load.
    const primarySprintStage = stagesCopy.find((s) => s.type === 'sprint');
    let effectiveTargetTorqueNm = load.crankTorqueNm;
    let effectiveMonarkKp = load.monarkKp;
    let effectiveBrakingForceN = load.brakingForceN;
    let effectiveFactorPct = factor;
    if (primarySprintStage) {
      if (primarySprintStage.loadMode === 'fixed-torque') {
        effectiveTargetTorqueNm = Math.max(
          5,
          Math.min(160, primarySprintStage.targetTorqueNm ?? load.crankTorqueNm)
        );
        effectiveMonarkKp = torqueNmToMonarkKp(effectiveTargetTorqueNm);
        effectiveBrakingForceN = effectiveMonarkKp * 9.80665;
      } else if (primarySprintStage.loadMode === 'fixed-watts') {
        effectiveTargetTorqueNm = 0;
        effectiveMonarkKp = 0;
        effectiveBrakingForceN = 0;
      } else if (
        primarySprintStage.loadMode === 'bw-factor' &&
        typeof primarySprintStage.bwFactorPct === 'number'
      ) {
        effectiveFactorPct = primarySprintStage.bwFactorPct;
        const stageLoad = calculateWingateLoad(subjCopy.weightKg, effectiveFactorPct);
        effectiveTargetTorqueNm = stageLoad.crankTorqueNm;
        effectiveMonarkKp = stageLoad.monarkKp;
        effectiveBrakingForceN = stageLoad.brakingForceN;
      }
    }

    const newSession: RecordedSession = {
      id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAtIso: new Date().toISOString(),
      protocolName: isHiitRun
        ? `HIIT Training · ${hc.effortCount}×${hc.effortDurationSec}s (${formatShortDuration(hc.restDurationSec)} rest)`
        : protocolModeRef.current === 'wingate-30s'
          ? 'Standard 30s Wingate (WAnT)'
          : `Custom Intervals (${stagesCopy.filter((s) => s.type === 'sprint').length || stagesCopy.length} stages)`,
      protocolMode: isHiitRun ? 'custom-intervals' : protocolModeRef.current,
      deviceType: activeDriverRef.current || 'simulator',
      deviceName: bikeNameRef.current || 'Ergometer',
      wahooControlMode:
        activeDriverRef.current === 'wahoo-ble'
          ? calibrationRef.current.wahooControlMode
          : undefined,
      subject: subjCopy,
      resistanceFactorPct: effectiveFactorPct,
      brakingForceN: Number(effectiveBrakingForceN.toFixed(2)),
      monarkKp: Number(effectiveMonarkKp.toFixed(3)),
      targetCrankTorqueNm: Number(effectiveTargetTorqueNm.toFixed(2)),
      stages: stagesCopy,
      samples: finalSamples,
      analysis,
      softwareVersion: SOFTWARE_VERSION,
      qcStamp: loadLabQcStamp(),
      deviceInfo: deviceInfoRef.current ? { ...deviceInfoRef.current } : undefined,
      telemetryQc,
    };

    setSessions((prev) => [newSession, ...prev]);
    setSelectedAnalysisId(newSession.id);

    if (autoExportCsvRef.current) {
      setTimeout(() => {
        exportSessionToCSV(newSession);
      }, 150);
    }

    trackEvent('sprint_completed', {
      protocol_mode: isHiitRun ? 'hiit' : protocolModeRef.current,
      device_type: newSession.deviceType,
      completed_naturally: completedNaturally,
      sprint_count: analysis.sprintBlocks.length,
    });
  }, []);

  // Track tab visibility / focus loss during active tests so researchers are alerted and trials are audited
  useEffect(() => {
    if (testState !== 'running') return;
    const handleVisibilityChange = () => {
      const now = performance.now();
      const curStage = activeStagesRef.current[stageIdxRef.current];
      if (document.hidden) {
        tabHiddenStartedAtMsRef.current = now;
        tabHiddenCountRef.current += 1;
        if (curStage?.type === 'sprint') {
          tabHiddenDuringSprintRef.current = true;
          setTabFocusWarning(
            'Browser tab was hidden or minimized during an active sprint. Clock remained Web Worker–backed, and this event has been logged in Telemetry Integrity QC.'
          );
        }
      } else if (tabHiddenStartedAtMsRef.current !== null) {
        const hiddenMs = Math.max(0, now - tabHiddenStartedAtMsRef.current);
        tabHiddenDurationMsRef.current += hiddenMs;
        tabHiddenStartedAtMsRef.current = null;
        if (curStage?.type === 'sprint' && hiddenMs > 0) {
          tabHiddenDuringSprintRef.current = true;
          setTabFocusWarning(
            `Browser tab lost visibility for ${(hiddenMs / 1000).toFixed(1)}s during the sprint. This event has been flagged in Telemetry Integrity QC.`
          );
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [testState]);

  // Main real-time protocol clock & sample capture loop (Web Worker–backed to prevent background throttling)
  useEffect(() => {
    if (testState !== 'running') return;
    lastTickPerfMsRef.current = performance.now();

    const stopTick = createPrecisionInterval(() => {
      const now = performance.now();
      const stages = activeStagesRef.current;
      const idx = stageIdxRef.current;
      const currentStage = stages[idx];
      if (!currentStage) {
        finalizeTest(true);
        return;
      }

      // Track clock jitter during sprints (expected tick = 50 ms)
      const tickDelta = now - lastTickPerfMsRef.current;
      lastTickPerfMsRef.current = now;
      if (currentStage.type === 'sprint') {
        const jitter = Math.max(0, tickDelta - 50);
        if (jitter > maxSprintJitterMsRef.current) {
          maxSprintJitterMsRef.current = jitter;
        }
        if (document.hidden) {
          tabHiddenDuringSprintRef.current = true;
        }
      }

      const totalElap = (now - testStartMsRef.current) / 1000;
      const stElap = (now - stageStartMsRef.current) / 1000;
      const remaining = currentStage.durationSec - stElap;

      setElapsedSec(totalElap);
      setStageElapsedSec(stElap);

      // Offline Audio Cues:
      // 1) Spin-up 3-2-1 countdown before load drop
      // 2) Sprint halfway double-chime (for sprints >= 20s)
      // 3) Sprint final 5-4-3-2-1 countdown beeps
      const nextStage = stages[idx + 1];
      const ceilRem = Math.ceil(remaining);
      if (currentStage.type === 'sprint') {
        if (
          currentStage.durationSec >= 20 &&
          stElap >= currentStage.durationSec / 2 &&
          halfwayBeepStageRef.current !== idx
        ) {
          halfwayBeepStageRef.current = idx;
          labAudio.playHalfwayCue();
        }
        if (ceilRem >= 1 && ceilRem <= 5 && ceilRem !== lastCountdownBeepSecRef.current) {
          lastCountdownBeepSecRef.current = ceilRem;
          labAudio.playCountdownBeep(ceilRem <= 2);
        }
      } else if (nextStage && (nextStage.type === 'sprint' || nextStage.type === 'spinup')) {
        if (ceilRem >= 1 && ceilRem <= 3 && ceilRem !== lastCountdownBeepSecRef.current) {
          lastCountdownBeepSecRef.current = ceilRem;
          labAudio.playCountdownBeep(ceilRem === 1);
        }
      }

      // Capture telemetry sample at configured Hz
      const samplePeriodMs = 1000 / Math.max(1, calibrationRef.current.sampleRateHz);
      if (now - lastSampleMsRef.current >= samplePeriodMs) {
        lastSampleMsRef.current = now;
        const r = liveReadingRef.current;
        const currentSeq = r.bikePacketSeq ?? 0;
        const isFreshPacket =
          lastRecordedBikeSeqRef.current < 0
            ? true
            : currentSeq !== lastRecordedBikeSeqRef.current;
        lastRecordedBikeSeqRef.current = currentSeq;

        const packetAgeMs =
          r.lastBikePacketMs && r.lastBikePacketMs > 0
            ? Math.max(0, Math.round(now - r.lastBikePacketMs))
            : 0;

        if (currentStage.type === 'sprint') {
          if (isFreshPacket && r.lastBikePacketMs && r.lastBikePacketMs > 0) {
            if (lastSprintPacketArrivalMsRef.current > 0) {
              const gap = r.lastBikePacketMs - lastSprintPacketArrivalMsRef.current;
              if (gap > maxSprintPacketGapMsRef.current) {
                maxSprintPacketGapMsRef.current = gap;
              }
            }
            lastSprintPacketArrivalMsRef.current = r.lastBikePacketMs;
          } else if (packetAgeMs > maxSprintPacketGapMsRef.current) {
            maxSprintPacketGapMsRef.current = packetAgeMs;
          }
        } else {
          lastSprintPacketArrivalMsRef.current = 0;
        }

        const sample: TelemetrySample = {
          timestampMs: Math.round(now - testStartMsRef.current),
          elapsedSec: Number(totalElap.toFixed(3)),
          powerW: r.powerW,
          cadenceRpm: r.cadenceRpm,
          heartRateBpm: r.heartRateBpm,
          torqueNm: r.torqueNm,
          ...(activeStageTargetTorqueNmRef.current > 0
            ? { targetTorqueNm: Number(activeStageTargetTorqueNmRef.current.toFixed(2)) }
            : {}),
          ...(r.commandedWatts !== undefined ? { commandedWatts: r.commandedWatts } : {}),
          resistancePct: r.resistancePct,
          stageIndex: idx,
          stageType: currentStage.type,
          stageElapsedSec: Number(stElap.toFixed(3)),
          isFreshPacket,
          packetAgeMs,
        };
        samplesBufferRef.current.push(sample);
        setRecordedSamples([...samplesBufferRef.current]);
      }

      // Advance to next stage when duration reached
      if (stElap >= currentStage.durationSec) {
        const nextIdx = idx + 1;
        lastCountdownBeepSecRef.current = -1;
        const nextDurations = {
          ...actualStageDurationsRef.current,
          [idx]: Number(stElap.toFixed(2)),
        };
        actualStageDurationsRef.current = nextDurations;
        setActualStageDurations(nextDurations);

        if (nextIdx >= stages.length) {
          finalizeTest(true);
        } else {
          stageIdxRef.current = nextIdx;
          stageStartMsRef.current = now;
          setCurrentStageIdx(nextIdx);
          setStageElapsedSec(0);
          const nextSt = stages[nextIdx];
          if (nextSt.type === 'sprint') {
            labAudio.playLoadDropGo();
          } else {
            labAudio.playStageTransition();
          }
          dispatchStageLoad(nextSt);
        }
      }
    }, 50);

    return () => stopTick();
  }, [testState, dispatchStageLoad, finalizeTest]);

  const beginTestExecution = useCallback(
    (contextOverride?: 'console' | 'training') => {
      const targetContext = contextOverride ?? activeRunContextRef.current;
      const stagesToRun = targetContext === 'training' ? hiitStages : consoleStages;
      if (stagesToRun.length === 0) return;

      labAudio.unlock();
      activeRunContextRef.current = targetContext;
      setActiveRunContext(targetContext);
      activeStagesRef.current = stagesToRun;

      const now = performance.now();
      testStartMsRef.current = now;
      stageStartMsRef.current = now;
      lastSampleMsRef.current = 0;
      lastCountdownBeepSecRef.current = -1;
      halfwayBeepStageRef.current = -1;
      stageIdxRef.current = 0;
      samplesBufferRef.current = [];
      actualStageDurationsRef.current = {};
      lastRecordedBikeSeqRef.current = -1;
      lastSprintPacketArrivalMsRef.current = 0;
      maxSprintPacketGapMsRef.current = 0;
      lastTickPerfMsRef.current = now;
      maxSprintJitterMsRef.current = 0;
      tabHiddenDuringSprintRef.current = false;
      tabHiddenCountRef.current = 0;
      tabHiddenDurationMsRef.current = 0;
      tabHiddenStartedAtMsRef.current = null;
      setTabFocusWarning(null);

      setCurrentStageIdx(0);
      setElapsedSec(0);
      setStageElapsedSec(0);
      setRecordedSamples([]);
      setActualStageDurations({});
      setExecutedStageCount(null);
      setTestState('running');

      managerRef.current?.setTestRunningState(true);
      dispatchStageLoad(stagesToRun[0]);
      if (stagesToRun[0].type === 'sprint') {
        labAudio.playLoadDropGo();
      } else {
        labAudio.playStageTransition();
      }
    },
    [hiitStages, consoleStages, dispatchStageLoad]
  );

  const validateRequiredBeforeStart = useCallback((): boolean => {
    if (missingRequiredFields.length > 0) {
      setProfileCollapsed(false);
      setStartValidationError(
        `Enter required fields before starting: ${missingRequiredFields.join(', ')}.`
      );
      return false;
    }
    setStartValidationError(null);
    return true;
  }, [missingRequiredFields]);

  const handleStartTestClick = useCallback(() => {
    if (!validateRequiredBeforeStart()) return;
    labAudio.unlock();
    if (bikeState !== 'connected') {
      setNeedsHardwarePrompt(true);
      return;
    }
    beginTestExecution('console');
  }, [validateRequiredBeforeStart, bikeState, beginTestExecution]);

  const handleStartTrainingClick = useCallback(() => {
    if (!validateRequiredBeforeStart()) return;
    labAudio.unlock();
    if (bikeState !== 'connected') {
      setNeedsHardwarePrompt(true);
      return;
    }
    beginTestExecution('training');
  }, [validateRequiredBeforeStart, bikeState, beginTestExecution]);

  const handleLaunchSimAndStart = async (contextOverride: 'console' | 'training' = 'console') => {
    if (!validateRequiredBeforeStart()) return;
    if (idOnlyModeRef.current) {
      setSubject((p) => (p.name ? { ...p, name: '' } : p));
    }
    labAudio.unlock();
    await managerRef.current?.connectSimulator();
    setNeedsHardwarePrompt(false);
    setTimeout(() => beginTestExecution(contextOverride), 120);
  };

  const handleSkipStage = useCallback(() => {
    if (testState !== 'running') return;
    const now = performance.now();
    const curIdx = stageIdxRef.current;
    const actualCurSec = Math.max(0.1, Number(((now - stageStartMsRef.current) / 1000).toFixed(2)));
    const nextDurations = {
      ...actualStageDurationsRef.current,
      [curIdx]: actualCurSec,
    };
    actualStageDurationsRef.current = nextDurations;
    setActualStageDurations(nextDurations);

    const nextIdx = curIdx + 1;
    lastCountdownBeepSecRef.current = -1;
    halfwayBeepStageRef.current = -1;

    // If skipping Cool-Down or the final stage, truncate Cool-Down at the exact elapsed time and finish cleanly
    if (nextIdx >= activeStages.length) {
      finalizeTest(true);
    } else {
      stageIdxRef.current = nextIdx;
      stageStartMsRef.current = now;
      setCurrentStageIdx(nextIdx);
      setStageElapsedSec(0);
      const nextSt = activeStages[nextIdx];
      if (nextSt.type === 'sprint') {
        labAudio.playLoadDropGo();
      } else {
        labAudio.playStageTransition();
      }
      dispatchStageLoad(nextSt);
    }
  }, [testState, activeStages, finalizeTest, dispatchStageLoad]);

  const handleToggleAudio = useCallback(() => {
    setAudioEnabled((prev) => {
      const next = !prev;
      labAudio.setEnabled(next);
      if (next) {
        labAudio.unlock();
        labAudio.playConfirmationChime();
      }
      return next;
    });
  }, []);

  // Keyboard shortcuts for hands-free lab test administration:
  // Space = Start Test (when idle on Console/HUD) or Skip Phase (when running)
  // F = Toggle Full-Screen Athlete HUD
  // M = Mute / Unmute Audio Cues
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (hardwareModalOpen || torqueVerifyOpen) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (e.code === 'Space') {
        if (testState === 'running') {
          e.preventDefault();
          handleSkipStage();
        } else if (view === 'training') {
          e.preventDefault();
          handleStartTrainingClick();
        } else if (view === 'console' || athleteHudOpen) {
          e.preventDefault();
          if (activeRunContextRef.current === 'training') {
            handleStartTrainingClick();
          } else {
            handleStartTestClick();
          }
        }
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        setAthleteHudOpen((open) => !open);
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleAudio();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hardwareModalOpen,
    torqueVerifyOpen,
    testState,
    view,
    athleteHudOpen,
    handleSkipStage,
    handleStartTestClick,
    handleStartTrainingClick,
    handleToggleAudio,
  ]);

  const handleResetConsole = () => {
    if (testState === 'running') {
      finalizeTest(false);
    }
    setTestState('idle');
    setCurrentStageIdx(0);
    setElapsedSec(0);
    setStageElapsedSec(0);
    samplesBufferRef.current = [];
    actualStageDurationsRef.current = {};
    setActualStageDurations({});
    setExecutedStageCount(null);
    setRecordedSamples([]);
  };

  const handleAddCustomFactor = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(newFactorInput);
    if (Number.isNaN(val) || val < 1.0 || val > 15.0) return;
    const rounded = Number(val.toFixed(2));
    setResistanceFactorPct(rounded);
    if (rounded !== 7.5 && rounded !== 9.0 && !customFactors.includes(rounded)) {
      setCustomFactors((prev) => [...prev, rounded].sort((a, b) => a - b));
    }
    setNewFactorInput('');
    setShowCustomFactorInput(false);
  };

  const handleWeightInputChange = (raw: string) => {
    setWeightInputText(raw);
    setBodyMassNeedsConfirm(false);
    const trimmed = raw.trim();
    if (trimmed === '') {
      setSubject((prev) => ({ ...prev, weightKg: 0 }));
      return;
    }
    const num = parseFloat(trimmed);
    if (Number.isNaN(num) || num <= 0) {
      setSubject((prev) => ({ ...prev, weightKg: 0 }));
      return;
    }
    const weightKg = subject.weightUnit === 'kg' ? num : lbsToKg(num);
    if (weightKg < 25 || weightKg > 220) {
      setSubject((prev) => ({ ...prev, weightKg: 0 }));
      return;
    }
    setSubject((prev) => ({
      ...prev,
      weightKg: Number(weightKg.toFixed(2)),
    }));
  };

  const handleSwitchWeightUnit = (nextUnit: 'kg' | 'lbs') => {
    setSubject((p) => {
      if (p.weightUnit === nextUnit) return p;
      if (p.weightKg >= 25) {
        setWeightInputText(
          nextUnit === 'lbs' ? String(kgToLbs(p.weightKg)) : String(Number(p.weightKg.toFixed(1)))
        );
      }
      return { ...p, weightUnit: nextUnit };
    });
  };

  const handleToggleIdOnlyMode = (enabled: boolean) => {
    if (testState === 'running') return;
    setIdOnlyMode(enabled);
    if (enabled) {
      setSubject((p) => ({ ...p, name: '' }));
    }
  };

  const activeStage = activeStages[currentStageIdx] || activeStages[0];
  const stageRemainingSec = Math.max(0, (activeStage?.durationSec || 0) - stageElapsedSec);
  const futureStagesDurationSec = useMemo(
    () =>
      activeStages
        .slice(currentStageIdx + 1)
        .reduce((sum, st) => sum + st.durationSec, 0),
    [activeStages, currentStageIdx]
  );
  const totalRemainingSec =
    testState === 'running'
      ? Math.max(0, stageRemainingSec + futureStagesDurationSec)
      : testState === 'completed'
        ? 0
        : totalPlannedDurationSec;
  const nextStage = activeStages[currentStageIdx + 1];
  const isSpinUpActive = testState === 'running' && activeStage?.type === 'spinup';
  const isSprintActive = testState === 'running' && activeStage?.type === 'sprint';
  const imminentLoadDrop =
    testState === 'running' &&
    nextStage?.type === 'sprint' &&
    stageRemainingSec <= 3.5;

  // Live session quick metrics (including live Fatigue Index calculation) for the console tray
  const liveStats = useMemo(() => {
    if (recordedSamples.length === 0) {
      return { peakW: 0, meanW: 0, workKj: 0, peakRpm: 0, peakHr: 0, fatigueIndexPct: null as number | null };
    }
    let peakW = 0;
    let sumW = 0;
    let workJ = 0;
    let peakRpm = 0;
    let peakHr = 0;
    for (let i = 0; i < recordedSamples.length; i++) {
      const s = recordedSamples[i];
      if (s.powerW > peakW) peakW = s.powerW;
      sumW += s.powerW;
      if (s.cadenceRpm > peakRpm) peakRpm = s.cadenceRpm;
      if (s.heartRateBpm > peakHr) peakHr = s.heartRateBpm;
      if (i > 0) {
        const dt = Math.max(0, s.elapsedSec - recordedSamples[i - 1].elapsedSec);
        workJ += ((s.powerW + recordedSamples[i - 1].powerW) / 2) * dt;
      }
    }

    // Compute live Wingate Fatigue Index from sprint samples (falls back to all samples if no sprint stage)
    const sprintOnly = recordedSamples.filter((s) => s.stageType === 'sprint');
    const fiSource = sprintOnly.length >= 2 ? sprintOnly : recordedSamples;
    let fatigueIndexPct: number | null = null;
    if (fiSource.length >= 2) {
      const span = fiSource[fiSource.length - 1].elapsedSec - fiSource[0].elapsedSec;
      if (span >= 5.5) {
        // Bar-Or 5s rolling Fatigue Index once >= 5.5s of sprint data exists
        let peak5s = 0;
        let peak5sStart = fiSource[0].elapsedSec;
        const wins: Array<{ wStart: number; avg: number }> = [];
        for (let i = 0; i < fiSource.length; i++) {
          const wStart = fiSource[i].elapsedSec;
          const wEnd = wStart + 5.0;
          if (wEnd > fiSource[fiSource.length - 1].elapsedSec + 0.2) break;
          let ws = 0;
          let wc = 0;
          for (let j = i; j < fiSource.length && fiSource[j].elapsedSec <= wEnd; j++) {
            ws += fiSource[j].powerW;
            wc++;
          }
          if (wc > 0) {
            const avg = ws / wc;
            wins.push({ wStart, avg });
            if (avg > peak5s) {
              peak5s = avg;
              peak5sStart = wStart;
            }
          }
        }
        let min5s = peak5s;
        for (const w of wins) {
          if (w.wStart >= peak5sStart && w.avg < min5s) min5s = w.avg;
        }
        if (peak5s > 0) {
          fatigueIndexPct = Number(Math.max(0, ((peak5s - min5s) / peak5s) * 100).toFixed(1));
        }
      } else {
        // Early-sprint instantaneous post-peak Fatigue Index
        let spPeak = 0;
        let spPeakIdx = 0;
        for (let i = 0; i < fiSource.length; i++) {
          if (fiSource[i].powerW > spPeak) {
            spPeak = fiSource[i].powerW;
            spPeakIdx = i;
          }
        }
        let spMin = spPeak;
        for (let i = spPeakIdx; i < fiSource.length; i++) {
          if (fiSource[i].powerW < spMin) spMin = fiSource[i].powerW;
        }
        if (spPeak > 0 && spPeakIdx < fiSource.length - 1) {
          fatigueIndexPct = Number(Math.max(0, ((spPeak - spMin) / spPeak) * 100).toFixed(1));
        }
      }
    }

    return {
      peakW: Math.round(peakW),
      meanW: Math.round(sumW / recordedSamples.length),
      workKj: Number((workJ / 1000).toFixed(2)),
      peakRpm: Math.round(peakRpm),
      peakHr: Math.round(peakHr),
      fatigueIndexPct,
    };
  }, [recordedSamples]);

  const analyzedSession = useMemo(() => {
    if (selectedAnalysisId) {
      const found = sessions.find((s) => s.id === selectedAnalysisId);
      if (found) return found;
    }
    return sessions[0] || null;
  }, [sessions, selectedAnalysisId]);

  const latestCompletedSession = sessions[0] || null;

  // Dual-Monitor Athlete HUD BroadcastChannel sync (streams live telemetry to ?hud=1 window while Console stays active)
  const hudChannelRef = useRef<BroadcastChannel | null>(null);
  const hudPayloadRef = useRef<HudSyncPayload | null>(null);
  const lastHudSnapshotSavedMsRef = useRef<number>(0);

  const hudPayload = useMemo<HudSyncPayload>(
    () => ({
      testState,
      activeStage,
      activeStageIndex: currentStageIdx,
      totalStages: activeStages.length,
      stageRemainingSec,
      totalRemainingSec,
      liveReading,
      subject,
      resistanceFactorPct,
      livePeakW: liveStats.peakW,
      liveMeanW: liveStats.meanW,
      liveFatigueIndexPct: liveStats.fatigueIndexPct ?? 0,
      audioEnabled,
      wakeLockActive,
      targetMaintainPowerW: activeRunContext === 'training' ? hiitTracker.targetPowerW : null,
      targetMaintainLabel: activeRunContext === 'training' ? hiitTracker.targetLabel : undefined,
      effort1PeakW: activeRunContext === 'training' ? hiitTracker.effort1PeakW : undefined,
      labName: labBranding.labName,
      showGuelphCrest: labBranding.showGuelphCrest,
      labLogoSrc: getActiveLabLogoSrc(labBranding) ?? undefined,
      blindedMode: blindedHud,
      sentAtMs: Date.now(),
    }),
    [
      testState,
      activeStage,
      currentStageIdx,
      activeStages.length,
      stageRemainingSec,
      totalRemainingSec,
      liveReading,
      subject,
      resistanceFactorPct,
      liveStats.peakW,
      liveStats.meanW,
      liveStats.fatigueIndexPct,
      audioEnabled,
      wakeLockActive,
      activeRunContext,
      hiitTracker.targetPowerW,
      hiitTracker.targetLabel,
      hiitTracker.effort1PeakW,
      labBranding,
      blindedHud,
    ]
  );
  hudPayloadRef.current = hudPayload;

  // Deduplicated list of returning participants from local session archive for repeat-visit autofill
  const returningParticipants = useMemo(() => {
    const map = new Map<
      string,
      { key: string; subject: SubjectProfile; visitCount: number; lastDateIso: string }
    >();
    for (const sess of sessions) {
      const idPart = (sess.subject.subjectId || '').trim().toLowerCase();
      const namePart = (sess.subject.name || '').trim().toLowerCase();
      const key = idPart || namePart;
      if (!key) continue;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          subject: sess.subject,
          visitCount: 1,
          lastDateIso: sess.createdAtIso,
        });
      } else {
        existing.visitCount += 1;
        if (sess.createdAtIso > existing.lastDateIso) {
          existing.subject = sess.subject;
          existing.lastDateIso = sess.createdAtIso;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastDateIso.localeCompare(a.lastDateIso));
  }, [sessions]);

  const handleLoadReturningParticipant = useCallback(
    (participantKey: string) => {
      if (!participantKey) return;
      const stripName = idOnlyModeRef.current;
      if (participantKey.startsWith('roster:')) {
        const rosterMatch = rosterParticipants.find((p) => p.key === participantKey);
        if (!rosterMatch) return;
        const r = rosterMatch.subject;
        const nextUnit = r.weightUnit || subjectRef.current.weightUnit;
        setSubject((curr) => ({
          ...curr,
          name: stripName ? '' : r.name,
          subjectId: r.subjectId,
          weightKg: r.weightKg,
          weightUnit: nextUnit,
          crankLengthMm: r.crankLengthMm || 172.5,
          seatHeightCm: r.seatHeightCm ?? null,
          sex: r.sex ?? '',
          ageYears: r.ageYears ?? null,
          notes: r.notes || '',
          rpeBorg: null,
          lactatePostMmol: null,
        }));
        setWeightInputText(
          r.weightKg >= 25
            ? nextUnit === 'lbs'
              ? String(kgToLbs(r.weightKg))
              : String(Number(r.weightKg.toFixed(1)))
            : ''
        );
        setBodyMassNeedsConfirm(false);
        setLoadedReturningNotice(
          `Loaded ${r.subjectId || (stripName ? 'participant' : r.name)} (${r.weightKg.toFixed(1)} kg) from imported CSV roster.`
        );
        return;
      }
      const match = returningParticipants.find((p) => p.key === participantKey);
      if (!match) return;
      const prev = match.subject;
      const nextUnit = prev.weightUnit || subjectRef.current.weightUnit;
      setSubject((curr) => ({
        ...curr,
        name: stripName ? '' : prev.name,
        subjectId: prev.subjectId,
        weightKg: prev.weightKg,
        weightUnit: nextUnit,
        crankLengthMm: prev.crankLengthMm || 172.5,
        seatHeightCm: prev.seatHeightCm ?? null,
        sex: prev.sex ?? '',
        ageYears: prev.ageYears ?? null,
        virtualGear: prev.virtualGear ?? '',
        researcherInitials: prev.researcherInitials ?? curr.researcherInitials,
        notes: '',
        rpeBorg: null,
        lactatePostMmol: null,
      }));
      setWeightInputText(
        prev.weightKg >= 25
          ? nextUnit === 'lbs'
            ? String(kgToLbs(prev.weightKg))
            : String(Number(prev.weightKg.toFixed(1)))
          : ''
      );
      setBodyMassNeedsConfirm(prev.weightKg >= 25);
      setLoadedReturningNotice(
        `Loaded ID, sex, age & bike fit from ${match.visitCount} prior visit${match.visitCount === 1 ? '' : 's'} — confirm today's body mass.`
      );
    },
    [returningParticipants, rosterParticipants]
  );

  const handleImportRosterFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawParsed = parseParticipantRosterCSV(String(reader.result || ''));
        const parsed = idOnlyModeRef.current
          ? rawParsed.map((p) => ({ ...p, subject: { ...p.subject, name: '' } }))
          : rawParsed;
        setRosterParticipants(parsed);
        saveStoredRoster(parsed);
        setLoadedReturningNotice(
          `Imported ${parsed.length} participant${parsed.length === 1 ? '' : 's'} into the dropdown — select any athlete to autofill.`
        );
      } catch (err) {
        setLoadedReturningNotice(
          err instanceof Error ? err.message : 'Could not parse participant CSV file.'
        );
      }
    };
    reader.readAsText(file);
  }, []);

  const handleClearRoster = useCallback(() => {
    setRosterParticipants([]);
    saveStoredRoster([]);
    setLoadedReturningNotice(null);
  }, []);

  const handleLoadSampleSession = useCallback(() => {
    const sample = createSampleWingateSession(idOnlyModeRef.current);
    setSessions((prev) => {
      const existingIdx = prev.findIndex((s) => s.id === sample.id);
      if (existingIdx !== -1) {
        if (idOnlyModeRef.current && prev[existingIdx].subject.name) {
          return prev.map((s) =>
            s.id === sample.id ? { ...s, subject: { ...s.subject, name: '' } } : s
          );
        }
        return prev;
      }
      return [sample, ...prev];
    });
    setSelectedAnalysisId(sample.id);
    setView('analysis');
  }, []);

  const handleToggleBlindedHud = useCallback(() => {
    setBlindedHud((prev) => !prev);
  }, []);

  const handleStartVerificationLoad = useCallback(
    (targetTorqueNm: number, monarkKp: number) => {
      managerRef.current?.setCalibrationVerificationMode(true);
      managerRef.current
        ?.applyTargetLoad({
          mode: 'torque',
          torqueNm: targetTorqueNm,
          monarkKp,
          targetWatts: 0,
          stageType: 'warmup',
          subjectWeightKg: subject.weightKg,
        })
        .catch(() => {});
    },
    [subject.weightKg]
  );

  const handleSetVerificationErgWatts = useCallback(
    (watts: number) => {
      managerRef.current?.setCalibrationVerificationMode(true);
      managerRef.current
        ?.applyTargetLoad({
          mode: 'watts',
          torqueNm: 0,
          monarkKp: 0,
          targetWatts: watts,
          stageType: 'warmup',
          subjectWeightKg: subject.weightKg,
        })
        .catch(() => {});
    },
    [subject.weightKg]
  );

  const handleStopVerificationLoad = useCallback(() => {
    managerRef.current?.setCalibrationVerificationMode(false);
    managerRef.current
      ?.applyTargetLoad({
        mode: 'unloaded',
        torqueNm: 2.0,
        monarkKp: 0.2,
        targetWatts: 0,
        stageType: 'cooldown',
        subjectWeightKg: subject.weightKg,
      })
      .catch(() => {});
  }, [subject.weightKg]);

  const handleApplyCalibratedGain = useCallback(
    (newGain: number, summary: TorqueVerificationSummary) => {
      setCalibration((prev) => ({
        ...prev,
        wahooResistanceGainPctPerNm: newGain,
      }));
      setLastVerification(summary);
    },
    []
  );

  const handleConnectSimulator = useCallback(() => {
    managerRef.current?.connectSimulator();
  }, []);

  const handleOpenHardwareFromVerify = useCallback(() => {
    setHardwareModalOpen(true);
  }, []);

  const handleImportProtocol = useCallback((payload: ImportedProtocolPayload) => {
    setProtocolMode(payload.mode);
    if (payload.mode === 'wingate-30s') {
      setWingateStages(payload.stages.map((s) => ({ ...s })));
    } else {
      setCustomStages(payload.stages.map((s) => ({ ...s })));
      setCustomTemplates((prev) => {
        const alreadyExists = prev.some(
          (t) => t.name.toLowerCase() === payload.name.toLowerCase()
        );
        if (alreadyExists) return prev;
        const nextTpl: ProtocolTemplate = {
          id: `tpl-imp-${Date.now()}`,
          name: payload.name,
          description: payload.description,
          mode: 'custom-intervals',
          stages: payload.stages.map((s) => ({ ...s })),
        };
        return [nextTpl, ...prev];
      });
    }
    setResistanceFactorPct(payload.resistanceFactorPct);
    if (payload.resistanceFactorPct !== 7.5 && payload.resistanceFactorPct !== 9.0) {
      setCustomFactors((prev) =>
        prev.includes(payload.resistanceFactorPct)
          ? prev
          : [...prev, payload.resistanceFactorPct].sort((a, b) => a - b)
      );
    }
    setBlindedHud(payload.blindedHud);
  }, []);

  const hudStartHandler =
    activeRunContext === 'training' ? handleStartTrainingClick : handleStartTestClick;

  const hudHandlersRef = useRef({
    start: hudStartHandler,
    skip: handleSkipStage,
    stop: () => finalizeTest(false),
    toggleAudio: handleToggleAudio,
    toggleBlinded: handleToggleBlindedHud,
  });
  hudHandlersRef.current = {
    start: hudStartHandler,
    skip: handleSkipStage,
    stop: () => finalizeTest(false),
    toggleAudio: handleToggleAudio,
    toggleBlinded: handleToggleBlindedHud,
  };

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(HUD_BROADCAST_CHANNEL);
    hudChannelRef.current = channel;

    channel.onmessage = (event: MessageEvent<HudBroadcastMessage>) => {
      const msg = event.data;
      if (msg?.type === 'hello' && hudPayloadRef.current) {
        const freshPayload = { ...hudPayloadRef.current, sentAtMs: Date.now() };
        channel.postMessage({ type: 'state', payload: freshPayload } satisfies HudBroadcastMessage);
      } else if (msg?.type === 'command') {
        if (msg.action === 'start') hudHandlersRef.current.start();
        else if (msg.action === 'skip') hudHandlersRef.current.skip();
        else if (msg.action === 'stop') hudHandlersRef.current.stop();
        else if (msg.action === 'toggle-audio') hudHandlersRef.current.toggleAudio();
        else if (msg.action === 'toggle-blinded') hudHandlersRef.current.toggleBlinded();
      }
    };

    return () => {
      channel.close();
      hudChannelRef.current = null;
    };
  }, []);

  // Push every telemetry/stage update immediately over BroadcastChannel + periodic snapshot to localStorage
  useEffect(() => {
    const payloadWithTime: HudSyncPayload = { ...hudPayload, sentAtMs: Date.now() };
    hudChannelRef.current?.postMessage({
      type: 'state',
      payload: payloadWithTime,
    } satisfies HudBroadcastMessage);

    const now = Date.now();
    if (now - lastHudSnapshotSavedMsRef.current >= 400) {
      lastHudSnapshotSavedMsRef.current = now;
      saveHudSnapshot(payloadWithTime);
    }
  }, [hudPayload]);

  const trainerGuidance = useMemo(
    () =>
      getTrainerSmoothingGuidance({
        connected: bikeState === 'connected',
        bikeName,
        activeDriver,
        deviceInfo,
      }),
    [bikeState, bikeName, activeDriver, deviceInfo]
  );

  const trainerAckKey = buildTrainerAckKey(bikeName, trainerGuidance.brandId);
  const trainerSetupAcked = useMemo(
    () => isTrainerSetupAcknowledged(trainerAckKey),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trainerAckKey, trainerSetupAckTick]
  );

  const showFirstConnectTrainerTip =
    bikeState === 'connected' &&
    activeDriver === 'wahoo-ble' &&
    trainerGuidance.requiresSmoothingCheck &&
    trainerGuidance.steps.length > 0 &&
    !trainerSetupAcked &&
    testState !== 'running' &&
    !(smoothingStatus.state === 'suspected' && !smoothingAlertDismissed);

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 dark:bg-[#0B0B0E] text-neutral-900 dark:text-neutral-100 transition-colors">
      {/* TOP BAR CONTRACT: Strictly 3 zones (Wordmark — 4 Nav Links — 1 Primary Action) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 h-14 bg-white/95 dark:bg-[#0B0B0E]/95 backdrop-blur-xs border-b border-neutral-200 dark:border-neutral-800">
        {/* Zone 1: Single-line Neutral Brand Wordmark */}
        <button
          type="button"
          onClick={() => setView('console')}
          title="WingateLab — Developed at the Human Performance & Health Research Laboratory, University of Guelph"
          className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="w-7 h-7 rounded-md bg-neutral-900 dark:bg-neutral-100/10 border border-neutral-800 dark:border-neutral-700/80 flex items-center justify-center shrink-0">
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
          </span>
          <span>
            Wingate<span className="text-[#9B1B2B] dark:text-[#E64559]">Lab</span>
          </span>
        </button>

        {/* Zone 2: Primary Testing Nav + Visually Separated HIIT Training Tab */}
        <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
          {(
            [
              { id: 'console', label: 'Console' },
              { id: 'protocols', label: 'Protocols' },
              { id: 'analysis', label: 'Analysis' },
              { id: 'sessions', label: 'Sessions' },
            ] as Array<{ id: WorkspaceView; label: string }>
          ).map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  active
                    ? 'border-[#9B1B2B] dark:border-[#E64559] text-neutral-900 dark:text-white font-semibold'
                    : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          <span
            className="h-4 w-px bg-neutral-300 dark:bg-neutral-700 shrink-0"
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={() => setView('training')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              view === 'training'
                ? 'border-[#F5A623] text-neutral-900 dark:text-white font-semibold'
                : 'border-transparent text-amber-700 dark:text-[#F5A623] hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            HIIT Training
          </button>
        </nav>

        {/* Zone 3: Hardware Connection Actions (Bike + Reconnect + HR) */}
        <div className="flex items-center gap-2 shrink-0">
          {bikeState === 'disconnected' && reconnectableBikeName && (
            <button
              type="button"
              onClick={() => managerRef.current?.reconnectLastBluetoothBike()}
              title={`One-click reconnect to ${reconnectableBikeName} without opening the Bluetooth picker`}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-amber-500/15 border border-amber-500/45 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reconnect
            </button>
          )}
          <button
            type="button"
            onClick={() => setHardwareModalOpen(true)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              bikeState === 'connected'
                ? 'bg-[#9B1B2B] hover:bg-[#B41F32] text-white'
                : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:opacity-90'
            }`}
          >
            <Bluetooth className="w-3.5 h-3.5" />
            {bikeState === 'connected' ? truncateLabel(bikeName, 16) : 'Connect Bike'}
          </button>

          <button
            type="button"
            disabled={hrState === 'connecting'}
            onClick={() => {
              if (hrState === 'connected') {
                setHardwareModalOpen(true);
              } else {
                managerRef.current?.connectHeartRateMonitor();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              hrState === 'connected'
                ? 'bg-rose-600/15 border-rose-500/50 text-rose-700 dark:text-rose-300 hover:bg-rose-600/25'
                : 'bg-white dark:bg-[#141418] border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-100 hover:border-rose-500/60 hover:text-rose-700 dark:hover:text-rose-400'
            }`}
            title={
              hrState === 'connected'
                ? `Connected to ${hrName} — click to manage sensors`
                : 'Pair a Bluetooth Heart Rate Monitor (Polar H10, Wahoo TICKR, Garmin HRM)'
            }
          >
            <Heart className={`w-3.5 h-3.5 ${hrState === 'connected' ? 'fill-current text-rose-500' : 'text-rose-500'}`} />
            {hrState === 'connecting'
              ? 'Scanning HR…'
              : hrState === 'connected'
                ? liveReading.heartRateBpm > 0
                  ? `${liveReading.heartRateBpm} BPM`
                  : truncateLabel(hrName, 12)
                : 'Connect HR'}
          </button>
        </div>
      </header>

      {/* Workspace Utility Strip (Hardware telemetry state, audio cues, theme toggle, offline PC PWA install) */}
      <div className="border-b border-neutral-200 dark:border-neutral-800/80 bg-neutral-100/80 dark:bg-[#101014] px-6 py-2 no-print">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono">
            <button
              type="button"
              onClick={() => setHardwareModalOpen(true)}
              className={`hover:underline whitespace-nowrap ${
                bikeState === 'connected'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {bikeState === 'connected'
                ? `● ${bikeName}`
                : '○ No Ergometer Connected'}
            </button>
            <span className="text-neutral-300 dark:text-neutral-700" aria-hidden="true">
              /
            </span>
            {hrState === 'connected' ? (
              <div className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 whitespace-nowrap font-semibold">
                  <Heart className="w-3 h-3 fill-current" />
                  {truncateLabel(hrName, 16)}
                  {liveReading.heartRateBpm > 0 ? ` · ${liveReading.heartRateBpm} BPM` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => managerRef.current?.disconnectHr()}
                  className="px-1.5 py-0.5 text-[10px] font-sans rounded border border-neutral-300 dark:border-neutral-700 text-neutral-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                  title="Disconnect Bluetooth Heart Rate Monitor"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={hrState === 'connecting'}
                onClick={() => managerRef.current?.connectHeartRateMonitor()}
                className="text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:underline whitespace-nowrap disabled:opacity-50"
              >
                {hrState === 'connecting' ? '○ Scanning HR…' : '○ No HR Sensor Connected'}
              </button>
            )}
            {activeDriver === 'wahoo-ble' && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  /
                </span>
                <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Mode:{' '}
                  {calibration.wahooControlMode === 'dynamic-torque-erg'
                    ? 'Constant-Torque (τ×RPM)'
                    : calibration.wahooControlMode}
                </span>
                {smoothingStatus.state === 'suspected' && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      /
                    </span>
                    <button
                      type="button"
                      onClick={() => setSmoothingAlertDismissed(false)}
                      className="text-amber-700 dark:text-amber-400 font-semibold hover:underline whitespace-nowrap"
                      title={`${trainerGuidance.brandLabel} power smoothing appears active — click to view fix`}
                    >
                      ▲ Smoothing Suspected
                    </button>
                  </>
                )}
                {smoothingStatus.state === 'raw-confirmed' && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      /
                    </span>
                    <span
                      className="text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                      title={`Raw unsmoothed ERG power ripple detected (residual SD ${smoothingStatus.residualSdW} W)`}
                    >
                      Raw Power OK
                    </span>
                  </>
                )}
                {deviceInfo?.firmwareRevision && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      /
                    </span>
                    <span
                      className="text-neutral-600 dark:text-neutral-400 whitespace-nowrap"
                      title={[
                        deviceInfo.manufacturer,
                        deviceInfo.modelNumber,
                        `Firmware ${deviceInfo.firmwareRevision}`,
                        deviceInfo.hardwareRevision ? `Hardware ${deviceInfo.hardwareRevision}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    >
                      FW {deviceInfo.firmwareRevision}
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {wakeLockActive && (
              <span
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                title="Screen Wake Lock is active — PC display will not sleep"
              >
                <Sun className="w-3 h-3" />
                Awake
              </span>
            )}
            <PWAInstallButton />
            <button
              type="button"
              disabled={testState === 'running'}
              onClick={() => setTorqueVerifyOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap disabled:opacity-45"
              title="Run 20-second steady-state torque verification (60s QC option available)"
            >
              <Gauge className="w-3.5 h-3.5 text-[#9B1B2B] dark:text-[#E64559]" />
              Verify Torque
            </button>
            <button
              type="button"
              onClick={() => setAthleteHudOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
              title="Open Athlete HUD (Shortcut: F) — includes 2nd Monitor pop-out inside"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Athlete HUD
            </button>
            <button
              type="button"
              onClick={handleToggleBlindedHud}
              aria-pressed={blindedHud}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                blindedHud
                  ? 'border-sky-500/60 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                  : 'border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
              }`}
              title="Blinded Research Mode: hides live watts, cadence, torque, and HR on the Athlete HUD (1st or 2nd monitor) while recording normally"
            >
              {blindedHud ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {blindedHud ? 'HUD Blinded' : 'Blind HUD'}
            </button>
            <button
              type="button"
              onClick={() => setLabGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
              title="Open Operator Guide & Printable Lab SOP"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Guide
            </button>
            <button
              type="button"
              onClick={handleToggleAudio}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                audioEnabled
                  ? 'border-[#9B1B2B]/40 bg-[#9B1B2B]/10 text-[#9B1B2B] dark:text-[#E64559]'
                  : 'border-neutral-300 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
              }`}
              title="Toggle offline Web Audio cues (Shortcut: M)"
            >
              {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              Cues
            </button>
            <button
              type="button"
              onClick={() => setLargeText((v) => !v)}
              aria-pressed={largeText}
              className={`px-2 py-1.5 text-xs font-mono font-semibold rounded-md border transition-colors whitespace-nowrap ${
                largeText
                  ? 'border-[#9B1B2B]/50 bg-[#9B1B2B]/10 text-[#9B1B2B] dark:text-[#E64559]'
                  : 'border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
              }`}
              title={largeText ? 'Switch back to Standard laptop text size' : 'Enlarge text size for distant laptop / lab-cart viewing'}
            >
              {largeText ? 'A−' : 'A+'}
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="p-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
              aria-label="Toggle light and dark theme"
              title="Switch Light / Dark Lab Theme"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* One-Time Trainer-Specific Smoothing Setup Prompt (e.g., Elite Justo 2 / Wahoo KICKR) */}
      {showFirstConnectTrainerTip && (
        <div
          role="status"
          className="border-b border-sky-500/30 bg-sky-500/8 dark:bg-sky-500/12 px-6 py-2.5 no-print"
        >
          <div className="max-w-[1600px] mx-auto flex flex-wrap items-start justify-between gap-3">
            <div className="text-xs text-sky-950 dark:text-sky-100 space-y-1 min-w-0">
              <div className="font-semibold">
                {trainerGuidance.headline}
                <span className="ml-2 font-mono font-normal text-[11px] text-sky-800/80 dark:text-sky-300/80">
                  ({bikeName})
                </span>
              </div>
              <ol className="list-decimal list-inside space-y-0.5 text-[11.5px] text-sky-900/90 dark:text-sky-200/90 leading-relaxed">
                {trainerGuidance.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
            <button
              type="button"
              onClick={() => {
                acknowledgeTrainerSetup(trainerAckKey);
                setTrainerSetupAckTick((t) => t + 1);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded border border-sky-600/35 text-sky-900 dark:text-sky-100 hover:bg-sky-500/15 transition-colors shrink-0 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Got it — already set
            </button>
          </div>
        </div>
      )}

      {/* Automatic Power Smoothing Warning / Recovery Banner */}
      {activeDriver === 'wahoo-ble' &&
        smoothingStatus.state === 'suspected' &&
        !smoothingAlertDismissed && (
          <div
            role="alert"
            className="border-b border-amber-500/40 bg-amber-500/12 dark:bg-amber-500/15 px-6 py-2.5 no-print"
          >
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950 dark:text-amber-100 space-y-1">
                  <div className="font-semibold">
                    Possible {trainerGuidance.brandLabel} Power Smoothing Detected
                    <span className="ml-2 font-mono font-normal text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                      ({smoothingStatus.exactLockPct}% within ±1.5 W of target · SD{' '}
                      {smoothingStatus.residualSdW} W)
                    </span>
                  </div>
                  <ol className="list-decimal list-inside space-y-0.5 text-[11.5px] text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                    {trainerGuidance.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  <p className="text-[11px] text-amber-800/90 dark:text-amber-300/85">
                    This warning clears automatically once raw pedal-stroke power variation returns.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSmoothingAlertDismissed(true)}
                aria-label="Dismiss smoothing warning"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-amber-600/35 text-amber-900 dark:text-amber-200 hover:bg-amber-500/15 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                Dismiss
              </button>
            </div>
          </div>
        )}

      {activeDriver === 'wahoo-ble' &&
        smoothingStatus.clearedAfterWarning &&
        !smoothingAlertDismissed && (
          <div className="border-b border-emerald-500/35 bg-emerald-500/10 px-6 py-2 no-print">
            <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <strong>Raw unsmoothed ERG power restored</strong> — natural torque variation
                  detected (residual SD {smoothingStatus.residualSdW} W). Ready for Wingate testing.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSmoothingAlertDismissed(true)}
                aria-label="Dismiss confirmation"
                className="p-1 rounded text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/15 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* Window Focus / Tab Visibility Guard Banner (only if hidden during an active sprint) */}
      {tabFocusWarning && (
        <div
          role="alert"
          className="border-b border-amber-500/40 bg-amber-500/10 dark:bg-amber-500/15 px-6 py-2 no-print"
        >
          <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-amber-950 dark:text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>{tabFocusWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setTabFocusWarning(null)}
              aria-label="Dismiss focus warning"
              className="p-1 rounded text-amber-900 dark:text-amber-200 hover:bg-amber-500/15 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* MAIN VIEWPORT CONTENT */}
      <main className="flex-1">
        {view === 'console' && (
          <div className="max-w-[1600px] mx-auto px-6 py-5 grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5 items-start">
            {/* LEFT PARAMETER & CONTROL COLUMN */}
            <aside className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg divide-y divide-neutral-200 dark:divide-neutral-800">
              {/* 1. Protocol Mode Selector */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    Test Protocol
                  </h2>
                  <button
                    type="button"
                    onClick={() => setView('protocols')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9B1B2B] dark:text-[#E64559] hover:underline whitespace-nowrap"
                  >
                    <Sliders className="w-3 h-3" />
                    Edit Stages
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-neutral-100 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-800">
                  <button
                    type="button"
                    disabled={testState === 'running'}
                    onClick={() => setProtocolMode('wingate-30s')}
                    className={`py-2 px-2 text-xs font-semibold rounded transition-colors whitespace-nowrap disabled:opacity-60 ${
                      protocolMode === 'wingate-30s'
                        ? 'bg-white dark:bg-[#1E1E24] text-[#9B1B2B] dark:text-[#E64559] shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    30s Wingate
                  </button>
                  <button
                    type="button"
                    disabled={testState === 'running'}
                    onClick={() => setProtocolMode('custom-intervals')}
                    className={`py-2 px-2 text-xs font-semibold rounded transition-colors whitespace-nowrap disabled:opacity-60 ${
                      protocolMode === 'custom-intervals'
                        ? 'bg-white dark:bg-[#1E1E24] text-[#9B1B2B] dark:text-[#E64559] shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    Custom Intervals
                  </button>
                </div>

                {/* Compact Stage Sequence Preview */}
                <div className="space-y-1">
                  {activeStages.slice(0, 5).map((st, idx) => {
                    const isCurrent = testState === 'running' && idx === currentStageIdx;
                    return (
                      <div
                        key={st.id}
                        className={`flex items-center justify-between text-[11px] font-mono px-2 py-1 rounded ${
                          isCurrent
                            ? 'bg-[#9B1B2B]/15 text-[#9B1B2B] dark:text-[#F5A623] font-semibold'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        <span className="truncate pr-2">
                          {idx + 1}. {st.name}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {st.durationSec}s ·{' '}
                          {st.loadMode === 'bw-factor'
                            ? `${st.bwFactorPct ?? resistanceFactorPct}%`
                            : st.loadMode === 'fixed-torque'
                              ? `${st.targetTorqueNm ?? 50} N·m`
                              : st.loadMode === 'fixed-watts'
                                ? `${st.targetWatts}W`
                                : 'Spin'}
                        </span>
                      </div>
                    );
                  })}
                  {activeStages.length > 5 && (
                    <div className="text-[11px] font-mono text-neutral-400 px-2">
                      + {activeStages.length - 5} more stages ({formatClock(totalPlannedDurationSec)} total)
                    </div>
                  )}
                </div>
              </div>

              {/* 2. Athlete Profile & Body Weight */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => setProfileCollapsed((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:text-[#9B1B2B] dark:hover:text-[#E64559] transition-colors whitespace-nowrap"
                    aria-expanded={!profileCollapsed}
                  >
                    <span>Athlete Profile</span>
                    {profileCollapsed ? (
                      <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-neutral-400" />
                    )}
                  </button>
                  {testState !== 'running' && (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <input
                        ref={rosterFileInputRef}
                        type="file"
                        accept=".csv,text/csv"
                        onChange={handleImportRosterFile}
                        className="hidden"
                      />
                      {(rosterParticipants.length > 0 || returningParticipants.length > 0) && (
                        <select
                          aria-label="Load participant from roster or prior visits"
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value === '__clear_roster__') {
                              handleClearRoster();
                            } else {
                              handleLoadReturningParticipant(e.target.value);
                            }
                            e.target.value = '';
                          }}
                          className="max-w-[138px] px-1.5 py-1 text-[11px] rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 focus:outline-none focus:border-[#9B1B2B]"
                          title="Auto-fill participant profile from an imported CSV roster or previous visits"
                        >
                          <option value="">
                            {rosterParticipants.length > 0
                              ? `Roster (${rosterParticipants.length})…`
                              : 'Load returning…'}
                          </option>
                          {rosterParticipants.length > 0 && (
                            <optgroup label="Imported CSV Roster">
                              {rosterParticipants.map((p) => (
                                <option key={p.key} value={p.key}>
                                  {idOnlyMode
                                    ? `${p.subject.subjectId || 'No ID'} (${p.subject.weightKg.toFixed(1)} kg)`
                                    : `${p.subject.subjectId || p.subject.name}${
                                        p.subject.subjectId && p.subject.name
                                          ? ` · ${p.subject.name}`
                                          : ''
                                      } (${p.subject.weightKg.toFixed(1)} kg)`}
                                </option>
                              ))}
                              <option value="__clear_roster__">× Clear imported roster</option>
                            </optgroup>
                          )}
                          {returningParticipants.length > 0 && (
                            <optgroup label="Prior Visits">
                              {returningParticipants
                                .filter((p) => !idOnlyMode || Boolean(p.subject.subjectId.trim()))
                                .map((p) => (
                                  <option key={p.key} value={p.key}>
                                    {idOnlyMode
                                      ? p.subject.subjectId
                                      : `${p.subject.name || p.subject.subjectId}${
                                          p.subject.subjectId && p.subject.name
                                            ? ` (${p.subject.subjectId})`
                                            : ''
                                        }`}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => rosterFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 hover:text-[#9B1B2B] dark:hover:text-[#E64559] transition-colors whitespace-nowrap shrink-0"
                        title="Pre-load participant roster from CSV (columns: Subject ID, Name, Weight kg, Sex, Age)"
                      >
                        <Upload className="w-3 h-3" />
                        CSV
                      </button>
                    </div>
                  )}
                </div>
                {profileCollapsed ? (
                  <button
                    type="button"
                    onClick={() => setProfileCollapsed(false)}
                    title={
                      idOnlyMode
                        ? 'Hides Athlete Name so no personal identifiers are stored on shared lab PCs'
                        : 'Expand Athlete Profile'
                    }
                    className={`w-full text-left px-2.5 py-2 rounded-md border text-xs font-mono truncate transition-colors ${
                      missingRequiredFields.length > 0
                        ? 'bg-rose-500/5 border-rose-400/50 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
                        : 'bg-neutral-50 dark:bg-[#0B0B0E] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-700'
                    }`}
                  >
                    {idOnlyMode
                      ? subject.subjectId.trim() || 'Subject ID required'
                      : subject.name.trim() || subject.subjectId.trim() || 'Name or ID required'}
                    {' · '}
                    {hasValidBodyWeight
                      ? subject.weightUnit === 'kg'
                        ? `${subject.weightKg.toFixed(1)} kg`
                        : `${kgToLbs(subject.weightKg)} lb`
                      : 'Body Weight required'}
                    {idOnlyMode ? ' · No Identifiers' : ''}
                  </button>
                ) : (
                  <>
                    {/* Research-Ethics ID-Only Mode Toggle */}
                    <label
                      title="Hides Athlete Name so no personal identifiers are stored on shared lab PCs"
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-[11px] select-none transition-colors ${
                        idOnlyMode
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-800 dark:text-emerald-300 font-medium'
                          : 'bg-neutral-50/70 dark:bg-[#0B0B0E] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400'
                      } ${testState === 'running' ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <input
                        type="checkbox"
                        checked={idOnlyMode}
                        disabled={testState === 'running'}
                        onChange={(e) => handleToggleIdOnlyMode(e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-neutral-300 dark:border-neutral-700 accent-[#9B1B2B] disabled:cursor-not-allowed"
                      />
                      <span>ID-Only Mode (No Identifiers)</span>
                    </label>

                    {loadedReturningNotice && (
                  <div className="flex items-start justify-between gap-2 rounded bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1.5 text-[10.5px] text-emerald-800 dark:text-emerald-300">
                    <span>{loadedReturningNotice}</span>
                    <button
                      type="button"
                      onClick={() => setLoadedReturningNotice(null)}
                      className="text-[10px] underline shrink-0"
                    >
                      OK
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Athlete Name
                    </label>
                    <input
                      type="text"
                      disabled={testState === 'running'}
                      value={subject.name}
                      placeholder="Optional (or ID only)"
                      onChange={(e) => {
                        setSubject((p) => ({ ...p, name: e.target.value }));
                        if (hasValidBodyWeight) setBodyMassNeedsConfirm(true);
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                      Subject ID
                    </label>
                    <input
                      type="text"
                      disabled={testState === 'running'}
                      value={subject.subjectId}
                      placeholder="e.g. SUB-01"
                      onChange={(e) => {
                        setSubject((p) => ({ ...p, subjectId: e.target.value }));
                        if (hasValidBodyWeight) setBodyMassNeedsConfirm(true);
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
                    />
                  </div>
                </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] text-slate-500 dark:text-slate-400">
                          Body Weight ({subject.weightUnit})
                          <span className="text-rose-500 font-semibold ml-0.5">*</span>
                        </label>
                        <div className="inline-flex rounded border border-slate-300 dark:border-slate-700 overflow-hidden text-[10px] font-mono">
                          <button
                            type="button"
                            disabled={testState === 'running'}
                            onClick={() => handleSwitchWeightUnit('kg')}
                            className={`px-2 py-0.5 ${
                              subject.weightUnit === 'kg'
                                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            kg
                          </button>
                          <button
                            type="button"
                            disabled={testState === 'running'}
                            onClick={() => handleSwitchWeightUnit('lbs')}
                            className={`px-2 py-0.5 ${
                              subject.weightUnit === 'lbs'
                                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            lbs
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          required
                          step="0.1"
                          min={subject.weightUnit === 'kg' ? 25 : 55}
                          max={subject.weightUnit === 'kg' ? 220 : 485}
                          disabled={testState === 'running'}
                          placeholder={
                            subject.weightUnit === 'kg'
                              ? 'Required (e.g. 75.0)'
                              : 'Required (e.g. 165.0)'
                          }
                          value={weightInputText}
                          onChange={(e) => handleWeightInputChange(e.target.value)}
                          className={`flex-1 px-2.5 py-2 text-sm font-mono font-semibold tabular-nums rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60 ${
                            startValidationError && !hasValidBodyWeight
                              ? 'border-rose-500 dark:border-rose-500'
                              : 'border-neutral-300 dark:border-neutral-700'
                          }`}
                        />
                        <span
                          className={`text-xs font-mono w-16 text-right tabular-nums ${
                            hasValidBodyWeight
                              ? 'text-neutral-500 dark:text-neutral-400'
                              : 'text-rose-500 dark:text-rose-400 font-semibold'
                          }`}
                        >
                          {hasValidBodyWeight
                            ? subject.weightUnit === 'kg'
                              ? `${kgToLbs(subject.weightKg)} lb`
                              : `${subject.weightKg.toFixed(1)} kg`
                            : 'Req.'}
                        </span>
                      </div>
                    </div>

                {/* Collapsible Researcher Metadata & Pre-Test Notes */}
                <div className="pt-1 border-t border-neutral-100 dark:border-neutral-800/80">
                  <button
                    type="button"
                    onClick={() => setShowResearcherMeta((v) => !v)}
                    className="w-full flex items-center justify-between text-[11px] font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 py-1"
                  >
                    <span>Researcher Details, Bike Fit &amp; Notes</span>
                    {showResearcherMeta ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {showResearcherMeta && (
                    <div className="mt-2 space-y-2">
                      <div className="grid grid-cols-3 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Sex</label>
                          <select
                            disabled={testState === 'running'}
                            value={subject.sex || ''}
                            onChange={(e) =>
                              setSubject((p) => ({
                                ...p,
                                sex: e.target.value as SubjectProfile['sex'],
                              }))
                            }
                            className="w-full px-1.5 py-1 text-xs rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                          >
                            <option value="">—</option>
                            <option value="M">M</option>
                            <option value="F">F</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Age (yr)</label>
                          <input
                            type="number"
                            min={10}
                            max={99}
                            disabled={testState === 'running'}
                            placeholder="24"
                            value={subject.ageYears ?? ''}
                            onChange={(e) =>
                              setSubject((p) => ({
                                ...p,
                                ageYears: e.target.value === '' ? null : parseInt(e.target.value, 10),
                              }))
                            }
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Crank (mm)</label>
                          <input
                            type="number"
                            step="2.5"
                            min={150}
                            max={190}
                            disabled={testState === 'running'}
                            value={subject.crankLengthMm}
                            onChange={(e) =>
                              setSubject((p) => ({
                                ...p,
                                crankLengthMm: parseFloat(e.target.value) || 172.5,
                              }))
                            }
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Seat (cm)</label>
                          <input
                            type="number"
                            step="0.5"
                            min={40}
                            max={110}
                            disabled={testState === 'running'}
                            placeholder="74.5"
                            value={subject.seatHeightCm ?? ''}
                            onChange={(e) =>
                              setSubject((p) => ({
                                ...p,
                                seatHeightCm:
                                  e.target.value === '' ? null : parseFloat(e.target.value),
                              }))
                            }
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Virtual Gear</label>
                          <input
                            type="text"
                            disabled={testState === 'running'}
                            placeholder="e.g. 52x15"
                            value={subject.virtualGear || ''}
                            onChange={(e) =>
                              setSubject((p) => ({ ...p, virtualGear: e.target.value }))
                            }
                            className="w-full px-2 py-1 text-xs font-mono rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-neutral-500 mb-0.5">Researcher</label>
                          <input
                            type="text"
                            disabled={testState === 'running'}
                            placeholder="Initials"
                            value={subject.researcherInitials || ''}
                            onChange={(e) =>
                              setSubject((p) => ({ ...p, researcherInitials: e.target.value }))
                            }
                            className="w-full px-2 py-1 text-xs font-mono rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] text-neutral-500 mb-0.5">Pre-Test Lab Notes</label>
                        <textarea
                          rows={2}
                          disabled={testState === 'running'}
                          placeholder="Saddle height, trial condition, intervention arm…"
                          value={subject.notes || ''}
                          onChange={(e) => setSubject((p) => ({ ...p, notes: e.target.value }))}
                          className="w-full px-2 py-1 text-xs rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] resize-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
                  </>
                )}
              </div>

              {/* 3. Body Weight Resistance Profile (7.5%, 9.0%, Custom Factor) */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    Resistance Profile (% Body Weight)
                  </h2>
                  <button
                    type="button"
                    disabled={testState === 'running'}
                    onClick={() => setShowCustomFactorInput((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9B1B2B] dark:text-[#E64559] hover:underline disabled:opacity-50"
                  >
                    <Plus className="w-3 h-3" />
                    New Factor
                  </button>
                </div>

                {/* Primary 7.5% & 9.0% BW Selection Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: 7.5, label: '7.5% BW', caption: 'Standard Wingate' },
                    { value: 9.0, label: '9.0% BW', caption: 'Power Athlete' },
                  ].map((preset) => {
                    const selected = Math.abs(resistanceFactorPct - preset.value) < 0.001;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        disabled={testState === 'running'}
                        onClick={() => setResistanceFactorPct(preset.value)}
                        className={`p-2.5 rounded-md border text-left transition-colors disabled:opacity-60 ${
                          selected
                            ? 'bg-[#9B1B2B]/15 border-[#9B1B2B] dark:border-[#E64559] text-neutral-900 dark:text-white'
                            : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0B0B0E] text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-700'
                        }`}
                      >
                        <div className="text-sm font-mono font-bold tabular-nums">
                          {preset.label}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {preset.caption}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Saved Custom Factor Buttons */}
                {customFactors.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {customFactors.map((fac) => {
                      const selected = Math.abs(resistanceFactorPct - fac) < 0.001;
                      return (
                        <div
                          key={fac}
                          className={`inline-flex items-center rounded border text-xs font-mono tabular-nums ${
                            selected
                              ? 'bg-[#9B1B2B]/15 border-[#9B1B2B] dark:border-[#E64559] text-[#9B1B2B] dark:text-[#E64559] font-semibold'
                              : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0B0B0E] text-neutral-600 dark:text-neutral-300'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={testState === 'running'}
                            onClick={() => setResistanceFactorPct(fac)}
                            className="px-2.5 py-1 disabled:opacity-60"
                          >
                            {fac.toFixed(1)}% BW
                          </button>
                          <button
                            type="button"
                            disabled={testState === 'running'}
                            onClick={() => {
                              setCustomFactors((prev) => prev.filter((x) => x !== fac));
                              if (selected) setResistanceFactorPct(7.5);
                            }}
                            className="pr-1.5 text-neutral-400 hover:text-rose-500 disabled:opacity-40"
                            aria-label={`Remove ${fac}% factor`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Custom Resistance Factor Form */}
                {showCustomFactorInput && (
                  <form onSubmit={handleAddCustomFactor} className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      step="0.1"
                      min="1.0"
                      max="15.0"
                      placeholder="e.g. 8.5"
                      value={newFactorInput}
                      onChange={(e) => setNewFactorInput(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white whitespace-nowrap"
                    >
                      Apply %
                    </button>
                  </form>
                )}

                {/* Transparent Computed Load Physics */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/80 text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="text-neutral-400 dark:text-neutral-500">Braking Force</div>
                    <div className="text-neutral-800 dark:text-neutral-200 font-semibold">
                      {hasValidBodyWeight
                        ? `${wingateLoad.brakingForceN.toFixed(1)} N (${wingateLoad.monarkKp.toFixed(2)} kp)`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400 dark:text-neutral-500">Crank Torque</div>
                    <div className="text-neutral-800 dark:text-neutral-200 font-semibold">
                      {hasValidBodyWeight ? `${wingateLoad.crankTorqueNm.toFixed(1)} N·m` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400 dark:text-neutral-500">Erg Control</div>
                    <div className="text-[#9B1B2B] dark:text-[#F5A623] font-semibold">
                      {!hasValidBodyWeight
                        ? 'Enter weight'
                        : calibration.wahooControlMode === 'dynamic-torque-erg'
                          ? 'Constant-Torque'
                          : `${wahooBrakePct.toFixed(1)}% Brake`}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400 dark:text-neutral-500">Ref @ 100 RPM</div>
                    <div className="text-neutral-800 dark:text-neutral-200 font-semibold">
                      {hasValidBodyWeight ? `${Math.round(wingateLoad.powerAt100RpmW)} W` : '—'}
                    </div>
                  </div>
                </div>

                {/* 1-Minute Torque Verification Shortcut */}
                <button
                  type="button"
                  disabled={testState === 'running'}
                  onClick={() => setTorqueVerifyOpen(true)}
                  className="w-full py-1.5 px-2.5 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0B0B0E] hover:border-[#9B1B2B]/50 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 flex items-center justify-between transition-colors disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5 text-[#9B1B2B] dark:text-[#E64559]" />
                    20s Torque Verification
                  </span>
                  <span className="font-mono text-[10px] text-neutral-500">
                    {lastVerification
                      ? `Cal ${calibration.wahooResistanceGainPctPerNm.toFixed(2)} (${lastVerification.errorPct >= 0 ? '+' : ''}${lastVerification.errorPct.toFixed(1)}%)`
                      : `Gain ${calibration.wahooResistanceGainPctPerNm.toFixed(2)} %/N·m`}
                  </span>
                </button>
              </div>

              {/* 4. Test Execution Controls */}
              <div className="p-4 space-y-2.5 bg-neutral-50/70 dark:bg-[#101014] rounded-b-lg">
                {/* Compact Pre-Flight Lab Readiness Checklist */}
                {testState !== 'running' && (
                  <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141418] px-2.5 py-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      <span>Pre-Flight Check</span>
                      {subject.seatHeightCm != null && (
                        <span className="tabular-nums text-neutral-500 dark:text-neutral-400">
                          Seat {subject.seatHeightCm} cm
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setHardwareModalOpen(true)}
                        className="flex items-center gap-1.5 text-left hover:underline truncate"
                        title="Open hardware connection dialog"
                      >
                        {bikeState === 'connected' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                        <span
                          className={`truncate ${
                            bikeState === 'connected'
                              ? 'text-neutral-700 dark:text-neutral-300'
                              : 'text-amber-700 dark:text-amber-300 font-medium'
                          }`}
                        >
                          {bikeState === 'connected' ? 'Trainer ready' : 'Pair trainer'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (missingRequiredFields.length === 0 && bodyMassNeedsConfirm) {
                            setBodyMassNeedsConfirm(false);
                          } else {
                            setProfileCollapsed(false);
                          }
                        }}
                        className="flex items-center gap-1.5 text-left hover:underline truncate"
                        title={
                          missingRequiredFields.length === 0 && bodyMassNeedsConfirm
                            ? `Subject changed — click to confirm ${subject.weightKg.toFixed(1)} kg is correct for this participant`
                            : idOnlyMode
                              ? 'Verify required Subject ID and body weight before starting'
                              : 'Verify subject identifier and required body weight before starting'
                        }
                      >
                        {missingRequiredFields.length > 0 ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        ) : bodyMassNeedsConfirm ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span
                          className={`font-mono tabular-nums truncate ${
                            missingRequiredFields.length > 0
                              ? 'text-rose-700 dark:text-rose-300 font-medium'
                              : bodyMassNeedsConfirm
                                ? 'text-amber-700 dark:text-amber-300 font-medium'
                                : 'text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          {missingRequiredFields.length > 0
                            ? `Need ${missingRequiredFields[0]}`
                            : bodyMassNeedsConfirm
                              ? `Confirm ${subject.weightKg.toFixed(1)} kg?`
                              : `${subject.weightKg.toFixed(1)} kg · ${resistanceFactorPct}%`}
                        </span>
                      </button>

                      <div
                        className="flex items-center gap-1.5 truncate"
                        title={
                          smoothingStatus.state === 'suspected'
                            ? `${trainerGuidance.shortReminder}`
                            : smoothingStatus.state === 'raw-confirmed'
                              ? 'Natural pedal-stroke power variance confirmed (power smoothing OFF)'
                              : trainerGuidance.shortReminder
                        }
                      >
                        {smoothingStatus.state === 'suspected' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span
                          className={`truncate ${
                            smoothingStatus.state === 'suspected'
                              ? 'text-amber-700 dark:text-amber-300 font-medium'
                              : 'text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          {smoothingStatus.state === 'suspected'
                            ? 'Smoothing ON!'
                            : smoothingStatus.state === 'raw-confirmed'
                              ? 'Raw power OK'
                              : 'Smoothing clear'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setTorqueVerifyOpen(true)}
                        className="flex items-center gap-1.5 text-left hover:underline truncate"
                        title={
                          formatQcStampLine(labQcStamp) ||
                          'Run Torque Verification or optional Power Pedal Check'
                        }
                      >
                        {labQcStamp?.torqueCheck || labQcStamp?.powerPedalCheck ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <Gauge className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                        )}
                        <span className="text-neutral-700 dark:text-neutral-300 truncate">
                          {labQcStamp?.powerPedalCheck
                            ? `Pedal QC ${labQcStamp.powerPedalCheck.verifiedAtIso.slice(5, 10)}`
                            : labQcStamp?.torqueCheck
                              ? `Torque QC ${labQcStamp.torqueCheck.verifiedAtIso.slice(5, 10)}`
                              : 'QC not logged'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <label className="flex items-center justify-between gap-2 px-1 text-[11px] text-neutral-600 dark:text-neutral-400 cursor-pointer select-none">
                  <span className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={autoExportCsv}
                      onChange={(e) => setAutoExportCsv(e.target.checked)}
                      className="rounded border-neutral-300 dark:border-neutral-700 accent-[#9B1B2B]"
                    />
                    Auto-download CSV when test finishes
                  </span>
                  <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                    Backup
                  </span>
                </label>

                {needsHardwarePrompt && bikeState !== 'connected' && (
                  <div className="p-3 rounded-md bg-[#F5A623]/12 border border-[#F5A623]/40 space-y-2">
                    <div className="text-xs font-semibold text-amber-800 dark:text-[#F5A623]">
                      No ergometer paired yet
                    </div>
                    <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                      Pair your Wahoo KICKR Bike / Lode / Velotron, or start immediately with the calibrated Bench Simulator.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNeedsHardwarePrompt(false);
                          setHardwareModalOpen(true);
                        }}
                        className="flex-1 py-1.5 px-2 text-[11px] font-semibold rounded bg-[#9B1B2B] text-white hover:bg-[#B41F32]"
                      >
                        Pair Bike
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLaunchSimAndStart('console')}
                        className="flex-1 py-1.5 px-2 text-[11px] font-semibold rounded border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200/50 dark:hover:bg-neutral-800"
                      >
                        Use Simulator
                      </button>
                    </div>
                  </div>
                )}

                {startValidationError && testState !== 'running' && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-md bg-rose-500/10 border border-rose-500/40 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <span>{startValidationError}</span>
                  </div>
                )}

                {testState === 'running' && activeRunContext === 'training' ? (
                  <button
                    type="button"
                    onClick={() => setView('training')}
                    className="w-full py-2.5 px-4 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Flame className="w-3.5 h-3.5" />
                    HIIT Training Running — Return to Tab
                  </button>
                ) : testState !== 'running' ? (
                  <button
                    type="button"
                    onClick={handleStartTestClick}
                    className="w-full py-2.5 px-4 rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4" />
                    Start {protocolMode === 'wingate-30s' ? '30s Wingate' : 'Custom Interval'}
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleSkipStage}
                      className="py-2.5 px-3 rounded-md bg-[#F5A623] hover:bg-[#e59819] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                      Skip Phase
                    </button>
                    <button
                      type="button"
                      onClick={() => finalizeTest(false)}
                      className="py-2.5 px-3 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Stop &amp; Save
                    </button>
                  </div>
                )}

                {recordedSamples.length > 0 && testState !== 'running' && (
                  <button
                    type="button"
                    onClick={handleResetConsole}
                    className="w-full py-2 px-3 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Clear Live Trace
                  </button>
                )}

                {/* Subtle Lab Keyboard Shortcut Reference */}
                <div className="pt-1 flex items-center justify-between text-[10.5px] font-mono text-neutral-400 dark:text-neutral-500">
                  <span>Space: {testState === 'running' ? 'Skip Phase' : 'Start'}</span>
                  <span>F: HUD · M: Audio</span>
                </div>
              </div>
            </aside>

            {/* MAIN TELEMETRY STAGE */}
            <section className="space-y-4 min-w-0">
              {/* Active Phase Progress & Test-End Countdown Banner */}
              <div
                className={`rounded-lg border px-4 py-3.5 space-y-3 transition-all ${
                  imminentLoadDrop
                    ? 'bg-[#F5A623]/18 border-[#F5A623] text-amber-950 dark:text-amber-100 shadow-[0_0_28px_-6px_rgba(245,166,35,0.45)]'
                    : isSpinUpActive
                      ? 'bg-[#F5A623]/10 border-[#F5A623]/70 text-neutral-900 dark:text-white shadow-[0_0_24px_-8px_rgba(245,166,35,0.35)]'
                      : isSprintActive
                        ? 'bg-[#9B1B2B]/15 border-[#9B1B2B] dark:border-[#E64559] text-neutral-900 dark:text-white shadow-[0_0_28px_-6px_rgba(155,27,43,0.48)]'
                        : 'bg-white dark:bg-[#141418] border-neutral-200 dark:border-neutral-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                      {testState === 'running'
                        ? `Stage ${currentStageIdx + 1} of ${activeStages.length}${nextStage ? ` · Next: ${nextStage.name}` : ' · Final Stage'}`
                        : testState === 'completed'
                          ? 'Test Complete — Data Archived Locally'
                          : 'Ready for Execution'}
                    </div>
                    <div className="text-base font-semibold truncate">
                      {imminentLoadDrop
                        ? `LOAD DROP IN ${Math.ceil(stageRemainingSec)}… ACCELERATE TO MAX RPM`
                        : testState === 'running' && activeStage
                          ? `${activeStage.name} — ${
                              activeStage.loadMode === 'bw-factor'
                                ? (() => {
                                    const fac = activeStage.bwFactorPct ?? resistanceFactorPct;
                                    const tq = calculateWingateLoad(subject.weightKg, fac).crankTorqueNm;
                                    return `${fac}% BW (${tq.toFixed(1)} N·m)`;
                                  })()
                                : activeStage.loadMode === 'fixed-torque'
                                  ? `${(activeStage.targetTorqueNm ?? wingateLoad.crankTorqueNm).toFixed(1)} N·m Fixed Torque`
                                  : activeStage.loadMode === 'fixed-watts'
                                    ? `${activeStage.targetWatts} W ERG`
                                    : 'Unloaded Spin-Up'
                            }`
                          : `${protocolMode === 'wingate-30s' ? 'Standard 30s Wingate' : 'Custom Interval Sequence'} · ${resistanceFactorPct.toFixed(1)}% BW`}
                    </div>
                  </div>

                  {/* Administrator & Athlete Countdown Clocks */}
                  <div className="flex items-center gap-5 font-mono tabular-nums shrink-0">
                    <div className="text-right">
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                        {isSprintActive
                          ? 'SPRINT LEFT'
                          : isSpinUpActive
                            ? 'SPIN-UP'
                            : 'PHASE LEFT'}
                      </div>
                      <div
                        className={`text-2xl font-bold leading-none mt-0.5 ${
                          imminentLoadDrop
                            ? 'text-amber-700 dark:text-[#F5A623]'
                            : isSprintActive
                              ? 'text-[#9B1B2B] dark:text-[#E64559]'
                              : ''
                        }`}
                      >
                        {testState === 'running'
                          ? formatClockPrecise(stageRemainingSec)
                          : formatClock(activeStage?.durationSec || 30)}
                      </div>
                    </div>

                    <div className="h-8 w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true" />

                    <div className="text-right">
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                        TEST END
                      </div>
                      <div className="text-2xl font-bold leading-none mt-0.5 text-neutral-900 dark:text-neutral-100">
                        {testState === 'running'
                          ? formatClockPrecise(totalRemainingSec)
                          : formatClock(totalRemainingSec)}
                      </div>
                    </div>

                    <div className="hidden sm:block text-right">
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400">ELAPSED</div>
                      <div className="text-base font-semibold leading-none mt-1 text-neutral-500 dark:text-neutral-400">
                        {formatClock(elapsedSec)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Prominent On-Screen Spin-Up Countdown (10s -> 1s) & Sprint Countdown HUD */}
                {(isSpinUpActive || isSprintActive) && (
                  <div
                    className={`rounded-md px-4 py-3 border flex flex-wrap items-center justify-between gap-4 ${
                      isSpinUpActive
                        ? imminentLoadDrop
                          ? 'bg-[#F5A623]/20 border-[#F5A623]'
                          : 'bg-[#F5A623]/10 border-[#F5A623]/45'
                        : 'bg-[#9B1B2B]/12 border-[#9B1B2B]/45 dark:border-[#E64559]/45'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className={`text-5xl sm:text-6xl font-mono font-bold tabular-nums leading-none tracking-tight ${
                          isSpinUpActive
                            ? 'text-amber-700 dark:text-[#F5A623]'
                            : 'text-[#9B1B2B] dark:text-[#E64559]'
                        }`}
                      >
                        {isSpinUpActive
                          ? String(Math.max(1, Math.ceil(stageRemainingSec))).padStart(2, '0')
                          : stageRemainingSec.toFixed(1)}
                        <span className="text-lg font-medium ml-1 text-neutral-500 dark:text-neutral-400">
                          s
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-sm font-bold text-neutral-900 dark:text-white">
                          {isSpinUpActive
                            ? imminentLoadDrop
                              ? 'Load Drop Imminent — Build Peak Cadence'
                              : 'Spin-Up Countdown to Load Drop'
                            : 'Wingate Sprint Countdown — Maximal Effort'}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                          {isSpinUpActive
                            ? `Applying ${nextStage?.bwFactorPct ?? resistanceFactorPct}% BW (${wingateLoad.crankTorqueNm.toFixed(1)} N·m) at 00s`
                            : `${stageRemainingSec.toFixed(1)}s left in sprint · ${formatClock(Math.ceil(totalRemainingSec))} until end of test`}
                        </div>
                      </div>
                    </div>

                    {/* Visual Stage Countdown Bar */}
                    <div className="w-full sm:w-52 space-y-1">
                      <div className="flex justify-between text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                        <span>{isSpinUpActive ? 'SPIN-UP' : 'SPRINT'}</span>
                        <span>
                          {Math.round((stageElapsedSec / Math.max(1, activeStage.durationSec)) * 100)}%
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-[width] duration-75 ${
                            isSpinUpActive ? 'bg-[#F5A623]' : 'bg-[#9B1B2B] dark:bg-[#C82337]'
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, (stageRemainingSec / Math.max(1, activeStage.durationSec)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Overall Test Progress Bar */}
                <div className="w-full h-1.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-150 ${
                      isSprintActive ? 'bg-[#9B1B2B] dark:bg-[#C82337]' : 'bg-[#F5A623]'
                    }`}
                    style={{
                      width: `${
                        testState === 'running'
                          ? Math.min(
                              100,
                              ((effectiveTotalDurationSec - totalRemainingSec) /
                                Math.max(1, effectiveTotalDurationSec)) *
                                100
                            )
                          : testState === 'completed'
                            ? 100
                            : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* 4-Column Live Telemetry Strip */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                <LiveMetricTile
                  label="Instantaneous Power"
                  value={Math.round(liveReading.powerW).toString()}
                  unit="W"
                  detail={`${(liveReading.powerW / Math.max(1, subject.weightKg)).toFixed(2)} W/kg`}
                  accent="text-[#9B1B2B] dark:text-[#E64559]"
                  prominent
                  activeGlow={isSprintActive ? 'sprint' : 'none'}
                />
                <LiveMetricTile
                  label="Pedal Cadence"
                  value={liveReading.cadenceRpm.toFixed(0)}
                  unit="RPM"
                  detail={`Torque ${liveReading.torqueNm.toFixed(1)} N·m`}
                  accent="text-amber-700 dark:text-[#F5A623]"
                  prominent
                  activeGlow={isSpinUpActive ? 'spinup' : 'none'}
                />
                <LiveMetricTile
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
                {(() => {
                  const isRunningFixedWatts =
                    testState === 'running' && activeStage?.loadMode === 'fixed-watts';
                  const isRunningUnloaded =
                    testState === 'running' && activeStage?.loadMode === 'unloaded';
                  const isRunningFixedTorque =
                    testState === 'running' && activeStage?.loadMode === 'fixed-torque';
                  const stageFac =
                    testState === 'running' &&
                    activeStage?.loadMode === 'bw-factor' &&
                    activeStage.bwFactorPct !== null
                      ? activeStage.bwFactorPct
                      : resistanceFactorPct;
                  const displayTorqueNm = isRunningFixedTorque
                    ? activeStage?.targetTorqueNm ?? wingateLoad.crankTorqueNm
                    : calculateWingateLoad(subject.weightKg, stageFac).crankTorqueNm;
                  const displayKp = torqueNmToMonarkKp(displayTorqueNm);

                  return (
                    <LiveMetricTile
                      label="Applied Resistance"
                      value={
                        isRunningFixedWatts
                          ? String(activeStage?.targetWatts ?? 0)
                          : isRunningUnloaded
                            ? 'FREE'
                            : isRunningFixedTorque
                              ? displayTorqueNm.toFixed(1)
                              : stageFac.toFixed(1)
                      }
                      unit={
                        isRunningFixedWatts
                          ? 'W'
                          : isRunningUnloaded
                            ? 'SPIN'
                            : isRunningFixedTorque
                              ? 'N·m'
                              : '% BW'
                      }
                      detail={
                        calibration.wahooControlMode === 'dynamic-torque-erg' &&
                        liveReading.commandedWatts !== undefined
                          ? `Cmd ${liveReading.commandedWatts} W · ${displayKp.toFixed(2)} kp`
                          : `${displayTorqueNm.toFixed(1)} N·m · ${displayKp.toFixed(2)} kp`
                      }
                      activeGlow={isSprintActive ? 'sprint' : isSpinUpActive ? 'spinup' : 'none'}
                    />
                  );
                })()}
              </div>

              {/* Primary Real-Time Multi-Channel Graph */}
              <TelemetryChart
                samples={activeRunContext === 'console' ? recordedSamples : []}
                stages={activeRunContext === 'console' ? chartStages : consoleStages}
                weightKg={subject.weightKg}
                targetTorqueNm={
                  testState === 'running' && activeStage?.loadMode === 'fixed-torque'
                    ? activeStage.targetTorqueNm ?? wingateLoad.crankTorqueNm
                    : testState === 'running' &&
                        activeStage?.loadMode === 'bw-factor' &&
                        activeStage.bwFactorPct !== null
                      ? calculateWingateLoad(subject.weightKg, activeStage.bwFactorPct).crankTorqueNm
                      : wingateLoad.crankTorqueNm
                }
                plannedDurationSec={
                  testState === 'completed' && activeRunContext === 'console'
                    ? undefined
                    : activeRunContext === 'console'
                      ? effectiveTotalDurationSec
                      : consoleStages.reduce((s, st) => s + st.durationSec, 0)
                }
                height={370}
                title="Real-Time Power, Cadence & Heart Rate Telemetry"
              />

              {/* Bottom Live Summary (including live Fatigue Index) & Instant Export Tray */}
              <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono tabular-nums">
                  <div>
                    <span className="text-neutral-400 dark:text-neutral-500">Peak Power: </span>
                    <strong className="text-[#9B1B2B] dark:text-[#E64559]">
                      {liveStats.peakW} W
                    </strong>{' '}
                    <span className="text-neutral-500">
                      ({(liveStats.peakW / Math.max(1, subject.weightKg)).toFixed(2)} W/kg)
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-400 dark:text-neutral-500">Mean: </span>
                    <strong className="text-neutral-900 dark:text-neutral-100">{liveStats.meanW} W</strong>
                  </div>
                  <div>
                    <span className="text-neutral-400 dark:text-neutral-500">Fatigue Index: </span>
                    <strong className="text-amber-700 dark:text-[#F5A623]">
                      {liveStats.fatigueIndexPct !== null ? `${liveStats.fatigueIndexPct.toFixed(1)}%` : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-400 dark:text-neutral-500">Work: </span>
                    <strong className="text-neutral-900 dark:text-neutral-100">
                      {liveStats.workKj.toFixed(2)} kJ
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-400 dark:text-neutral-500">Peak RPM: </span>
                    <strong className="text-amber-700 dark:text-[#F5A623]">
                      {liveStats.peakRpm}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-400 dark:text-neutral-500">Peak HR: </span>
                    <strong className="text-sky-600 dark:text-sky-400">
                      {liveStats.peakHr > 0 ? `${liveStats.peakHr} BPM` : '—'}
                    </strong>
                  </div>
                </div>

                {latestCompletedSession && testState !== 'running' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAnalysisId(latestCompletedSession.id);
                        setView('analysis');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors whitespace-nowrap"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      Full Wingate Analysis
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
        )}

        {view === 'protocols' && (
          <ProtocolBuilder
            protocolMode={protocolMode}
            onSelectProtocolMode={setProtocolMode}
            wingateStages={wingateStages}
            onUpdateWingateStages={setWingateStages}
            customStages={customStages}
            onUpdateCustomStages={setCustomStages}
            customTemplates={customTemplates}
            onSaveCustomTemplate={(tpl) => setCustomTemplates((prev) => [tpl, ...prev])}
            onDeleteCustomTemplate={(id) =>
              setCustomTemplates((prev) => prev.filter((t) => t.id !== id))
            }
            activeResistanceFactorPct={resistanceFactorPct}
            blindedHud={blindedHud}
            onToggleBlindedHud={handleToggleBlindedHud}
            onImportProtocol={handleImportProtocol}
            onGoToConsole={() => setView('console')}
          />
        )}

        {view === 'analysis' && (
          <AnalysisView
            session={analyzedSession}
            allSessions={sessions}
            onSelectSession={(id) => setSelectedAnalysisId(id)}
            onUpdateSessionSubject={(sessionId, patch) => {
              const sanitizedPatch = idOnlyModeRef.current ? { ...patch, name: '' } : patch;
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === sessionId ? { ...s, subject: { ...s.subject, ...sanitizedPatch } } : s
                )
              );
            }}
            onGoToConsole={() => setView('console')}
            onLoadSampleSession={handleLoadSampleSession}
            labBranding={labBranding}
            onOpenLabBranding={() => setAboutModalTab('branding')}
          />
        )}

        {view === 'sessions' && (
          <SessionsArchive
            sessions={sessions}
            onInspectSession={(id) => {
              setSelectedAnalysisId(id);
              setView('analysis');
            }}
            onDeleteSession={(id) => {
              setSessions((prev) => prev.filter((s) => s.id !== id));
              if (selectedAnalysisId === id) setSelectedAnalysisId(null);
            }}
            onLoadSampleSession={handleLoadSampleSession}
            onImportSessions={(importedList) => {
              const sanitizedImported = idOnlyModeRef.current
                ? importedList.map((item) => ({
                    ...item,
                    subject: { ...item.subject, name: '' },
                  }))
                : importedList;
              const existingIds = new Set(sessions.map((s) => s.id));
              const fresh = sanitizedImported.filter((item) => !existingIds.has(item.id));
              if (fresh.length > 0) {
                setSessions((prev) => {
                  const prevIds = new Set(prev.map((s) => s.id));
                  const toAdd = fresh.filter((item) => !prevIds.has(item.id));
                  if (toAdd.length === 0) return prev;
                  return [...toAdd, ...prev].sort((a, b) =>
                    b.createdAtIso.localeCompare(a.createdAtIso)
                  );
                });
              }
              if (sanitizedImported.length === 1) {
                setSelectedAnalysisId(sanitizedImported[0].id);
              }
              return fresh.length;
            }}
          />
        )}
        {view === 'training' && (
          <HiitTrainingView
            config={hiitConfig}
            onUpdateConfig={(patch) => setHiitConfig((prev) => ({ ...prev, ...patch }))}
            stages={hiitStages}
            chartStages={activeRunContext === 'training' ? chartStages : hiitStages}
            tracker={hiitTracker}
            subject={subject}
            resistanceFactorPct={resistanceFactorPct}
            customFactors={customFactors}
            onChangeResistanceFactor={setResistanceFactorPct}
            calibration={calibration}
            bikeState={bikeState}
            activeDriver={activeDriver}
            hrState={hrState}
            hrName={hrName}
            liveReading={liveReading}
            activeRunContext={activeRunContext}
            testState={testState}
            currentStageIdx={activeRunContext === 'training' ? currentStageIdx : 0}
            elapsedSec={activeRunContext === 'training' ? elapsedSec : 0}
            stageElapsedSec={activeRunContext === 'training' ? stageElapsedSec : 0}
            stageRemainingSec={activeRunContext === 'training' ? stageRemainingSec : hiitConfig.effortDurationSec}
            totalRemainingSec={totalRemainingSec}
            effectiveTotalDurationSec={
              activeRunContext === 'training'
                ? effectiveTotalDurationSec
                : hiitStages.reduce((sum, s) => sum + s.durationSec, 0)
            }
            recordedSamples={recordedSamples}
            needsHardwarePrompt={needsHardwarePrompt}
            onDismissHardwarePromptAndPair={() => {
              setNeedsHardwarePrompt(false);
              setHardwareModalOpen(true);
            }}
            onLaunchSimAndStartTraining={() => handleLaunchSimAndStart('training')}
            onStartTraining={handleStartTrainingClick}
            onSkipPhase={handleSkipStage}
            onStopTraining={() => finalizeTest(false)}
            onResetTrace={handleResetConsole}
            onOpenAthleteHud={() => setAthleteHudOpen(true)}
            onGoToConsole={() => setView('console')}
            latestCompletedSession={latestCompletedSession}
            onInspectLatestSession={(id) => {
              setSelectedAnalysisId(id);
              setView('analysis');
            }}
            startValidationError={startValidationError}
          />
        )}
      </main>

      {/* Subtle Academic Attribution & Lab Settings Footer */}
      <footer className="border-t border-neutral-200 dark:border-neutral-800/90 bg-white/70 dark:bg-[#0E0E12] px-6 py-3 mt-auto no-print">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setAboutModalTab('about')}
              className="bg-white rounded px-1.5 py-0.5 border border-neutral-200 dark:border-neutral-700 shrink-0 hover:opacity-90 transition-opacity"
              title="About WingateLab & Citation Info"
            >
              <img
                src="/assets/aistudio/HPL_Logo_847fa1d2.jpg"
                alt="Human Performance & Health Research Laboratory, University of Guelph"
                referrerPolicy="no-referrer"
                className="h-5 w-auto object-contain block opacity-90"
              />
            </button>
            <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">WingateLab</span>
              <span aria-hidden="true"> · </span>
              <span>
                Developed at the Human Performance &amp; Health Research Laboratory, University of Guelph
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400 shrink-0">
            <button
              type="button"
              onClick={() => setLabGuideOpen(true)}
              className="hover:text-neutral-900 dark:hover:text-neutral-100 hover:underline transition-colors whitespace-nowrap"
            >
              Lab Guide
            </button>
            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
              ·
            </span>
            <button
              type="button"
              onClick={() => setAboutModalTab('branding')}
              className="hover:text-neutral-900 dark:hover:text-neutral-100 hover:underline transition-colors whitespace-nowrap"
            >
              Custom Lab Header
            </button>
            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
              ·
            </span>
            <button
              type="button"
              onClick={() => setAboutModalTab('about')}
              className="hover:text-neutral-900 dark:hover:text-neutral-100 hover:underline transition-colors whitespace-nowrap"
            >
              About &amp; Cite
            </button>
            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
              ·
            </span>
            <a
              href={COMPANION_TT_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('companion_app_clicked', {
                  target: 'ergolab_tt',
                  source: 'footer',
                })
              }
              title="Open companion app: ErgoLab TT for lab cycling Time Trials"
              className="inline-flex items-center gap-1 hover:text-neutral-900 dark:hover:text-neutral-100 hover:underline transition-colors whitespace-nowrap"
            >
              ErgoLab TT
              <ExternalLink className="w-2.5 h-2.5 text-neutral-400 dark:text-neutral-500" />
            </a>
            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
              ·
            </span>
            <a
              href="https://buymeacoffee.com/Burr"
              target="_blank"
              rel="noopener noreferrer"
              title="Support WingateLab development"
              className="inline-flex items-center gap-1 hover:text-neutral-900 dark:hover:text-neutral-100 hover:underline transition-colors whitespace-nowrap"
            >
              <Coffee className="w-3 h-3 text-neutral-400 dark:text-neutral-500" />
              Support
            </a>
            <span
              aria-hidden="true"
              className="hidden sm:inline text-neutral-300 dark:text-neutral-700"
            >
              ·
            </span>
            <span className="hidden sm:inline text-[11px] font-mono text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
              Offline Ergometer Suite
            </span>
          </div>
        </div>
      </footer>

      {/* Hardware Connection, Calibration & Packet Inspector Modal */}
      <HardwareModal
        open={hardwareModalOpen}
        onClose={() => setHardwareModalOpen(false)}
        bikeState={bikeState}
        bikeName={bikeName}
        activeDriver={activeDriver}
        bikeError={bikeError}
        ftmsCapabilities={ftmsCapabilities}
        hrState={hrState}
        hrName={hrName}
        calibration={calibration}
        onUpdateCalibration={setCalibration}
        onConnectWahoo={() => managerRef.current?.connectWahooBluetooth(false)}
        onConnectWahooAllBle={() => managerRef.current?.connectWahooBluetooth(true)}
        onConnectLode={() => managerRef.current?.connectSerialErgometer('lode-serial')}
        onConnectVelotron={() => managerRef.current?.connectSerialErgometer('velotron-serial')}
        onConnectSimulator={() => managerRef.current?.connectSimulator()}
        onDisconnectBike={() => managerRef.current?.disconnectBike()}
        onConnectHr={() => managerRef.current?.connectHeartRateMonitor()}
        onDisconnectHr={() => managerRef.current?.disconnectHr()}
        commandLogs={commandLogs}
        onClearLogs={() => setCommandLogs([])}
        onOpenTorqueVerification={() => setTorqueVerifyOpen(true)}
        liveReading={liveReading}
        smoothingStatus={smoothingStatus}
        deviceInfo={deviceInfo}
        onQuickDiagnosticLoad={(mode, val) => {
          managerRef.current?.sendQuickDiagnosticLoad(mode, val).catch(() => {});
        }}
      />

      {/* Full-Screen Athlete HUD Overlay */}
      <AthleteHudModal
        isOpen={athleteHudOpen}
        onClose={() => setAthleteHudOpen(false)}
        testState={testState}
        activeStage={activeStage}
        activeStageIndex={currentStageIdx}
        totalStages={activeStages.length}
        stageRemainingSec={stageRemainingSec}
        totalRemainingSec={totalRemainingSec}
        liveReading={liveReading}
        subject={subject}
        resistanceFactorPct={resistanceFactorPct}
        livePeakW={liveStats.peakW}
        liveMeanW={liveStats.meanW}
        liveFatigueIndexPct={liveStats.fatigueIndexPct ?? 0}
        audioEnabled={audioEnabled}
        onToggleAudio={handleToggleAudio}
        wakeLockActive={wakeLockActive}
        targetMaintainPowerW={activeRunContext === 'training' ? hiitTracker.targetPowerW : null}
        targetMaintainLabel={activeRunContext === 'training' ? hiitTracker.targetLabel : undefined}
        effort1PeakW={activeRunContext === 'training' ? hiitTracker.effort1PeakW : undefined}
        labName={labBranding.labName}
        showGuelphCrest={labBranding.showGuelphCrest}
        labLogoSrc={getActiveLabLogoSrc(labBranding) ?? undefined}
        blindedMode={blindedHud}
        onToggleBlinded={handleToggleBlindedHud}
        onStartTest={hudStartHandler}
        onSkipStage={handleSkipStage}
        onStopTest={() => finalizeTest(false)}
      />

      {/* About, Academic Citation & Custom Lab Header Settings Modal */}
      <AboutLabModal
        open={aboutModalTab !== null}
        initialTab={aboutModalTab ?? 'about'}
        onClose={() => setAboutModalTab(null)}
        branding={labBranding}
        onUpdateBranding={setLabBranding}
        autoUpdateEnabled={autoUpdateEnabled}
        onToggleAutoUpdate={handleToggleAutoUpdate}
        pwaUpdateReady={pwaUpdateReady}
        isTestRunning={testState === 'running'}
        onResetTrainerTips={() => {
          clearAcknowledgedTrainerSetups();
          setTrainerSetupAckTick((t) => t + 1);
        }}
      />

      {/* Operator Guide & Printable Quick-Start Lab SOP Modal */}
      <LabGuideModal
        open={labGuideOpen}
        onClose={() => setLabGuideOpen(false)}
        labBranding={labBranding}
      />

      {/* Steady-State Torque Verification & Reference Power Pedal Cross-Check */}
      <TorqueVerificationModal
        isOpen={torqueVerifyOpen}
        onClose={() => setTorqueVerifyOpen(false)}
        bikeState={bikeState}
        bikeName={bikeName}
        activeDriver={activeDriver}
        liveReading={liveReading}
        subjectWeightKg={subject.weightKg}
        resistanceFactorPct={resistanceFactorPct}
        calibration={calibration}
        onStartVerificationLoad={handleStartVerificationLoad}
        onSetVerificationErgWatts={handleSetVerificationErgWatts}
        onStopVerificationLoad={handleStopVerificationLoad}
        onApplyCalibratedGain={handleApplyCalibratedGain}
        onConnectSimulator={handleConnectSimulator}
        onOpenHardwareModal={handleOpenHardwareFromVerify}
        onRunningChange={setTorqueVerifyRunning}
        onQcStampUpdated={setLabQcStamp}
        deviceInfo={deviceInfo}
      />

      {/* Non-intrusive Offline Status Toast */}
      <OfflineIndicator />
    </div>
  );
}

function LiveMetricTile({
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

function truncateLabel(str: string, max: number): string {
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}
