export type ErgometerDriverType =
  | 'wahoo-ble'
  | 'lode-serial'
  | 'velotron-serial'
  | 'simulator';

export type WahooControlMode =
  | 'ftms-resistance'
  | 'wahoo-native-resistance'
  | 'dynamic-torque-erg';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export type StageType = 'warmup' | 'spinup' | 'sprint' | 'recovery' | 'cooldown';

export type StageLoadMode = 'bw-factor' | 'fixed-torque' | 'fixed-watts' | 'unloaded';

export interface ProtocolStage {
  id: string;
  name: string;
  type: StageType;
  durationSec: number;
  loadMode: StageLoadMode;
  /** Used when loadMode === 'bw-factor' (percentage of body weight, e.g. 7.5 or 9.0; null means inherit active test factor) */
  bwFactorPct: number | null;
  /** Used when loadMode === 'fixed-torque' (direct target crank torque in N·m, independent of % BW) */
  targetTorqueNm?: number;
  /** Used when loadMode === 'fixed-watts' */
  targetWatts: number;
}

export type ProtocolPresetMode = 'wingate-30s' | 'custom-intervals';

export interface ProtocolTemplate {
  id: string;
  name: string;
  description: string;
  mode: ProtocolPresetMode;
  stages: ProtocolStage[];
}

export interface SubjectProfile {
  name: string;
  subjectId: string;
  weightKg: number;
  weightUnit: 'kg' | 'lbs';
  crankLengthMm: number;
  seatHeightCm?: number | null;
  notes: string;
  sex?: 'M' | 'F' | 'Other' | '';
  ageYears?: number | null;
  virtualGear?: string;
  rpeBorg?: number | null;
  lactatePostMmol?: number | null;
  researcherInitials?: string;
}

export interface PowerPedalQcStamp {
  verifiedAtIso: string;
  protocolName: string;
  trainerName: string;
  referenceMeterName: string;
  meanBiasW: number;
  meanBiasPct: number;
  rmseW: number;
  verdict: 'pass' | 'caution' | 'recalibrate';
}

export interface LabQcStamp {
  torqueCheck?: {
    verifiedAtIso: string;
    errorPct: number;
    targetTorqueNm: number;
    measuredTorqueNm: number;
    applied: boolean;
  };
  powerPedalCheck?: PowerPedalQcStamp;
}

export interface TorqueVerificationSummary {
  verifiedAtIso: string;
  targetTorqueNm: number;
  measuredTorqueNm: number;
  meanCadenceRpm: number;
  errorPct: number;
  previousGainPctPerNm: number;
  recommendedGainPctPerNm: number;
  applied: boolean;
}

export interface DeviceHardwareInfo {
  manufacturer?: string;
  modelNumber?: string;
  firmwareRevision?: string;
  hardwareRevision?: string;
  softwareRevision?: string;
}

export interface TelemetryIntegrityQC {
  totalSprintSamples: number;
  freshPacketCount: number;
  freshPacketRatioPct: number;
  effectivePacketRateHz: number;
  maxPacketGapMs: number;
  dropoutFlag: boolean;
  tabHiddenDuringSprint: boolean;
  tabHiddenCount: number;
  tabHiddenDurationMs: number;
  maxTimerJitterMs: number;
}

export interface TelemetrySample {
  /** Milliseconds since test start */
  timestampMs: number;
  /** Seconds since test start */
  elapsedSec: number;
  /** Instantaneous power in Watts */
  powerW: number;
  /** Cadence in RPM */
  cadenceRpm: number;
  /** Heart rate in BPM (0 if no HR sensor connected) */
  heartRateBpm: number;
  /** Applied or calculated crank torque in N·m */
  torqueNm: number;
  /** Prescribed stage target crank torque in N·m (when running torque/Wingate load) */
  targetTorqueNm?: number;
  /** Active target wattage commanded by Constant-Torque (τ×ω) or ERG controller */
  commandedWatts?: number;
  /** Internal FTMS/Wahoo synthetic resistance percentage (0-100, legacy 0x04 Resistance Mode only) */
  resistancePct: number;
  /** Active stage index */
  stageIndex: number;
  /** Active stage type */
  stageType: StageType;
  /** Seconds elapsed inside the current stage */
  stageElapsedSec: number;
  /** True when a fresh power/cadence packet arrived since the previous recorded sample */
  isFreshPacket?: boolean;
  /** Age (ms) of the latest bike power/cadence packet at capture time */
  packetAgeMs?: number;
}

