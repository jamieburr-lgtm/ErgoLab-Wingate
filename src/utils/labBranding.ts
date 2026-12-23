import type { LabQcStamp, PowerPedalQcStamp, TorqueVerificationSummary } from '../types/ergometer';

export type LabBrandingPreset = 'neutral' | 'guelph-hpl' | 'custom';

export interface LabBrandingConfig {
  preset: LabBrandingPreset;
  /** Displayed on printed participant reports, Athlete HUD, and CSV exports (blank defaults to "WingateLab") */
  labName: string;
  /** Optional department or institution line on printed participant reports */
  labSubtitle: string;
  /** When enabled (e.g., on Guelph HPL lab PCs), renders the Guelph HPL crest on reports and Athlete HUD */
  showGuelphCrest: boolean;
  /** Optional custom laboratory logo PNG data URL uploaded locally by an adopting lab */
  customLogoDataUrl?: string;
}

const STORAGE_KEY = 'wingatelab_branding_v1';
const QC_STAMP_STORAGE_KEY = 'wingatelab_qc_stamp_v1';

export const SOFTWARE_NAME = 'WingateLab';
export const SOFTWARE_VERSION = '1.0.0';
export const ORIGIN_LAB_FULL =
  'Human Performance & Health Research Laboratory, University of Guelph';
export const ORIGIN_LAB_SHORT = 'Guelph HPL';
export const GUELPH_CREST_SRC = '/assets/aistudio/HPL_Logo_847fa1d2.jpg';
export const COMPANION_TT_URL = 'https://ergolab-tt.ai.studio/';
export const SOFTWARE_ATTRIBUTION_LINE =
  `Generated with WingateLab v${SOFTWARE_VERSION} · Designed by Jamie Burr · Human Performance & Health Research Laboratory, University of Guelph`;

export const DEFAULT_LAB_BRANDING: LabBrandingConfig = {
  preset: 'neutral',
  labName: '',
  labSubtitle: '',
  showGuelphCrest: false,
  customLogoDataUrl: undefined,
};

export const GUELPH_HPL_PRESET: LabBrandingConfig = {
  preset: 'guelph-hpl',
  labName: 'University of Guelph — Human Performance & Health Research Laboratory',
  labSubtitle: 'Guelph HPL · Anaerobic Performance Testing',
  showGuelphCrest: true,
  customLogoDataUrl: undefined,
};

export function loadLabBranding(): LabBrandingConfig {
  if (typeof window === 'undefined') return DEFAULT_LAB_BRANDING;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LAB_BRANDING;
    const parsed = JSON.parse(raw) as Partial<LabBrandingConfig>;
    const validLogo =
      typeof parsed.customLogoDataUrl === 'string' &&
      parsed.customLogoDataUrl.startsWith('data:image/png;base64,')
        ? parsed.customLogoDataUrl
        : undefined;
    return {
      preset:
        parsed.preset === 'guelph-hpl' || parsed.preset === 'custom'
          ? parsed.preset
          : 'neutral',
      labName: typeof parsed.labName === 'string' ? parsed.labName : '',
      labSubtitle: typeof parsed.labSubtitle === 'string' ? parsed.labSubtitle : '',
      showGuelphCrest: Boolean(parsed.showGuelphCrest),
      customLogoDataUrl: validLogo,
    };
  } catch {
    return DEFAULT_LAB_BRANDING;
  }
}

