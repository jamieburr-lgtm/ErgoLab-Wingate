/**
 * WingateLab Golden Reference Validation Suite
 *
 * Verifies that WingateLab's biomechanical load, Bar-Or Wingate anaerobic power,
 * work integration, and torque fidelity QC (RMSE + early/late phase lag) formulas
 * reproduce the published reference outputs to the exact decimal place.
 *
 * Run via: npm run verify-math
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RecordedSession } from '../src/types/ergometer';
import {
  analyzeWingateSession,
  calculateWingateLoad,
  computeSprintTorqueFidelity,
} from '../src/utils/wingatePhysics';

interface ExpectedDatasetResult {
  file: string;
  description: string;
  load: {
    brakingForceN: number;
    monarkKp: number;
    crankTorqueNm: number;
  };
  primary: {
    peakPower5sW: number;
    peakPowerRelativeWkg: number;
    peakPowerInstantW: number;
    timeToPeakSec: number;
    meanPowerW: number;
    meanPowerRelativeWkg: number;
    minPower5sW: number;
    fatigueIndexPct: number;
    fatigueIndexInstantPct: number;
    fatigueSlopeWPerSec: number;
    totalWorkKj: number;
    workPerKgJ: number;
    peakCadenceRpm: number;
    meanCadenceRpm: number;
  };
  torqueQc: {
    targetTorqueNm: number;
    meanActualTorqueNm: number;
    stdDevTorqueNm: number;
    rmseNm: number;
    rmsePct: number;
    errorPct: number;
    earlyErrorPct: number | null;
    lateErrorPct: number | null;
    withinFivePctRatio: number;
    status: 'pass' | 'caution' | 'warning';
  };
}

interface ExpectedOutputsFile {
  schema: string;
  softwareVersion: string;
  datasets: ExpectedDatasetResult[];
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function assertEqual(label: string, actual: unknown, expected: unknown, failures: string[]): void {
  if (actual !== expected) {
    failures.push(`  MISMATCH ${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

function main(): void {
  const expectedPath = path.join(__dirname, 'expected_outputs.json');
  const expectedBundle = JSON.parse(fs.readFileSync(expectedPath, 'utf-8')) as ExpectedOutputsFile;

  console.log(`\nWingateLab Reference Math Verification (${expectedBundle.schema}, v${expectedBundle.softwareVersion})`);
  console.log('='.repeat(78));

  let totalChecks = 0;
  const allFailures: string[] = [];

  for (const spec of expectedBundle.datasets) {
    const fixturePath = path.join(__dirname, spec.file);
    const session = JSON.parse(fs.readFileSync(fixturePath, 'utf-8')) as RecordedSession;

    const load = calculateWingateLoad(session.subject.weightKg, session.resistanceFactorPct);
    const analysis = analyzeWingateSession(session.samples, session.stages, session.subject);
    const p = analysis.primary;
    const tq = computeSprintTorqueFidelity(
      session.samples,
      session.stages,
      Number(load.crankTorqueNm.toFixed(2)),
      0
    );

    const failures: string[] = [];

    const check = (key: string, actual: unknown, expected: unknown) => {
      totalChecks += 1;
      assertEqual(`${spec.file} :: ${key}`, actual, expected, failures);
    };

    check('load.brakingForceN', Number(load.brakingForceN.toFixed(2)), spec.load.brakingForceN);
    check('load.monarkKp', Number(load.monarkKp.toFixed(3)), spec.load.monarkKp);
    check('load.crankTorqueNm', Number(load.crankTorqueNm.toFixed(2)), spec.load.crankTorqueNm);

    check('primary.peakPower5sW', p.peakPower5sW, spec.primary.peakPower5sW);
    check('primary.peakPowerRelativeWkg', p.peakPowerRelativeWkg, spec.primary.peakPowerRelativeWkg);
    check('primary.peakPowerInstantW', p.peakPowerInstantW, spec.primary.peakPowerInstantW);
    check('primary.timeToPeakSec', p.timeToPeakSec, spec.primary.timeToPeakSec);
    check('primary.meanPowerW', p.meanPowerW, spec.primary.meanPowerW);
    check('primary.meanPowerRelativeWkg', p.meanPowerRelativeWkg, spec.primary.meanPowerRelativeWkg);
    check('primary.minPower5sW', p.minPower5sW, spec.primary.minPower5sW);
    check('primary.fatigueIndexPct', p.fatigueIndexPct, spec.primary.fatigueIndexPct);
    check('primary.fatigueIndexInstantPct', p.fatigueIndexInstantPct, spec.primary.fatigueIndexInstantPct);
    check('primary.fatigueSlopeWPerSec', p.fatigueSlopeWPerSec, spec.primary.fatigueSlopeWPerSec);
    check('primary.totalWorkKj', p.totalWorkKj, spec.primary.totalWorkKj);
    check('primary.workPerKgJ', p.workPerKgJ, spec.primary.workPerKgJ);
    check('primary.peakCadenceRpm', p.peakCadenceRpm, spec.primary.peakCadenceRpm);
    check('primary.meanCadenceRpm', p.meanCadenceRpm, spec.primary.meanCadenceRpm);

    if (!tq) {
      failures.push(`  MISMATCH ${spec.file} :: torqueQc returned null`);
    } else {
      check('torqueQc.targetTorqueNm', tq.targetTorqueNm, spec.torqueQc.targetTorqueNm);
      check('torqueQc.meanActualTorqueNm', tq.meanActualTorqueNm, spec.torqueQc.meanActualTorqueNm);
      check('torqueQc.stdDevTorqueNm', tq.stdDevTorqueNm, spec.torqueQc.stdDevTorqueNm);
      check('torqueQc.rmseNm', tq.rmseNm, spec.torqueQc.rmseNm);
      check('torqueQc.rmsePct', tq.rmsePct, spec.torqueQc.rmsePct);
      check('torqueQc.errorPct', tq.errorPct, spec.torqueQc.errorPct);
      check('torqueQc.earlyErrorPct', tq.earlyErrorPct, spec.torqueQc.earlyErrorPct);
      check('torqueQc.lateErrorPct', tq.lateErrorPct, spec.torqueQc.lateErrorPct);
      check('torqueQc.withinFivePctRatio', tq.withinFivePctRatio, spec.torqueQc.withinFivePctRatio);
      check('torqueQc.status', tq.status, spec.torqueQc.status);
    }

    if (failures.length === 0) {
      console.log(
        `[PASS] ${spec.file} | PP5s=${p.peakPower5sW}W (${p.peakPowerRelativeWkg} W/kg) | MP=${p.meanPowerW}W | FI=${p.fatigueIndexPct}% | Work=${p.totalWorkKj}kJ | Torque RMSE=${tq?.rmsePct}% (Early ${tq?.earlyErrorPct}%, Late ${tq?.lateErrorPct}%)`
      );
    } else {
      console.log(`[FAIL] ${spec.file}`);
      for (const f of failures) console.log(f);
      allFailures.push(...failures);
    }
  }

  console.log('-'.repeat(78));
  if (allFailures.length > 0) {
    console.error(`FAILED: ${allFailures.length} mismatch(es) across ${totalChecks} checks.\n`);
    process.exit(1);
  }
  console.log(`ALL ${totalChecks} REFERENCE CHECKS PASSED WITH ZERO DRIFT.\n`);
}

main();
