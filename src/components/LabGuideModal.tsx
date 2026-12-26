import React, { useEffect, useState } from 'react';
import { BookOpen, Printer, X } from 'lucide-react';
import {
  SOFTWARE_ATTRIBUTION_LINE,
  getDisplayLabTitle,
  type LabBrandingConfig,
} from '../utils/labBranding';

interface LabGuideModalProps {
  open: boolean;
  onClose: () => void;
  labBranding: LabBrandingConfig;
}

const GUIDE_SECTIONS = [
  { id: 'sop-hardware', num: '01', title: 'Hardware & Smoothing' },
  { id: 'sop-torque', num: '02', title: 'Torque Verification' },
  { id: 'sop-wingate', num: '03', title: 'Wingate Testing' },
  { id: 'sop-hud', num: '04', title: 'Athlete HUD & 2nd Monitor' },
  { id: 'sop-hiit', num: '05', title: 'HIIT Training Mode' },
  { id: 'sop-reports', num: '06', title: 'Reports, Header & Offline' },
] as const;

export const LabGuideModal: React.FC<LabGuideModalProps> = ({
  open,
  onClose,
  labBranding,
}) => {
  const [activeSection, setActiveSection] = useState<string>(GUIDE_SECTIONS[0].id);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('printing-sop');
    };
  }, [open, onClose]);

  if (!open) return null;

  const handlePrintSop = () => {
    document.body.classList.add('printing-sop');
    const cleanup = () => {
      document.body.classList.remove('printing-sop');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // Safety fallback if afterprint doesn't fire in embedded preview
    window.setTimeout(cleanup, 1500);
  };

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div
      className="sop-print-backdrop fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="WingateLab Operator Guide and Quick-Start SOP"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sop-print-card w-full max-w-4xl max-h-[90vh] rounded-lg bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Top Modal Header (screen) */}
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 no-print shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-[#9B1B2B] dark:text-[#E64559] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                WingateLab — Operator Guide &amp; Lab SOP
              </h2>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                Hardware setup, torque QC, Wingate execution, dual-monitor HUD, and HIIT training
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrintSop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Quick-Start SOP
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close operator guide"
              className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Print-Only SOP Letterhead */}
        <div className="print-only pb-3 mb-4 border-b border-neutral-300">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-neutral-700">
                {getDisplayLabTitle(labBranding)}
              </div>
              <h1 className="text-lg font-bold text-neutral-900 mt-0.5">
                WingateLab — Bench Quick-Start &amp; Standard Operating Procedure
              </h1>
            </div>
            <div className="text-[10px] font-mono text-neutral-500">
              Printed {new Date().toLocaleDateString()}
            </div>
          </div>
        </div>

        {/* 2-Column Body: Left Quick-Jump Sidebar + Right SOP Content */}
        <div className="sop-print-grid grid grid-cols-1 md:grid-cols-[215px_1fr] flex-1 min-h-0 overflow-hidden">
          {/* Left Quick-Jump Index (screen only) */}
          <aside className="no-print border-b md:border-b-0 md:border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#101014] p-4 flex flex-col justify-between gap-5 overflow-y-auto">
            <nav aria-label="Guide sections" className="space-y-1">
              <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 px-2 pb-1.5">
                Contents
              </div>
              {GUIDE_SECTIONS.map((sec) => {
                const isActive = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => scrollToSection(sec.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors flex items-center gap-2 ${
                      isActive
                        ? 'bg-white dark:bg-[#1A1A21] text-neutral-900 dark:text-white font-semibold border border-neutral-200 dark:border-neutral-800'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 hover:bg-neutral-200/40 dark:hover:bg-neutral-800/40 border border-transparent'
                    }`}
                  >
                    <span className="font-mono text-[10.5px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                      {sec.num}
                    </span>
                    <span className="truncate">{sec.title}</span>
                  </button>
                );
              })}
            </nav>

            {/* Keyboard Shortcuts Quick Reference */}
            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500">
                Lab Shortcuts
              </div>
              <dl className="space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                    Space
                  </dt>
                  <dd className="text-neutral-500 dark:text-neutral-400">Start / Skip Phase</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                    F
                  </dt>
                  <dd className="text-neutral-500 dark:text-neutral-400">Athlete HUD</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                    M
                  </dt>
                  <dd className="text-neutral-500 dark:text-neutral-400">Mute Audio Cues</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                    Esc
                  </dt>
                  <dd className="text-neutral-500 dark:text-neutral-400">Exit HUD / Dialog</dd>
                </div>
              </dl>
            </div>
          </aside>

          {/* Right Scrollable Guide Content */}
          <div className="sop-print-body overflow-y-auto p-5 sm:p-6 space-y-6 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
            {/* Section 01 */}
            <section id="sop-hardware" className="space-y-2.5 print-avoid-break scroll-mt-4">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-baseline gap-2">
                <span className="font-mono text-xs text-[#9B1B2B] dark:text-[#E64559]">01.</span>
                Hardware Pairing &amp; Wahoo Power Smoothing
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">Browser Requirement:</strong>{' '}
                  Run WingateLab in desktop <strong>Google Chrome</strong> or{' '}
                  <strong>Microsoft Edge</strong> (required for Web Bluetooth FTMS and Web Serial
                  ergometer control).
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Pairing Bike &amp; HR:
                  </strong>{' '}
                  Click <strong>Connect Bike</strong> in the top-right header to pair a{' '}
                  <strong>Bluetooth Smart Bike / FTMS Trainer</strong>, a{' '}
                  <strong>Lode Excalibur/Corival</strong> or <strong>RacerMate Velotron</strong>{' '}
                  over USB-Serial, or the built-in <strong>Bench Simulator</strong> for staff
                  practice. Click <strong>Connect HR</strong> right beside it to pair a BLE chest
                  strap (Polar H10, Wahoo TICKR, Garmin HRM). If a Bluetooth trainer does not appear
                  in the standard picker, use <em>Scan All BLE Devices</em> inside the pairing card.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Multi-Brand Compatibility Tiers:
                  </strong>{' '}
                  <strong>Lab-Tested:</strong> Wahoo KICKR Bike.{' '}
                  <strong>FTMS Compatible (Beta):</strong> Zwift Ride (KICKR Core / JetBlack), Tacx
                  NEO / Flux, Elite (Direto / Justo / Suito), Wattbike, Stages SB20, and Saris H3.
                  Before collecting research data on any new trainer model, run{' '}
                  <strong>Verify Torque</strong> and inspect <em>Detailed Torque Fidelity QC</em>{' '}
                  in Analysis (note: stepper-motor trainers such as some Elite models can respond
                  slightly slower during rapid accelerations than electromagnetic bikes). If a
                  trainer exhibits a protocol quirk, open <em>Connect Bike &rarr; Protocol Log</em>{' '}
                  and click <strong>Copy Log</strong> to capture the FTMS handshake.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    One-Time Trainer Setup (Power Smoothing OFF / Minimum):
                  </strong>{' '}
                  Before research testing, turn power smoothing off once in your trainer&apos;s app
                  (it stays saved in trainer firmware): on <strong>Wahoo KICKR</strong>, switch{' '}
                  <strong>ERG Mode Power Smoothing OFF</strong> in the Wahoo app; on{' '}
                  <strong>Elite (Justo / Justo 2 / Direto / Suito)</strong>, set{' '}
                  <strong>Configuration &rarr; Power Smoothing = 1</strong> in the Elite
                  myETraining app. <strong>Tacx NEO</strong>, <strong>Stages SB20</strong>,{' '}
                  <strong>Saris</strong>, and <strong>Wattbike</strong> stream raw power by
                  default. WingateLab recognizes your trainer automatically and displays exact
                  setup steps upon pairing.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Automatic Smoothing Detector:
                  </strong>{' '}
                  During active ERG pedaling (warm-up, torque check, or dynamic constant-torque),
                  WingateLab monitors natural pedal-stroke power variance. If reported wattage stays
                  artificially locked within &plusmn;1.5 W of target, a live amber banner alerts you
                  with brand-specific instructions to disable smoothing—and clears automatically
                  once raw wattage variation returns.
                </li>
              </ul>
            </section>

            <hr className="border-neutral-200 dark:border-neutral-800" />

            {/* Section 02 */}
            <section id="sop-torque" className="space-y-2.5 print-avoid-break scroll-mt-4">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-baseline gap-2">
                <span className="font-mono text-xs text-[#9B1B2B] dark:text-[#E64559]">02.</span>
                Torque Verification &amp; Constant-Torque Control
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    How Constant-Torque (τ &times; ω) Works:
                  </strong>{' '}
                  Standard ERG mode holds constant watts, which would drop resistance as cadence
                  rises. Instead, WingateLab computes target crank torque from body mass and{' '}
                  <span className="font-mono">% BW</span> (matching a mechanical Monark 894E
                  flywheel load) and updates target power dynamically at 10 Hz as cadence changes (
                  <span className="font-mono">Watts = τ &times; ω</span>).
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Running Verify Torque:
                  </strong>{' '}
                  Click <strong>Verify Torque</strong> in the utility strip below the top bar. The
                  default <strong>20-second</strong> check (with an optional <strong>60-second</strong>{' '}
                  QC mode) asks a rider to pedal steadily at 75&ndash;90 RPM while WingateLab
                  compares delivered crank torque (<span className="font-mono">P / ω</span>) against
                  the prescribed Wingate torque and reports tracking accuracy.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">When to Run QC &amp; Firmware Freeze:</strong>{' '}
                  Recommended before each longitudinal testing block, after Wahoo firmware updates,
                  or when setting up a new bike. For multi-week studies, keep lab trainers
                  disconnected from Wi-Fi so automatic firmware updates cannot alter braking latency
                  between baseline and follow-up visits. WingateLab automatically captures the
                  bike&apos;s BLE firmware revision (0x180A), sprint torque RMSE &amp; early/late
                  phase tracking bias, BLE packet freshness, and window focus integrity in every
                  session&apos;s <em>Torque Fidelity &amp; Telemetry Integrity QC</em> drawer and
                  CSV/JSON export.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Optional Reference Power Pedal Cross-Check:
                  </strong>{' '}
                  Labs with calibrated Bluetooth power meters (Favero Assioma, Garmin Rally, Wahoo
                  POWRLINK, SRM, Quarq) can open <strong>Verify Torque &rarr; Power Pedal Check</strong>{' '}
                  to dual-record the ergometer against reference pedals across 3 loads (100 / 220 /
                  350 W), compute Mean Bias, RMSE, 95% Limits of Agreement, and R², and export a
                  Calibration QC CSV (expect ~1.5&ndash;2.5% normal drivetrain friction loss on
                  rear-hub trainers).
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Preventing Low-RPM Slips (Wahoo ERG Easy Ramp):
                  </strong>{' '}
                  WingateLab&apos;s Constant-Torque loop includes an anti-slip downward damper so
                  momentary cadence dips don&apos;t drop brake resistance. Keep the KICKR Bike in a
                  mid-range virtual gear and coach athletes to stay above ~45&ndash;50 RPM so
                  Wahoo&apos;s built-in firmware <em>ERG Easy Ramp</em> does not release resistance.
                </li>
              </ul>
            </section>

            <hr className="border-neutral-200 dark:border-neutral-800" />

            {/* Section 03 */}
            <section id="sop-wingate" className="space-y-2.5 print-avoid-break scroll-mt-4">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-baseline gap-2">
                <span className="font-mono text-xs text-[#9B1B2B] dark:text-[#E64559]">03.</span>
                Running a Standard or Custom Wingate Test
              </h3>
              <ol className="list-decimal pl-5 space-y-1.5">
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Enter Subject &amp; Load:
                  </strong>{' '}
                  On the <strong>Console</strong> tab, enter participant name/ID, exact{' '}
                  <strong>Body Mass</strong> (<span className="font-mono">kg</span> or{' '}
                  <span className="font-mono">lb</span>), crank length, and braking resistance
                  (standard Bar-Or <span className="font-mono">7.5% BW</span>, or{' '}
                  <span className="font-mono">8.5%&ndash;10.0% BW</span> for power athletes).
                  Expand <em>Researcher Metadata</em> to log Sex/Age (used for collegiate normative
                  tiers), Borg RPE, and post-test blood lactate.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Execute Protocol:
                  </strong>{' '}
                  Press <strong>Start 30s Wingate</strong> (or <span className="font-mono">Space</span>).
                  The bike steps automatically through <em>Warm-Up</em> (fixed ERG watts),{' '}
                  <em>Unloaded Spin-Up</em> (free spin with audio countdown to reach peak RPM),{' '}
                  <em>All-Out 30s Sprint</em> (instant constant-torque load drop), and{' '}
                  <em>Active Cool-Down</em>.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Skip Phase &amp; Graph Realignment:
                  </strong>{' '}
                  Press <strong>Skip Phase</strong> (or <span className="font-mono">Space</span>) to
                  advance early out of Warm-Up or Spin-Up—the shaded phase markers on the telemetry
                  graph automatically shift to align with the exact second each phase actually began.
                  Pressing Skip Phase during Cool-Down cleanly truncates cool-down and saves the
                  test immediately.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Separated Power &amp; Cadence Scaling:
                  </strong>{' '}
                  The real-time telemetry chart scales Watts (left axis) and RPM (right axis)
                  independently so both curves stay visually distinct during constant-torque sprints.
                </li>
              </ol>
            </section>

            <hr className="border-neutral-200 dark:border-neutral-800" />

            {/* Section 04 */}
            <section id="sop-hud" className="space-y-2.5 print-avoid-break scroll-mt-4">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-baseline gap-2">
                <span className="font-mono text-xs text-[#9B1B2B] dark:text-[#E64559]">04.</span>
                Athlete HUD &amp; Dual-Monitor Display
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Single-Screen Full-Screen HUD:
                  </strong>{' '}
                  Click <strong>Athlete HUD</strong> in the utility strip (or press{' '}
                  <span className="font-mono">F</span>) to show an uncluttered, high-contrast dark
                  athlete view with oversized Power, Cadence, and countdown cues. Screen Wake Lock
                  engages automatically to keep the PC display awake.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Two-Monitor Lab Setup:
                  </strong>{' '}
                  Open the <strong>Athlete HUD</strong>, then click <strong>2nd Monitor</strong> in
                  the HUD&apos;s top bar to pop out a synchronized standalone display window. Drag
                  that window onto the athlete&apos;s monitor or wall TV and press{' '}
                  <strong>Full Screen</strong> (or <span className="font-mono">F</span>). Close the
                  HUD overlay on Monitor 1—you retain full researcher controls and real-time graphs
                  while Monitor 2 stays synced in real time (even offline).
                </li>
              </ul>
            </section>

            <hr className="border-neutral-200 dark:border-neutral-800" />

            {/* Section 05 */}
            <section id="sop-hiit" className="space-y-2.5 print-avoid-break scroll-mt-4">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-baseline gap-2">
                <span className="font-mono text-xs text-[#9B1B2B] dark:text-[#E64559]">05.</span>
                HIIT Training Mode &amp; Effort 1 Target Maintenance Bar
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Wingate-Style Sprint Intervals:
                  </strong>{' '}
                  Switch to the <strong>HIIT Training</strong> tab (visually separated on the right
                  of the top navigation). Set <strong>Effort Duration</strong>,{' '}
                  <strong>Rest Interval</strong>, and <strong>Number of Efforts</strong>—or select
                  a lab preset (<em>Classic SIT 4&times;30s</em>, <em>Short SIT 6&times;20s</em>,{' '}
                  <em>Sprint 15/90</em>, <em>Tabata All-Out</em>). Every sprint effort uses the same
                  all-out <span className="font-mono">% BW</span> constant-torque Wingate load.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Effort 1 Visual Maintenance Cue:
                  </strong>{' '}
                  After <strong>Effort 1</strong> finishes, WingateLab automatically locks Effort
                  1&apos;s performance as the pacing benchmark and displays a live{' '}
                  <strong>Target Maintenance Bar</strong> (tunable between{' '}
                  <span className="font-mono">85%</span>, <span className="font-mono">90%</span>,{' '}
                  <span className="font-mono">95%</span>, or <span className="font-mono">100%</span>{' '}
                  of <strong>Effort 1 Mean</strong> or <strong>Effort 1 Peak</strong>). Athletes get
                  instant color and text feedback (<em>ON TARGET</em>, <em>HOLD PACE</em>,{' '}
                  <em>DRIVE HARDER</em>) across the Training console, effort comparison bar chart,
                  real-time telemetry graph, and both single- and dual-monitor Athlete HUDs.
                </li>
              </ul>
            </section>

            <hr className="border-neutral-200 dark:border-neutral-800" />

            {/* Section 06 */}
            <section id="sop-reports" className="space-y-2.5 print-avoid-break scroll-mt-4">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-white flex items-baseline gap-2">
                <span className="font-mono text-xs text-[#9B1B2B] dark:text-[#E64559]">06.</span>
                Analysis Reports, Custom Lab Header &amp; Offline Use
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Post-Test Analysis &amp; Trial Overlay:
                  </strong>{' '}
                  The <strong>Analysis</strong> tab calculates Bar-Or 5-second Peak Power, Mean
                  Power, Minimum Power, Fatigue Index (5s &amp; instantaneous), Total Work (kJ and
                  J/kg), 5-second split breakdowns, and collegiate normative ratings. Use{' '}
                  <em>Compare Trial</em> to overlay a prior test from the same participant.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Customizing Your Lab Header:
                  </strong>{' '}
                  Click <strong>Custom Lab Header</strong> in the footer (or{' '}
                  <strong>Lab Header</strong> on any Analysis report) to put your laboratory&apos;s
                  name and subtitle on printed participant PDFs, the Athlete HUD, and exported CSV
                  metadata headers. Software citation snippets (APA &amp; BibTeX) are available
                  under <strong>About &amp; Cite</strong>.
                </li>
                <li>
                  <strong className="text-neutral-900 dark:text-neutral-100">
                    Offline PC Installation &amp; Data Backups:
                  </strong>{' '}
                  All tests are saved locally in browser storage with zero cloud transmission. Click{' '}
                  <strong>Offline PC Install</strong> in the utility strip to install WingateLab as
                  a standalone offline desktop app, and export periodic archives from{' '}
                  <strong>Sessions</strong> using <strong>Backup JSON</strong> or{' '}
                  <strong>Master CSV</strong> (SPSS / R / Excel ready).
                </li>
              </ul>
            </section>

            {/* Print-Only Attribution Footer */}
            <div className="print-only pt-3 mt-4 border-t border-neutral-300 text-[10px] font-mono text-neutral-600 flex items-center justify-between">
              <span>{SOFTWARE_ATTRIBUTION_LINE}</span>
              <span>Shortcuts: Space (Start/Skip) · F (HUD) · M (Mute)</span>
            </div>
          </div>
        </div>

        {/* Bottom Modal Footer (screen only) */}
        <div className="no-print px-5 py-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
            Tip: Click “Print Quick-Start SOP” to print a bench reference sheet for your lab.
          </span>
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
