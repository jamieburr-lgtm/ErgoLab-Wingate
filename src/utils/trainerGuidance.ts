import type { DeviceHardwareInfo, ErgometerDriverType } from '../types/ergometer';

export type TrainerBrandId =
  | 'wahoo'
  | 'elite'
  | 'tacx'
  | 'stages'
  | 'saris'
  | 'wattbike'
  | 'ftms-other'
  | 'serial-lab'
  | 'simulator'
  | 'disconnected';

export interface TrainerSmoothingGuidance {
  brandId: TrainerBrandId;
  /** Friendly detected brand/model label, e.g. "Elite Justo" or "Wahoo KICKR" */
  brandLabel: string;
  /** Manufacturer companion app name */
  companionApp: string;
  /** True when the brand is known to ship with smoothing enabled or adjustable in a companion app */
  requiresSmoothingCheck: boolean;
  /** Visual tone for setup cards */
  tone: 'action' | 'ready' | 'info';
  /** Concise single-line reminder for modal footers and tooltips */
  shortReminder: string;
  /** Clear headline for setup card or smoothing warning */
  headline: string;
  /** Easy-to-follow step-by-step instructions */
  steps: string[];
}

export function getTrainerSmoothingGuidance(params: {
  connected: boolean;
  bikeName?: string;
  activeDriver?: ErgometerDriverType | null;
  deviceInfo?: DeviceHardwareInfo | null;
}): TrainerSmoothingGuidance {
  const { connected, bikeName = '', activeDriver = null, deviceInfo = null } = params;

  if (!connected) {
    return {
      brandId: 'disconnected',
      brandLabel: 'Smart Trainer',
      companionApp: 'your trainer app',
      requiresSmoothingCheck: false,
      tone: 'info',
      shortReminder:
        'Turn OFF Power Smoothing (or set to 1) in your trainer’s app before testing.',
      headline: 'Trainer Power Smoothing Check',
      steps: [
        'Pair your ergometer to see brand-specific smoothing and calibration instructions.',
      ],
    };
  }

  if (activeDriver === 'simulator') {
    return {
      brandId: 'simulator',
      brandLabel: 'Bench Simulator',
      companionApp: 'Bench Simulator',
      requiresSmoothingCheck: false,
      tone: 'ready',
      shortReminder: 'Bench Simulator active — raw simulated wattage with natural pedal ripple.',
      headline: 'Bench Simulator Ready',
      steps: [],
    };
  }

  if (activeDriver === 'lode-serial' || activeDriver === 'velotron-serial') {
    const label = activeDriver === 'lode-serial' ? 'Lode Ergometer' : 'Velotron Ergometer';
    return {
      brandId: 'serial-lab',
      brandLabel: label,
      companionApp: 'Ergometer RS-232 Controller',
      requiresSmoothingCheck: false,
      tone: 'ready',
      shortReminder: `${label}: Direct serial telemetry — raw unsmoothed hardware wattage.`,
      headline: `${label} — Raw Hardware Output`,
      steps: ['Direct RS-232 telemetry streams raw ergometer wattage with no software smoothing.'],
    };
  }

  const haystack = [
    bikeName,
    deviceInfo?.manufacturer ?? '',
    deviceInfo?.modelNumber ?? '',
  ]
    .join(' ')
    .toLowerCase();

  // 1. Wahoo (KICKR Bike, KICKR, KICKR Core, KICKR Move, SNAP, ROLLR)
  if (
    haystack.includes('wahoo') ||
    haystack.includes('kickr') ||
    haystack.includes('rollr')
  ) {
    const modelLabel = haystack.includes('bike') ? 'Wahoo KICKR Bike' : 'Wahoo KICKR';
    return {
      brandId: 'wahoo',
      brandLabel: modelLabel,
      companionApp: 'Wahoo app',
      requiresSmoothingCheck: true,
      tone: 'action',
      shortReminder: `${modelLabel}: Turn ERG Mode Power Smoothing OFF in the Wahoo app.`,
      headline: `${modelLabel} — Turn ERG Power Smoothing OFF`,
      steps: [
        'Open the Wahoo app on your phone and select your KICKR.',
        'Switch "ERG Mode Power Smoothing" to OFF (saved permanently in bike firmware).',
        'Force-close the Wahoo app so it releases Bluetooth before testing here.',
      ],
    };
  }

  // 2. Elite (Justo, Justo 2, Direto, Direto XR, Suito, Avanti, Rivo, Tuo, Drivo, Nero)
  if (
    haystack.includes('elite') ||
    haystack.includes('justo') ||
    haystack.includes('direto') ||
    haystack.includes('suito') ||
    haystack.includes('avanti') ||
    haystack.includes('rivo') ||
    haystack.includes('drivo') ||
    haystack.includes('tuo')
  ) {
    const modelLabel = haystack.includes('justo')
      ? 'Elite Justo'
      : haystack.includes('direto')
        ? 'Elite Direto'
        : haystack.includes('suito')
          ? 'Elite Suito'
          : 'Elite Trainer';
    return {
      brandId: 'elite',
      brandLabel: modelLabel,
      companionApp: 'Elite myETraining app',
      requiresSmoothingCheck: true,
      tone: 'action',
      shortReminder: `${modelLabel}: Set Power Smoothing to 1 (off) in the Elite myETraining app.`,
      headline: `${modelLabel} — Set Power Smoothing to 1`,
      steps: [
        'Open the Elite myETraining app and connect to your trainer.',
        'Go to Configuration → Power Smoothing and set it to 1 (minimum / off) so sprint peaks are not blunted.',
        'Close myETraining completely before pairing here (the setting stays saved on the trainer).',
      ],
    };
  }

  // 3. Tacx / Garmin (NEO 2T, NEO 3M, NEO Bike, FLUX S / 2)
  if (
    haystack.includes('tacx') ||
    haystack.includes('neo') ||
    haystack.includes('flux') ||
    haystack.includes('garmin')
  ) {
    const modelLabel = haystack.includes('neo')
      ? 'Tacx NEO'
      : haystack.includes('flux')
        ? 'Tacx FLUX'
        : 'Tacx / Garmin Trainer';
    return {
      brandId: 'tacx',
      brandLabel: modelLabel,
      companionApp: 'Tacx Training app',
      requiresSmoothingCheck: false,
      tone: 'ready',
      shortReminder: `${modelLabel}: Streams raw unsmoothed power by default — no smoothing toggle needed.`,
      headline: `${modelLabel} — Ready for Raw Power`,
      steps: [
        'Tacx trainers stream raw wattage without artificial ERG smoothing.',
        'Keep the Tacx Training app closed during testing so Bluetooth stays dedicated to WingateLab.',
      ],
    };
  }

  // 4. Stages (SB20 Smart Bike)
  if (haystack.includes('stages') || haystack.includes('sb20')) {
    return {
      brandId: 'stages',
      brandLabel: 'Stages Smart Bike',
      companionApp: 'Stages Link app',
      requiresSmoothingCheck: false,
      tone: 'ready',
      shortReminder: 'Stages: Streams raw crank power by default — zero-offset in Stages Link before testing.',
      headline: 'Stages Smart Bike — Ready for Raw Power',
      steps: [
        'Stages bikes stream raw power without artificial ERG smoothing.',
        'Run a quick Zero-Offset in the Stages Link app before testing, then close the app.',
      ],
    };
  }

  // 5. Saris / CycleOps (H3, H4, Hammer, M2)
  if (
    haystack.includes('saris') ||
    haystack.includes('cycleops') ||
    haystack.includes('hammer') ||
    /\bh[234]\b/.test(haystack)
  ) {
    return {
      brandId: 'saris',
      brandLabel: 'Saris Trainer',
      companionApp: 'Saris app',
      requiresSmoothingCheck: false,
      tone: 'ready',
      shortReminder: 'Saris: Streams raw FTMS power — run a spin-down in the Saris app after warm-up if needed.',
      headline: 'Saris Trainer — Raw FTMS Power',
      steps: [
        'Saris trainers report raw wattage over Bluetooth without artificial ERG smoothing.',
        'Close the Saris app after any spin-down calibration so Bluetooth stays free.',
      ],
    };
  }

  // 6. Wattbike (Atom, Proton, Pro)
  if (haystack.includes('wattbike') || haystack.includes('atom')) {
    return {
      brandId: 'wattbike',
      brandLabel: 'Wattbike',
      companionApp: 'Wattbike Hub app',
      requiresSmoothingCheck: false,
      tone: 'ready',
      shortReminder: 'Wattbike: Streams raw power by default — close Wattbike Hub before pairing here.',
      headline: 'Wattbike — Ready for Raw Power',
      steps: [
        'Wattbike streams raw power without artificial ERG smoothing.',
        'Close the Wattbike Hub app before testing so it does not compete for Bluetooth.',
      ],
    };
  }

  // 7. Other FTMS smart trainers (Zwift Hub, JetBlack, Van Rysel, Magene, ThinkRider, etc.)
  const detectedName = deviceInfo?.manufacturer || bikeName || 'FTMS Smart Trainer';
  return {
    brandId: 'ftms-other',
    brandLabel: detectedName,
    companionApp: 'your trainer’s companion app',
    requiresSmoothingCheck: true,
    tone: 'info',
    shortReminder: `${detectedName}: Confirm Power Smoothing / ERG Smoothing is OFF (or set to 1) in your trainer’s app.`,
    headline: `${detectedName} — Verify Power Smoothing Is Off`,
    steps: [
      'Open your trainer’s companion app once and turn OFF Power Smoothing / ERG Smoothing (or set smoothing to 1).',
      'Close the companion app completely so it releases Bluetooth, then run the 20s Torque Verification check.',
    ],
  };
}

const TRAINER_ACK_STORAGE_KEY = 'wingatelab_trainer_setup_ack_v1';

export function buildTrainerAckKey(bikeName: string, brandId: TrainerBrandId): string {
  return `${brandId}:${(bikeName || '').trim().toLowerCase()}`;
}

export function isTrainerSetupAcknowledged(ackKey: string): boolean {
  try {
    const raw = window.localStorage.getItem(TRAINER_ACK_STORAGE_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) && list.includes(ackKey);
  } catch {
    return false;
  }
}

export function acknowledgeTrainerSetup(ackKey: string): void {
  try {
    const raw = window.localStorage.getItem(TRAINER_ACK_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    if (!list.includes(ackKey)) {
      list.push(ackKey);
      window.localStorage.setItem(TRAINER_ACK_STORAGE_KEY, JSON.stringify(list.slice(-30)));
    }
  } catch {
    // Ignore storage failures
  }
}

export function clearAcknowledgedTrainerSetups(): void {
  try {
    window.localStorage.removeItem(TRAINER_ACK_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}
