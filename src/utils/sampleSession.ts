import type { ProtocolStage, RecordedSession, SubjectProfile, TelemetrySample } from '../types/ergometer';
import { SOFTWARE_VERSION } from './labBranding';
import { analyzeWingateSession, calculateWingateLoad } from './wingatePhysics';

function computeTorqueNm(powerW: number, cadenceRpm: number): number {
  const omega = (2 * Math.PI * Math.max(1, cadenceRpm)) / 60;
  return powerW / omega;
}

/**
 * Generates a realistic, deterministic 30-second Wingate demo session (75.0 kg, 7.5% BW)
 * so first-time visitors, reviewers, and teaching labs can immediately explore Analysis,
 * Torque Fidelity QC, normative benchmarks, and printable Athlete PDFs before pairing a bike.
 */
export function createSampleWingateSession(idOnlyMode = false): RecordedSession {
  const subject: SubjectProfile = {
    name: idOnlyMode ? '' : 'Sample Athlete (Demo)',
    subjectId: 'DEMO-01',
    weightKg: 75.0,
    weightUnit: 'kg',
    crankLengthMm: 172.5,
    seatHeightCm: 74.5,
    sex: 'M',
    ageYears: 23,
    virtualGear: '50×15',
    researcherInitials: 'HPL',
    rpeBorg: 19,
    lactatePostMmol: 13.4,
    notes: 'Built-in sample 30s Wingate trial — delete anytime from Sessions Archive.',
  };

  const resistanceFactorPct = 7.5;
  const load = calculateWingateLoad(subject.weightKg, resistanceFactorPct);
  const targetTorque = load.crankTorqueNm;

  const stages: ProtocolStage[] = [
    {
      id: 'demo-spinup',
      name: 'Unloaded Spin-Up',
      type: 'spinup',
      durationSec: 10,
      loadMode: 'unloaded',
      bwFactorPct: null,
      targetWatts: 0,
    },
    {
      id: 'demo-sprint',
      name: '30s Wingate Sprint',
      type: 'sprint',
      durationSec: 30,
      loadMode: 'bw-factor',
      bwFactorPct: resistanceFactorPct,
      targetWatts: 0,
    },
    {
      id: 'demo-cooldown',
      name: 'Active Cool-Down',
      type: 'cooldown',
      durationSec: 15,
      loadMode: 'fixed-watts',
      bwFactorPct: null,
      targetWatts: 70,
    },
  ];

  const samples: TelemetrySample[] = [];
  const startWallMs = Date.now() - 60_000;
  const dt = 0.2; // 5 Hz logging

  // Deterministic micro-ripple so the trace looks authentically physiological without randomness
  const ripple = (t: number, amp: number) =>
    amp * (0.6 * Math.sin(t * 3.7) + 0.4 * Math.cos(t * 7.1));

  // 1. 10s Unloaded Spin-Up (0.0 -> 9.8s)
  for (let i = 0; i < 50; i++) {
    const t = Number((i * dt).toFixed(2));
    const frac = t / 10;
    const cadence = Number((88 + 58 * Math.pow(frac, 1.35) + ripple(t, 1.1)).toFixed(1));
    const power = Math.round(95 + 140 * Math.pow(frac, 1.5) + ripple(t, 5));
    const torque = computeTorqueNm(power, cadence);
    const hr = Math.round(112 + 16 * frac);
    samples.push({
      elapsedSec: t,
      stageElapsedSec: t,
      timestampMs: startWallMs + Math.round(t * 1000),
      stageIndex: 0,
      stageType: 'spinup',
      powerW: power,
      cadenceRpm: cadence,
      torqueNm: Number(torque.toFixed(2)),
      heartRateBpm: hr,
      resistancePct: 5,
      targetTorqueNm: 0,
      commandedWatts: 0,
      isFreshPacket: true,
      packetAgeMs: 180,
    });
  }

  // 2. 30s All-Out Wingate Sprint (10.0 -> 39.8s)
  for (let i = 0; i < 150; i++) {
    const stageT = Number((i * dt).toFixed(2));
    const elapsedSec = Number((10 + stageT).toFixed(2));
    // Realistic brief torque settle over first 0.6s, then tight constant torque tracking (~1% RMSE)
    const settle = stageT < 0.6 ? 0.92 + 0.08 * (stageT / 0.6) : 1.0;
    const actualTorque = targetTorque * settle + ripple(stageT, 0.55);
    // Cadence peaks around 156 RPM at ~1.6s, then decays exponentially to ~96 RPM
    const peakEnvelope =
      stageT < 1.6
        ? 144 + 12 * (stageT / 1.6)
        : 95 + 61 * Math.exp(-(stageT - 1.6) / 14.5);
    const cadence = Number(Math.max(88, peakEnvelope + ripple(stageT, 1.2)).toFixed(1));
    const power = Math.round((actualTorque * 2 * Math.PI * cadence) / 60);
    const hr = Math.round(128 + 53 * (1 - Math.exp(-stageT / 14)));
    samples.push({
      elapsedSec,
      stageElapsedSec: stageT,
      timestampMs: startWallMs + Math.round(elapsedSec * 1000),
      stageIndex: 1,
      stageType: 'sprint',
      powerW: power,
      cadenceRpm: cadence,
      torqueNm: Number(computeTorqueNm(power, cadence).toFixed(2)),
      heartRateBpm: hr,
      resistancePct: 64,
      targetTorqueNm: Number(targetTorque.toFixed(2)),
      commandedWatts: Math.round((targetTorque * 2 * Math.PI * cadence) / 60),
      isFreshPacket: true,
      packetAgeMs: 200,
    });
  }

  // 3. 15s Active Cool-Down (40.0 -> 54.8s)
  for (let i = 0; i < 75; i++) {
    const stageT = Number((i * dt).toFixed(2));
    const elapsedSec = Number((40 + stageT).toFixed(2));
    const frac = stageT / 15;
    const cadence = Number((84 - 14 * frac + ripple(stageT, 0.9)).toFixed(1));
    const power = Math.round(74 - 4 * frac + ripple(stageT, 3));
    const hr = Math.round(180 - 12 * frac);
    samples.push({
      elapsedSec,
      stageElapsedSec: stageT,
      timestampMs: startWallMs + Math.round(elapsedSec * 1000),
      stageIndex: 2,
      stageType: 'cooldown',
      powerW: power,
      cadenceRpm: cadence,
      torqueNm: Number(computeTorqueNm(power, cadence).toFixed(2)),
      heartRateBpm: hr,
      resistancePct: 12,
      targetTorqueNm: 0,
      commandedWatts: 70,
      isFreshPacket: true,
      packetAgeMs: 195,
    });
  }

  const analysis = analyzeWingateSession(samples, stages, subject);

  return {
    id: 'sample-wingate-demo-v1',
    createdAtIso: new Date().toISOString(),
    protocolName: 'Standard 30s Wingate (Sample Demo)',
    protocolMode: 'wingate-30s',
    deviceType: 'wahoo-ble',
    deviceName: 'KICKR BIKE PRO (Sample)',
    wahooControlMode: 'dynamic-torque-erg',
    subject,
    resistanceFactorPct,
    brakingForceN: Number(load.brakingForceN.toFixed(2)),
    monarkKp: Number(load.monarkKp.toFixed(3)),
    targetCrankTorqueNm: Number(targetTorque.toFixed(2)),
    stages,
    samples,
    analysis,
    softwareVersion: SOFTWARE_VERSION,
    deviceInfo: {
      manufacturer: 'Wahoo Fitness',
      modelNumber: 'KICKR BIKE PRO',
      firmwareRevision: '1.29.0',
      hardwareRevision: '2.0',
    },
    telemetryQc: {
      totalSprintSamples: 150,
      freshPacketCount: 150,
      freshPacketRatioPct: 100,
      effectivePacketRateHz: 5.0,
      maxPacketGapMs: 220,
      dropoutFlag: false,
      tabHiddenDuringSprint: false,
      tabHiddenCount: 0,
      tabHiddenDurationMs: 0,
      maxTimerJitterMs: 12,
    },
  };
}
