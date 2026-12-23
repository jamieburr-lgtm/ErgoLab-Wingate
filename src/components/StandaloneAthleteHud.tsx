import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AthleteHudModal } from './AthleteHudModal';
import { useWakeLock } from '../hooks/useWakeLock';
import {
  HUD_BROADCAST_CHANNEL,
  HUD_SNAPSHOT_STORAGE_KEY,
  loadHudSnapshot,
  type HudBroadcastMessage,
  type HudRemoteCommand,
  type HudSyncPayload,
} from '../utils/hudBroadcast';

const DEFAULT_PAYLOAD: HudSyncPayload = {
  testState: 'idle',
  activeStage: undefined,
  activeStageIndex: 0,
  totalStages: 4,
  stageRemainingSec: 30,
  totalRemainingSec: 300,
  liveReading: {
    powerW: 0,
    cadenceRpm: 0,
    heartRateBpm: 0,
    torqueNm: 0,
    resistancePct: 0,
    speedKph: 0,
    timestampMs: 0,
  },
  subject: {
    name: 'Waiting for Console…',
    subjectId: '',
    weightKg: 75,
    weightUnit: 'kg',
    crankLengthMm: 172.5,
    notes: '',
  },
  resistanceFactorPct: 7.5,
  livePeakW: 0,
  liveMeanW: 0,
  liveFatigueIndexPct: 0,
  audioEnabled: true,
  wakeLockActive: false,
  sentAtMs: 0,
};

export const StandaloneAthleteHud: React.FC = () => {
  const [payload, setPayload] = useState<HudSyncPayload>(() => loadHudSnapshot() ?? DEFAULT_PAYLOAD);
  const [lastReceivedMs, setLastReceivedMs] = useState<number>(() => {
    const snap = loadHudSnapshot();
    return snap && Date.now() - snap.sentAtMs < 5000 ? Date.now() : 0;
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Keep the second monitor awake while the Athlete HUD window is open
  const { isLocked: localWakeLock } = useWakeLock(true);

  useEffect(() => {
    document.title = 'Athlete HUD — WingateLab';
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(HUD_BROADCAST_CHANNEL);
      channelRef.current = channel;
      channel.onmessage = (event: MessageEvent<HudBroadcastMessage>) => {
        const msg = event.data;
        if (msg?.type === 'state' && msg.payload) {
          setPayload(msg.payload);
          setLastReceivedMs(Date.now());
        }
      };
      // Request an immediate state snapshot from the Researcher Console
      channel.postMessage({ type: 'hello' } satisfies HudBroadcastMessage);
    }

    // Fallback sync via localStorage storage event
    const handleStorage = (e: StorageEvent) => {
      if (e.key === HUD_SNAPSHOT_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as HudSyncPayload;
          if (parsed && typeof parsed.sentAtMs === 'number') {
            setPayload(parsed);
            setLastReceivedMs(Date.now());
          }
        } catch {
          // Ignore malformed snapshot
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    // Periodic hello/heartbeat check so link status stays accurate
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
      if (channelRef.current) {
        channelRef.current.postMessage({ type: 'hello' } satisfies HudBroadcastMessage);
      }
    }, 1800);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('storage', handleStorage);
      channel?.close();
      channelRef.current = null;
    };
  }, []);

  const sendCommand = useCallback((action: HudRemoteCommand) => {
    if (channelRef.current) {
      channelRef.current.postMessage({ type: 'command', action } satisfies HudBroadcastMessage);
    }
  }, []);

  const consoleLinked = lastReceivedMs > 0 && nowMs - lastReceivedMs < 5000;

  return (
    <AthleteHudModal
      isOpen
      standalone
      consoleLinked={consoleLinked}
      onClose={() => {}}
      testState={payload.testState}
      activeStage={payload.activeStage}
      activeStageIndex={payload.activeStageIndex}
      totalStages={payload.totalStages}
      stageRemainingSec={payload.stageRemainingSec}
      totalRemainingSec={payload.totalRemainingSec}
      liveReading={payload.liveReading}
      subject={payload.subject}
      resistanceFactorPct={payload.resistanceFactorPct}
      livePeakW={payload.livePeakW}
      liveMeanW={payload.liveMeanW}
      liveFatigueIndexPct={payload.liveFatigueIndexPct}
      audioEnabled={payload.audioEnabled}
      onToggleAudio={() => sendCommand('toggle-audio')}
      wakeLockActive={localWakeLock || payload.wakeLockActive}
      targetMaintainPowerW={payload.targetMaintainPowerW}
      targetMaintainLabel={payload.targetMaintainLabel}
      effort1PeakW={payload.effort1PeakW}
      labName={payload.labName}
      showGuelphCrest={payload.showGuelphCrest}
      labLogoSrc={payload.labLogoSrc}
      blindedMode={Boolean(payload.blindedMode)}
      onToggleBlinded={() => sendCommand('toggle-blinded')}
      onStartTest={() => sendCommand('start')}
      onSkipStage={() => sendCommand('skip')}
      onStopTest={() => sendCommand('stop')}
    />
  );
};
