import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Building2,
  Check,
  Coffee,
  Copy,
  ExternalLink,
  ImagePlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  COMPANION_TT_URL,
  DEFAULT_LAB_BRANDING,
  GUELPH_HPL_PRESET,
  ORIGIN_LAB_FULL,
  SOFTWARE_NAME,
  SOFTWARE_VERSION,
  getActiveLabLogoSrc,
  getApaCitation,
  getBibtexCitation,
  getDisplayLabTitle,
  processLabLogoFile,
  type LabBrandingConfig,
} from '../utils/labBranding';
import { isAnalyticsOptedOut, setAnalyticsOptOut, trackEvent } from '../utils/analytics';
import { applyPendingPwaUpdate } from '../utils/pwaUpdate';

export type AboutLabModalTab = 'about' | 'branding';

interface AboutLabModalProps {
  open: boolean;
  initialTab?: AboutLabModalTab;
  onClose: () => void;
  branding: LabBrandingConfig;
  onUpdateBranding: (next: LabBrandingConfig) => void;
  autoUpdateEnabled: boolean;
  onToggleAutoUpdate: (enabled: boolean) => void;
  pwaUpdateReady?: boolean;
  isTestRunning?: boolean;
  onResetTrainerTips?: () => void;
}

export const AboutLabModal: React.FC<AboutLabModalProps> = ({
  open,
  initialTab = 'about',
  onClose,
  branding,
  onUpdateBranding,
  autoUpdateEnabled,
  onToggleAutoUpdate,
  pwaUpdateReady = false,
  isTestRunning = false,
  onResetTrainerTips,
}) => {
  const [tab, setTab] = useState<AboutLabModalTab>(initialTab);
  const [copiedKey, setCopiedKey] = useState<'apa' | 'bibtex' | null>(null);
  const [analyticsOptOut, setAnalyticsOptOutState] = useState<boolean>(() => isAnalyticsOptedOut());
  const [logoError, setLogoError] = useState<string | null>(null);
  const [trainerTipsResetDone, setTrainerTipsResetDone] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setCopiedKey(null);
      setLogoError(null);
      setAnalyticsOptOutState(isAnalyticsOptedOut());
    }
  }, [open, initialTab]);

  const handleToggleAnalytics = () => {
    const nextOptOut = !analyticsOptOut;
    setAnalyticsOptOut(nextOptOut);
    setAnalyticsOptOutState(nextOptOut);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    try {
      const pngDataUrl = await processLabLogoFile(file);
      onUpdateBranding({
        ...branding,
        preset: 'custom',
        showGuelphCrest: false,
        customLogoDataUrl: pngDataUrl,
      });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Could not load logo image.');
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const apaCitation = getApaCitation();
  const bibtexCitation = getBibtexCitation();

  const handleCopy = async (text: string, key: 'apa' | 'bibtex') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      // Fallback if clipboard API unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/70 backdrop-blur-xs p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="About WingateLab and Lab Header Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-lg bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header & Segmented Tabs */}
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 rounded-md bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setTab('about')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'about'
                  ? 'bg-white dark:bg-[#1C1C22] text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              About &amp; Cite
            </button>
            <button
              type="button"
              onClick={() => setTab('branding')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'branding'
                  ? 'bg-white dark:bg-[#1C1C22] text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Custom Lab Header
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {tab === 'about' ? (
            <>
              {/* Origin Attribution */}
              <div className="flex items-start gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
                <div className="bg-white rounded-md px-2.5 py-2 border border-neutral-200 dark:border-neutral-700 shrink-0">
                  <img
                    src="/assets/aistudio/HPL_Logo_847fa1d2.jpg"
                    alt={ORIGIN_LAB_FULL}
                    referrerPolicy="no-referrer"
                    className="h-12 w-auto object-contain block"
                  />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                    {SOFTWARE_NAME}
                  </h2>
                  <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    Browser-based Wingate anaerobic test controller, sprint-interval training suite,
                    and real-time ergometer telemetry analyzer for smart trainers and laboratory
                    ergometers (Wahoo KICKR Bike, FTMS, Lode, Velotron).
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-1">
                    Designed by{' '}
                    <span className="font-medium text-neutral-700 dark:text-neutral-200">
                      Jamie Burr
                    </span>{' '}
                    ·{' '}
                    <span className="font-medium text-neutral-700 dark:text-neutral-200">
                      Human Performance &amp; Health Research Laboratory
                    </span>
                    , University of Guelph.
                  </p>
                </div>
              </div>

              {/* Open Lab Adoption Note */}
              <div className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1.5 leading-relaxed">
                <div className="font-semibold text-neutral-900 dark:text-white">
                  Built for Multi-Lab Use &amp; Local Privacy
                </div>
                <p>
                  All hardware control, torque calculations, and participant records stay strictly
                  local in your browser—no cloud accounts or participant telemetry ever leave this
                  workstation. Adopting labs can set their own lab name for participant reports and
                  the Athlete HUD under{' '}
                  <button
                    type="button"
                    onClick={() => setTab('branding')}
                    className="text-[#9B1B2B] dark:text-[#E64559] font-medium hover:underline"
                  >
                    Custom Lab Header
                  </button>
                  .
                </p>
              </div>

              {/* How to Cite */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-neutral-900 dark:text-white">
                    Suggested Academic Citation
                  </h3>
                  <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                    Research &amp; Methods Attribution
                  </span>
                </div>

                {/* APA Block */}
                <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                      APA Style
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(apaCitation, 'apa')}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white transition-colors"
                    >
                      {copiedKey === 'apa' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy APA
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed select-all">
                    {apaCitation}
                  </p>
                </div>

                {/* BibTeX Block */}
                <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                      BibTeX
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(bibtexCitation, 'bibtex')}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white transition-colors"
                    >
                      {copiedKey === 'bibtex' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy BibTeX
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-neutral-700 dark:text-neutral-300 overflow-x-auto leading-relaxed select-all">
                    {bibtexCitation}
                  </pre>
                </div>
              </div>

              {/* Companion App — ErgoLab TT */}
              <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    More from the ErgoLab Suite
                  </div>
                  <div className="text-xs font-semibold text-neutral-900 dark:text-white">
                    ErgoLab TT — Time Trial Ergometer Controller
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                    Also run self-paced lab cycling Time Trials? ErgoLab TT works with the same
                    smart trainers and installs side-by-side for offline PC use.
                  </p>
                </div>
                <a
                  href={COMPANION_TT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackEvent('companion_app_clicked', {
                      target: 'ergolab_tt',
                      source: 'about_modal',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141418] text-[11px] font-semibold text-neutral-800 dark:text-neutral-200 hover:border-[#9B1B2B] dark:hover:border-[#E64559] hover:text-[#9B1B2B] dark:hover:text-[#E64559] transition-colors whitespace-nowrap shrink-0"
                >
                  Open ErgoLab TT
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* Privacy-First Analytics Opt-Out Toggle */}
              <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 p-3 flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    Anonymous Usage Analytics
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                    Cookie-free aggregate counts (app launches, installs, completed tests, exports)
                    via Umami so we can understand lab adoption. No participant names, IDs, or
                    physiological data are ever sent.
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!analyticsOptOut}
                    aria-label="Toggle anonymous usage analytics"
                    onClick={handleToggleAnalytics}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#9B1B2B]/50 ${
                      !analyticsOptOut
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-neutral-300 dark:bg-neutral-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        !analyticsOptOut ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                  <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
                    {analyticsOptOut ? 'Opted out' : 'Enabled'}
                  </span>
                </div>
              </div>

              {/* Automatic Updates / Study Version Freeze Toggle */}
              <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 p-3 flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                    <RefreshCw className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    Automatic Updates
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                    Applies new releases automatically when idle (never mid-test). Pause during
                    an active trial or longitudinal study to keep this PC locked on v{SOFTWARE_VERSION}.
                  </p>
                  {pwaUpdateReady && !isTestRunning && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => applyPendingPwaUpdate(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold transition-colors"
                      >
                        <RefreshCw className="w-3 h-3" />
                        New build ready — Apply &amp; Reload
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoUpdateEnabled}
                    aria-label="Toggle automatic software updates"
                    onClick={() => onToggleAutoUpdate(!autoUpdateEnabled)}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#9B1B2B]/50 ${
                      autoUpdateEnabled
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-neutral-300 dark:bg-neutral-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        autoUpdateEnabled ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                  <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
                    {autoUpdateEnabled ? 'Auto' : 'Paused'}
                  </span>
                </div>
              </div>

              {/* Reset Dismissed Trainer Setup Tips */}
              {onResetTrainerTips && (
                <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 px-3 py-2.5 flex items-center justify-between gap-3">
                  <div className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-snug">
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      Trainer Setup Tips:
                    </span>{' '}
                    Re-show brand-specific smoothing checklists (Elite, Wahoo, etc.) if you swap
                    trainers on this workstation.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetTrainerTips();
                      setTrainerTipsResetDone(true);
                      window.setTimeout(() => setTrainerTipsResetDone(false), 2500);
                    }}
                    className="px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    {trainerTipsResetDone ? 'Tips Reset ✓' : 'Reset Tips'}
                  </button>
                </div>
              )}

              {/* Subtle Support Link */}
              <div className="pt-3.5 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  WingateLab is free to use. If it helps your lab, you can support ongoing development.
                </p>
                <a
                  href="https://buymeacoffee.com/Burr"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-500 hover:text-neutral-950 dark:hover:text-white transition-colors shrink-0"
                >
                  <Coffee className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Buy me a coffee
                </a>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                  Customize Lab Header for Reports &amp; Athlete HUD
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Set how your laboratory appears on printed participant PDF reports, the Athlete
                  HUD, and exported CSV headers. Saved locally on this workstation.
                </p>
              </div>

              {/* Quick Presets */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateBranding(DEFAULT_LAB_BRANDING)}
                  className={`px-3 py-2 rounded-md border text-xs font-medium text-left transition-colors ${
                    branding.preset === 'neutral'
                      ? 'border-[#9B1B2B] dark:border-[#E64559] bg-[#9B1B2B]/8 text-neutral-900 dark:text-white'
                      : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <div className="font-semibold">Neutral (Default)</div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    WingateLab only
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBranding({
                      ...branding,
                      preset: 'custom',
                      showGuelphCrest: false,
                    })
                  }
                  className={`px-3 py-2 rounded-md border text-xs font-medium text-left transition-colors ${
                    branding.preset === 'custom'
                      ? 'border-[#9B1B2B] dark:border-[#E64559] bg-[#9B1B2B]/8 text-neutral-900 dark:text-white'
                      : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <div className="font-semibold">Custom Lab</div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Your lab letterhead
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateBranding(GUELPH_HPL_PRESET)}
                  className={`px-3 py-2 rounded-md border text-xs font-medium text-left transition-colors ${
                    branding.preset === 'guelph-hpl'
                      ? 'border-[#9B1B2B] dark:border-[#E64559] bg-[#9B1B2B]/8 text-neutral-900 dark:text-white'
                      : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <div className="font-semibold">Guelph HPL</div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Origin lab + crest
                  </div>
                </button>
              </div>

              {/* Custom Inputs */}
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="lab-branding-name"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Laboratory / Institution Name
                  </label>
                  <input
                    id="lab-branding-name"
                    type="text"
                    value={branding.labName}
                    placeholder="e.g., Exercise Physiology Laboratory · Department of Kinesiology"
                    onChange={(e) =>
                      onUpdateBranding({
                        ...branding,
                        preset: e.target.value.trim() ? 'custom' : 'neutral',
                        labName: e.target.value,
                        showGuelphCrest: false,
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-md bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#9B1B2B] dark:focus:border-[#E64559]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="lab-branding-subtitle"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Report Subtitle (Optional)
                  </label>
                  <input
                    id="lab-branding-subtitle"
                    type="text"
                    value={branding.labSubtitle}
                    placeholder="e.g., Anaerobic Power & Sprint Testing Report"
                    onChange={(e) =>
                      onUpdateBranding({
                        ...branding,
                        preset:
                          e.target.value.trim() || branding.labName.trim()
                            ? branding.preset === 'guelph-hpl'
                              ? 'guelph-hpl'
                              : 'custom'
                            : 'neutral',
                        labSubtitle: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-md bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#9B1B2B] dark:focus:border-[#E64559]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Laboratory Logo / Crest (Optional)
                    </span>
                    <span className="text-[10px] font-mono text-neutral-400">
                      PNG, JPG, WebP or SVG · stored offline
                    </span>
                  </div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {branding.customLogoDataUrl ? 'Replace Logo' : 'Upload Lab Logo'}
                    </button>
                    {branding.customLogoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBranding({
                            ...branding,
                            customLogoDataUrl: undefined,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  {logoError && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{logoError}</p>
                  )}
                </div>
              </div>

              {/* Live Letterhead Preview */}
              <div className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 p-3.5 space-y-2">
                <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                  Report Letterhead Preview
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-3 min-w-0">
                    {getActiveLabLogoSrc(branding) && (
                      <div className="bg-white rounded px-1.5 py-1 border border-neutral-200 dark:border-neutral-700 shrink-0">
                        <img
                          src={getActiveLabLogoSrc(branding)!}
                          alt={getDisplayLabTitle(branding)}
                          referrerPolicy="no-referrer"
                          className="h-7 w-auto max-w-[120px] object-contain block"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                        {getDisplayLabTitle(branding)}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                        {branding.labSubtitle.trim() || 'Anaerobic Performance Report'}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="pt-2 mt-2 border-t border-neutral-200 dark:border-neutral-800 text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
                  Footer attribution: Generated with WingateLab · Designed by Jamie Burr · Guelph HPL
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
