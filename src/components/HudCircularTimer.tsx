import React, { useMemo } from 'react';
import type { StageType } from '../types/ergometer';

interface HudCircularTimerProps {
  testState: 'idle' | 'running' | 'completed';
  stageType?: StageType;
  stageDurationSec: number;
  stageRemainingSec: number;
  totalRemainingSec: number;
  /** Larger visual scale when telemetry cards are hidden (e.g., Blinded Research Mode) */
  large?: boolean;
}

interface PhasePalette {
  gradStart: string;
  gradMid: string;
  gradEnd: string;
  glowColor: string;
  tickActive: string;
  labelClass: string;
  clockClass: string;
  accentHex: string;
}

function getPhasePalette(
  testState: 'idle' | 'running' | 'completed',
  stageType?: StageType
): PhasePalette {
  if (testState === 'completed') {
    return {
      gradStart: '#059669',
      gradMid: '#10B981',
      gradEnd: '#6EE7B7',
      glowColor: 'rgba(16, 185, 129, 0.55)',
      tickActive: '#34D399',
      labelClass: 'text-emerald-400',
      clockClass: 'text-emerald-300',
      accentHex: '#10B981',
    };
  }
  if (testState !== 'running') {
    return {
      gradStart: '#52525B',
      gradMid: '#71717A',
      gradEnd: '#A1A1AA',
      glowColor: 'rgba(161, 161, 170, 0.25)',
      tickActive: '#A1A1AA',
      labelClass: 'text-neutral-400',
      clockClass: 'text-neutral-200',
      accentHex: '#A1A1AA',
    };
  }
  if (stageType === 'sprint') {
    return {
      gradStart: '#9B1B2B',
      gradMid: '#E64559',
      gradEnd: '#FF7B8B',
      glowColor: 'rgba(230, 69, 89, 0.65)',
      tickActive: '#F87171',
      labelClass: 'text-[#FF7B8B]',
      clockClass: 'text-white',
      accentHex: '#E64559',
    };
  }
  if (stageType === 'spinup') {
    return {
      gradStart: '#D97706',
      gradMid: '#F5A623',
      gradEnd: '#FDE047',
      glowColor: 'rgba(245, 166, 35, 0.6)',
      tickActive: '#FBBF24',
      labelClass: 'text-[#F5A623]',
      clockClass: 'text-[#FDE047]',
      accentHex: '#F5A623',
    };
  }
  // Warm-up, recovery, cool-down
  return {
    gradStart: '#0284C7',
    gradMid: '#38BDF8',
    gradEnd: '#7DD3FC',
    glowColor: 'rgba(56, 189, 248, 0.5)',
    tickActive: '#38BDF8',
    labelClass: 'text-sky-400',
    clockClass: 'text-white',
    accentHex: '#38BDF8',
  };
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export const HudCircularTimer: React.FC<HudCircularTimerProps> = ({
  testState,
  stageType,
  stageDurationSec,
  stageRemainingSec,
  totalRemainingSec,
  large = false,
}) => {
  const safeDuration = Math.max(1, stageDurationSec);
  const elapsedSec =
    testState === 'completed'
      ? safeDuration
      : testState === 'running'
        ? Math.max(0, Math.min(safeDuration, safeDuration - stageRemainingSec))
        : 0;

  const progressRatio =
    testState === 'completed'
      ? 1
      : testState === 'running'
        ? Math.max(0, Math.min(1, elapsedSec / safeDuration))
        : 0;
  const progressPct = Math.round(progressRatio * 100);

  const isSprint = testState === 'running' && stageType === 'sprint';
  const isSpinup = testState === 'running' && stageType === 'spinup';
  const isFinalSprintKick = isSprint && stageRemainingSec <= 5 && stageRemainingSec > 0;

  const palette = getPhasePalette(testState, stageType);

  // SVG geometry (280x280 internal coordinate space)
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const mainRadius = 104;
  const circumference = 2 * Math.PI * mainRadius;
  const dashOffset = circumference * (1 - progressRatio);

  // Leading-edge glowing beacon position (starts at 12 o'clock = -PI/2, sweeps clockwise)
  const sweepAngleRad = -Math.PI / 2 + progressRatio * 2 * Math.PI;
  const tipX = cx + mainRadius * Math.cos(sweepAngleRad);
  const tipY = cy + mainRadius * Math.sin(sweepAngleRad);

  // Precompute 60 precision chronometer ticks around the outer perimeter
  const ticks = useMemo(() => {
    const count = 60;
    const list: Array<{
      index: number;
      ratio: number;
      isMajor: boolean;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }> = [];
    for (let i = 0; i < count; i++) {
      const ratio = i / count;
      const angle = -Math.PI / 2 + ratio * 2 * Math.PI;
      const isMajor = i % 5 === 0;
      const innerR = isMajor ? 123 : 127;
      const outerR = 134;
      list.push({
        index: i,
        ratio,
        isMajor,
        x1: cx + innerR * Math.cos(angle),
        y1: cy + innerR * Math.sin(angle),
        x2: cx + outerR * Math.cos(angle),
        y2: cy + outerR * Math.sin(angle),
      });
    }
    return list;
  }, [cx, cy]);

  // Split sector markers: 6 sectors (every 5s) on a 30s sprint, otherwise 4 quarters
  const splitMarkers = useMemo(() => {
    const sectors = isSprint && Math.round(safeDuration) === 30 ? 6 : 4;
    const markers: Array<{ x1: number; y1: number; x2: number; y2: number; ratio: number }> = [];
    for (let i = 0; i < sectors; i++) {
      const ratio = i / sectors;
      const angle = -Math.PI / 2 + ratio * 2 * Math.PI;
      markers.push({
        ratio,
        x1: cx + 85 * Math.cos(angle),
        y1: cy + 85 * Math.sin(angle),
        x2: cx + 92 * Math.cos(angle),
        y2: cy + 92 * Math.sin(angle),
      });
    }
    return markers;
  }, [cx, cy, isSprint, safeDuration]);

  // Primary countdown readout inside the dial
  let primaryReadout = formatClock(totalRemainingSec);
  let readoutUnit = '';
  let topLabel = 'TEST DURATION';

  if (testState === 'running') {
    if (isSpinup) {
      primaryReadout = `${Math.max(1, Math.ceil(stageRemainingSec))}`;
      readoutUnit = 's';
      topLabel = 'LOAD DROP IN';
    } else if (isSprint) {
      primaryReadout = stageRemainingSec.toFixed(1);
      readoutUnit = 's';
      topLabel = isFinalSprintKick ? 'FINAL PUSH' : 'TIME LEFT';
    } else {
      primaryReadout = formatClock(stageRemainingSec);
      topLabel = 'TIME LEFT';
    }
  } else if (testState === 'completed') {
    primaryReadout = '0.0';
    readoutUnit = 's';
    topLabel = 'COMPLETE';
  }

  return (
    <div
      className={`relative flex items-center justify-center shrink-0 select-none ${
        large
          ? 'w-[250px] h-[250px] sm:w-[296px] sm:h-[296px]'
          : 'w-[220px] h-[220px] sm:w-[258px] sm:h-[258px]'
      }`}
      aria-label={`Stage timer: ${primaryReadout}${readoutUnit} remaining, ${progressPct}% complete`}
    >
      {/* Subtle ambient radial aura behind dial during active sprint/spin-up */}
      {testState === 'running' && (
        <div
          className={`absolute inset-4 rounded-full blur-2xl pointer-events-none transition-opacity duration-300 ${
            isFinalSprintKick ? 'opacity-55 animate-pulse' : 'opacity-30'
          }`}
          style={{
            background: `radial-gradient(circle, ${palette.accentHex} 0%, transparent 72%)`,
          }}
        />
      )}

      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full h-full overflow-visible relative z-10"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="hud-dial-sweep-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.gradStart} />
            <stop offset="55%" stopColor={palette.gradMid} />
            <stop offset="100%" stopColor={palette.gradEnd} />
          </linearGradient>

          <radialGradient id="hud-dial-face-grad" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stopColor="#1B1B22" />
            <stop offset="100%" stopColor="#0C0C10" />
          </radialGradient>

          <filter id="hud-arc-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="3.5" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Inner dark chronometer face */}
        <circle
          cx={cx}
          cy={cy}
          r={88}
          fill="url(#hud-dial-face-grad)"
          stroke="#25252E"
          strokeWidth="1.25"
        />

        {/* Subtle split-sector index notches inside the dial */}
        {splitMarkers.map((m, idx) => {
          const passed = progressRatio >= m.ratio && (testState === 'running' || testState === 'completed');
          return (
            <line
              key={idx}
              x1={m.x1}
              y1={m.y1}
              x2={m.x2}
              y2={m.y2}
              stroke={passed ? palette.tickActive : '#32323D'}
              strokeWidth="1.75"
              strokeLinecap="round"
              opacity={passed ? 0.9 : 0.6}
            />
          );
        })}

        {/* 60 Outer Chronometer Ticks */}
        {ticks.map((t) => {
          const isPassed =
            testState === 'completed' || (testState === 'running' && progressRatio >= t.ratio);
          return (
            <line
              key={t.index}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={isPassed ? palette.tickActive : t.isMajor ? '#3F3F4C' : '#262630'}
              strokeWidth={t.isMajor ? 2 : 1.15}
              strokeLinecap="round"
              opacity={isPassed ? (t.isMajor ? 0.95 : 0.7) : 0.85}
            />
          );
        })}

        {/* Main Progress Ring Base Track (Remaining Time) */}
        <circle
          cx={cx}
          cy={cy}
          r={mainRadius}
          fill="none"
          stroke="#1E1E26"
          strokeWidth="15"
        />

        {/* Thin crisp edge guide on track */}
        <circle
          cx={cx}
          cy={cy}
          r={mainRadius}
          fill="none"
          stroke="#2B2B36"
          strokeWidth="1"
          strokeDasharray="2 6"
          opacity="0.7"
        />

        {/* Swept Elapsed Progress Arc */}
        {progressRatio > 0.002 && (
          <circle
            cx={cx}
            cy={cy}
            r={mainRadius}
            fill="none"
            stroke="url(#hud-dial-sweep-grad)"
            strokeWidth="15"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${cx} ${cy})`}
            filter="url(#hud-arc-glow)"
            style={{ transition: 'stroke-dashoffset 120ms linear' }}
          />
        )}

        {/* Luminous Leading-Edge Beacon Orb */}
        {testState === 'running' && progressRatio > 0.005 && progressRatio < 0.998 && (
          <g>
            <circle
              cx={tipX}
              cy={tipY}
              r={isFinalSprintKick ? 12 : 9.5}
              fill={palette.accentHex}
              opacity={isFinalSprintKick ? 0.45 : 0.3}
            />
            <circle
              cx={tipX}
              cy={tipY}
              r={5.25}
              fill="#FFFFFF"
              stroke={palette.accentHex}
              strokeWidth="2.2"
            />
          </g>
        )}
      </svg>

      {/* Center High-Contrast Readout Overlay */}
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center pointer-events-none px-8">
        <span
          className={`text-[10px] sm:text-[11px] font-mono font-semibold uppercase tracking-[0.18em] ${palette.labelClass}`}
        >
          {topLabel}
        </span>

        <div
          className={`mt-0.5 flex items-baseline justify-center font-mono font-bold tabular-nums leading-none tracking-tight ${palette.clockClass} ${
            isSpinup
              ? large
                ? 'text-6xl sm:text-7xl'
                : 'text-5xl sm:text-6xl'
              : large
                ? 'text-5xl sm:text-6xl'
                : 'text-4xl sm:text-5xl'
          }`}
        >
          <span>{primaryReadout}</span>
          {readoutUnit && (
            <span className="text-xl sm:text-2xl font-normal text-neutral-400 ml-0.5">
              {readoutUnit}
            </span>
          )}
        </div>

        <div className="mt-2 pt-1.5 border-t border-neutral-800/90 flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-neutral-400">
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: palette.accentHex }}
          />
          {testState === 'running' ? (
            <span>
              <strong className="text-neutral-200 font-semibold">{progressPct}%</strong> gone
            </span>
          ) : testState === 'completed' ? (
            <span className="text-emerald-400 font-semibold">100% done</span>
          ) : (
            <span>Ready</span>
          )}
        </div>
      </div>
    </div>
  );
};