export function saveLabBranding(config: LabBrandingConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getDisplayLabTitle(config: LabBrandingConfig): string {
  const trimmed = config.labName.trim();
  return trimmed.length > 0 ? trimmed : SOFTWARE_NAME;
}

export function getActiveLabLogoSrc(config: LabBrandingConfig): string | null {
  if (config.customLogoDataUrl && config.customLogoDataUrl.startsWith('data:image/png;base64,')) {
    return config.customLogoDataUrl;
  }
  if (config.showGuelphCrest) {
    return GUELPH_CREST_SRC;
  }
  return null;
}

/**
 * Safely rasterizes and scales an uploaded lab logo image (PNG, JPG, WebP, SVG)
 * into a compact PNG data URL suitable for offline localStorage persistence.
 */
export function processLabLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a PNG, JPG, WebP, or SVG image file.'));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error('Image file is larger than 4 MB. Please pick a smaller logo.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 280;
        const maxH = 120;
        const scale = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Could not initialize image processor.');
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const pngDataUrl = canvas.toDataURL('image/png');
        resolve(pngDataUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to process logo image.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode this image file. Try a standard PNG or JPG logo.'));
    };
    img.src = objectUrl;
  });
}

export function getApaCitation(): string {
  const year = new Date().getFullYear();
  return `Burr, J., & Human Performance & Health Research Laboratory, University of Guelph. (${year}). WingateLab (Version ${SOFTWARE_VERSION}): Offline anaerobic ergometer controller and telemetry suite [Computer software]. University of Guelph.`;
}

export function getBibtexCitation(): string {
  const year = new Date().getFullYear();
  return `@software{burr_wingatelab_${year},
  author       = {Burr, Jamie and {Human Performance \\& Health Research Laboratory, University of Guelph}},
  title        = {{WingateLab}: Offline Anaerobic Ergometer Controller and Telemetry Suite},
  version      = {${SOFTWARE_VERSION}},
  year         = {${year}},
  institution  = {University of Guelph},
  note         = {Browser-based Web Bluetooth FTMS and Serial ergometer testing and sprint-interval training software}
}`;
}

export function loadLabQcStamp(): LabQcStamp | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(QC_STAMP_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as LabQcStamp;
    if (!parsed || (!parsed.torqueCheck && !parsed.powerPedalCheck)) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

export function saveLabQcStamp(stamp: LabQcStamp): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QC_STAMP_STORAGE_KEY, JSON.stringify(stamp));
  } catch {
    // Ignore storage errors
  }
}

export function recordTorqueQcStamp(summary: TorqueVerificationSummary): LabQcStamp {
  const existing = loadLabQcStamp() ?? {};
  const next: LabQcStamp = {
    ...existing,
    torqueCheck: {
      verifiedAtIso: summary.verifiedAtIso,
      errorPct: summary.errorPct,
      targetTorqueNm: summary.targetTorqueNm,
      measuredTorqueNm: summary.measuredTorqueNm,
      applied: summary.applied,
    },
  };
  saveLabQcStamp(next);
  return next;
}

export function recordPowerPedalQcStamp(pedalQc: PowerPedalQcStamp): LabQcStamp {
  const existing = loadLabQcStamp() ?? {};
  const next: LabQcStamp = {
    ...existing,
    powerPedalCheck: pedalQc,
  };
  saveLabQcStamp(next);
  return next;
}

export function formatQcStampLine(stamp?: LabQcStamp): string | null {
  if (!stamp) return null;
  const parts: string[] = [];
  if (stamp.torqueCheck) {
    const d = stamp.torqueCheck.verifiedAtIso.slice(0, 10);
    const sign = stamp.torqueCheck.errorPct > 0 ? '+' : '';
    parts.push(`Torque QC ${d} (${sign}${stamp.torqueCheck.errorPct.toFixed(1)}%)`);
  }
  if (stamp.powerPedalCheck) {
    const d = stamp.powerPedalCheck.verifiedAtIso.slice(0, 10);
    const sign = stamp.powerPedalCheck.meanBiasPct > 0 ? '+' : '';
    const verdict = stamp.powerPedalCheck.verdict.toUpperCase();
    parts.push(
      `Pedal QC ${d} vs ${stamp.powerPedalCheck.referenceMeterName} (${sign}${stamp.powerPedalCheck.meanBiasPct.toFixed(1)}%, ${verdict})`
    );
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}