export interface SplitInterval {
  label: string;
  startSec: number;
  endSec: number;
  meanPowerW: number;
  relativePowerWkg: number;
  peakPowerW: number;
  meanCadenceRpm: number;
  meanHrBpm: number;
  workKj: number;
}

export interface SprintBlockSummary {
  sprintIndex: number;
  stageName: string;
  durationSec: number;
  peakPowerInstantW: number;
  peakPower5sW: number;
  peakPowerRelativeWkg: number;
  meanPowerW: number;
  meanPowerRelativeWkg: number;
  minPower5sW: number;
  minPowerInstantW?: number;
  fatigueIndexPct: number;
  fatigueIndexInstantPct?: number;
  fatigueSlopeWPerSec: number;
  fatigueSlopeRelWkgPerSec?: number;
  timeToPeakSec: number;
  totalWorkKj: number;
  workPerKgJ: number;
  peakCadenceRpm: number;
  meanCadenceRpm: number;
  peakHrBpm: number;
  meanHrBpm: number;
  splits5s: SplitInterval[];
}

export interface WingateAnalysis {
  /** Primary sprint summary (for 30s Wingate or first/aggregate sprint) */
  primary: SprintBlockSummary;
  /** All sprint blocks in the protocol (for repeated Wingate / custom intervals) */
  sprintBlocks: SprintBlockSummary[];
  /** Whole-session totals */
  sessionDurationSec: number;
  sessionTotalWorkKj: number;
  overallPeakPowerW: number;
  overallPeakCadenceRpm: number;
  overallPeakHrBpm: number;
}

export interface RecordedSession {
  id: string;
  createdAtIso: string;
  protocolName: string;
  protocolMode: ProtocolPresetMode;
  deviceType: ErgometerDriverType;
  deviceName: string;
  wahooControlMode?: WahooControlMode;
  subject: SubjectProfile;
  resistanceFactorPct: number;
  brakingForceN: number;
  monarkKp: number;
  targetCrankTorqueNm: number;
  stages: ProtocolStage[];
  samples: TelemetrySample[];
  analysis: WingateAnalysis;
  softwareVersion?: string;
  qcStamp?: LabQcStamp;
  deviceInfo?: DeviceHardwareInfo;
  telemetryQc?: TelemetryIntegrityQC;
}

export interface HardwareCommandEntry {
  id: string;
  timeStr: string;
  direction: 'TX' | 'RX' | 'INFO';
  protocol: string;
  payload: string;
}

export interface FtmsCapabilities {
  supportsResistance04: boolean;
  supportsPower05: boolean;
  supportsSim11: boolean;
  detectedKickrBike: boolean;
  rawFeatureHex?: string;
}

export interface ErgometerLiveReading {
  powerW: number;
  cadenceRpm: number;
  heartRateBpm: number;
  torqueNm: number;
  resistancePct: number;
  speedKph: number;
  timestampMs: number;
  /** Active target power (W) commanded by Constant-Torque Wingate loop (τ × ω) or ERG */
  commandedWatts?: number;
  /** Monotonic counter incremented on every genuine bike power/cadence telemetry packet */
  bikePacketSeq?: number;
  /** Timestamp (performance.now()) of the most recent bike power/cadence packet */
  lastBikePacketMs?: number;
}

export interface ErgometerCalibration {
  wahooControlMode: WahooControlMode;
  /** Maps N·m of target torque to FTMS/Wahoo resistance % (used only on trainers supporting 0x04/0x40 Resistance Mode) */
  wahooResistanceGainPctPerNm: number;
  /** Baseline unloaded resistance % during spin-up (used only in 0x04/0x40 mode) */
  unloadedResistancePct: number;
  /** Serial baud rate for Lode / Velotron */
  serialBaudRate: number;
  /** Sampling rate in Hz for recording telemetry (4 - 10 Hz) */
  sampleRateHz: number;
  /** Schema version so existing installs upgrade safely to KICKR Bike Constant-Torque default */
  calibrationVersion?: number;
}
