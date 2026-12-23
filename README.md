# WingateLab

**Offline Wingate Anaerobic Test (WAnT) Controller, HIIT Ergometer Suite & Research Telemetry Analyzer**

Designed by **Jamie Burr** at the **Human Performance & Health Research Laboratory, University of Guelph**.

WingateLab turns a browser-connected Bluetooth FTMS smart bike (optimized for the **Wahoo KICKR Bike**) or serial laboratory ergometer (**Lode Excalibur Sport**, **RacerMate Velotron**) into a reproducible, offline-capable anaerobic testing instrument—complete with Monark 894E–equivalent constant-torque load control, real-time quality-control auditing, blinded research HUDs, and publication-ready exports.

> **Companion App:** Looking for pacing and time-trial testing on the same hardware? See **[ErgoLab TT](https://ergolab-tt.ai.studio/)**—both apps install as standalone offline PWAs and run side-by-side on lab computers.

---

## Key Features

- **Constant-Torque Wingate Control (`P = τ × ω`):** Because smart bikes such as the Wahoo KICKR Bike expose FTMS Target Power (`0x05`) rather than static mechanical resistance (`0x04`), WingateLab derives Monark 894E–equivalent crank torque from body mass and `% BW` and dynamically updates target wattage in real time as cadence changes—preserving true constant braking torque across acceleration and fatigue, with an asymmetric anti-slip downward damper to suppress Wahoo *ERG Easy Ramp* releases.
- **Automated Hardware & Data-Quality Auditing:**
  - Automatically reads the Bluetooth **Device Information Service (`0x180A`)** on connect to stamp trainer firmware, hardware revision, and model number onto every recorded trial and export.
  - Built-in **Wahoo ERG Power Smoothing Detector** flags firmware power smoothing in real time.
  - **20 s / 60 s Torque Verification** and optional **Reference Power Pedal Cross-Check** (Favero Assioma, Garmin Rally, Wahoo POWRLINK, SRM, etc.) with Mean Bias, RMSE, 95% Limits of Agreement, and $R^2$.
  - **Post-Sprint Torque Fidelity & Telemetry Integrity QC:** Quantifies delivered vs. target crank torque (Mean Bias, SD, **RMSE**, and **Early 1–6 s vs. Late 20–30 s phase lag**), **fresh BLE packet rate (Hz)**, **max BLE packet gap (ms)**, and **tab focus / Web Worker clock integrity**.
- **Research-Ready Workflow:**
  - **Blinded Research HUD** (single-monitor or 2nd-monitor pop-out via `BroadcastChannel`) with dynamic circular countdown ring.
  - **Shareable Protocol Files (`.json`)** and **Archive Backup / Restore (`.json`)** for multi-bike labs.
  - **Master Study CSV**, individual high-frequency **Time-Series CSV**, full **JSON**, **Researcher Report PDF**, and **1-Page Athlete Summary PDF** exports with optional custom laboratory logo branding.
  - **100% Local & Offline-Capable PWA:** All participant telemetry remains stored locally on the testing computer—no cloud database or login required.

---

## Biomechanical & Analytical Equations

### 1. Monark 894E–Equivalent Wingate Load
For subject body mass $m$ (kg) and prescribed resistance factor $f$ (% BW, standard Bar-Or = $7.5\%$, power athletes = $8.5\text{--}10.0\%$):

- **Braking Force:** $F = m \cdot g \cdot \left(\frac{f}{100}\right)$, where $g = 9.80665\ \text{m}\cdot\text{s}^{-2}$
- **Monark Load:** $\text{kp} = m \cdot \left(\frac{f}{100}\right)$
- **Equivalent Crank Torque (6.0 m/rev flywheel):** $\tau_{\text{target}} = F \cdot \frac{6.0}{2\pi}\ \text{(N}\cdot\text{m)}$
- **Dynamic Constant-Torque Target Power:** $P_{\text{cmd}}(t) = \tau_{\text{target}} \cdot \frac{2\pi \cdot \text{RPM}(t)}{60}\ \text{(W)}$

### 2. Anaerobic Performance Metrics
- **5-Second Peak Power ($\text{PP}_{5\text{s}}$):** Highest rolling 5.0 s time-window average power across the sprint block (Bar-Or convention).
- **Mean Power ($\text{MP}$):** Arithmetic mean power across the full sprint block.
- **5-Second Fatigue Index ($\text{FI}_{5\text{s}}$):** $\frac{\text{PP}_{5\text{s}} - \text{MinP}_{5\text{s}}}{\text{PP}_{5\text{s}}} \times 100\%$ (instantaneous peak-to-post-peak minimum fatigue index is also reported).
- **Total Work:** Trapezoidal integration $\sum \frac{P_i + P_{i-1}}{2} \cdot \Delta t_i$ converted to $\text{kJ}$ and $\text{J}\cdot\text{kg}^{-1}$.
- **Torque Fidelity QC:** Excludes the initial 1.0 s mechanical load-drop ramp (for sprints $\ge 5\text{ s}$) and evaluates Mean Tracking Bias (%), Root Mean Square Error ($\text{RMSE}$ in $\text{N}\cdot\text{m}$ and % of target), fraction of samples within $\pm 5\%$, and phase-specific bias during early acceleration ($1\text{--}6\text{ s}$) vs. late fatigue ($20\text{--}30\text{ s}$).

---

## Longitudinal Lab SOP Recommendations

1. **Disable Wahoo ERG Mode Power Smoothing** once per bike in the Wahoo companion app (persisted in bike firmware).
2. **Freeze Hardware & Software Versions:** Keep lab smart bikes disconnected from Wi-Fi during longitudinal studies to prevent automatic firmware updates from altering braking latency between baseline and follow-up testing. Use a tagged GitHub release (e.g., `v1.0.0`) when a frozen software build is required.
3. **Verify Torque Before Each Testing Block:** Run the 20 s or 60 s Torque Verification check (and optional Power Pedal Cross-Check) before study blocks; WingateLab automatically stamps the latest QC check and BLE firmware revision onto every exported trial.

---

## Running Locally

Requires **Node.js 18+** and Google Chrome or Microsoft Edge (for Web Bluetooth / Web Serial).

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in Chrome or Edge.

### Production Build & Type Check
```bash
npm run lint
npm run build
```

---

## Golden Reference Validation Suite

To allow independent laboratories and peer reviewers to verify calculation reproducibility across installations and software releases, WingateLab ships with two deterministic reference Wingate sprint datasets in [`validation/`](./validation/):

1. `validation/golden_standard_30s_75kg.json` — Standard 30 s Wingate (75.0 kg, 7.5% BW, well-controlled constant torque).
2. `validation/golden_power_athlete_30s_85kg_lag.json` — High-power 30 s Wingate (85.0 kg, 9.0% BW) with modeled early acceleration undershoot and late fatigue overshoot to verify RMSE and phase-lag torque QC.

Run the automated verification suite:

```bash
npm run verify-math
```

Both fixtures are also valid WingateLab JSON session files that can be imported directly into the app's **Sessions Archive** for visual inspection.

---

## Citation

If you use WingateLab in published research, please cite it using the GitHub **"Cite this repository"** sidebar (`CITATION.cff`) or:

> Burr, J. (2026). *WingateLab* (Version 1.0.0) [Computer software]. Human Performance & Health Research Laboratory, University of Guelph.

---

## License

Released under the [MIT License](./LICENSE).
