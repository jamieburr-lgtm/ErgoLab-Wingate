import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ProtocolPresetMode,
  ProtocolStage,
  ProtocolTemplate,
  StageLoadMode,
  StageType,
} from '../types/ergometer';
import {
  exportProtocolFile,
  parseProtocolFile,
  type ImportedProtocolPayload,
} from '../utils/protocolFile';

interface ProtocolBuilderProps {
  protocolMode: ProtocolPresetMode;
  onSelectProtocolMode: (mode: ProtocolPresetMode) => void;
  wingateStages: ProtocolStage[];
  onUpdateWingateStages: (stages: ProtocolStage[]) => void;
  customStages: ProtocolStage[];
  onUpdateCustomStages: (stages: ProtocolStage[]) => void;
  customTemplates: ProtocolTemplate[];
  onSaveCustomTemplate: (template: ProtocolTemplate) => void;
  onDeleteCustomTemplate: (id: string) => void;
  activeResistanceFactorPct: number;
  blindedHud: boolean;
  onToggleBlindedHud: () => void;
  onImportProtocol: (payload: ImportedProtocolPayload) => void;
  onGoToConsole: () => void;
}

const STAGE_TYPE_COLORS: Record<StageType, string> = {
  warmup: 'bg-neutral-400 dark:bg-neutral-600',
  spinup: 'bg-[#F5A623]',
  sprint: 'bg-[#9B1B2B] dark:bg-[#C82337]',
  recovery: 'bg-emerald-600',
  cooldown: 'bg-neutral-400 dark:bg-neutral-600',
};

export const ProtocolBuilder: React.FC<ProtocolBuilderProps> = ({
  protocolMode,
  onSelectProtocolMode,
  wingateStages,
  onUpdateWingateStages,
  customStages,
  onUpdateCustomStages,
  customTemplates,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  activeResistanceFactorPct,
  blindedHud,
  onToggleBlindedHud,
  onImportProtocol,
  onGoToConsole,
}) => {
  const [templateName, setTemplateName] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [ioStatus, setIoStatus] = useState<{ type: 'ok' | 'err'; message: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stages = protocolMode === 'wingate-30s' ? wingateStages : customStages;
  const setStages = protocolMode === 'wingate-30s' ? onUpdateWingateStages : onUpdateCustomStages;

  const totalDurationSec = stages.reduce((sum, s) => sum + s.durationSec, 0);

  const updateStage = (idx: number, patch: Partial<ProtocolStage>) => {
    const next = stages.map((st, i) => (i === idx ? { ...st, ...patch } : st));
    setStages(next);
  };

  const addStage = () => {
    const next: ProtocolStage = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Interval ${stages.length + 1}`,
      type: 'sprint',
      durationSec: 20,
      loadMode: 'bw-factor',
      bwFactorPct: null,
      targetWatts: 100,
    };
    onUpdateCustomStages([...customStages, next]);
  };

  const duplicateStage = (idx: number) => {
    const src = customStages[idx];
    const copy: ProtocolStage = {
      ...src,
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} (Copy)`,
    };
    const next = [...customStages];
    next.splice(idx + 1, 0, copy);
    onUpdateCustomStages(next);
  };

  const moveStage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= customStages.length) return;
    const next = [...customStages];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onUpdateCustomStages(next);
  };

  const removeStage = (idx: number) => {
    if (customStages.length <= 1) return;
    onUpdateCustomStages(customStages.filter((_, i) => i !== idx));
  };

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = templateName.trim();
    if (!clean) return;
    const tpl: ProtocolTemplate = {
      id: `tpl-${Date.now()}`,
      name: clean,
      description: `${customStages.length} stages · ${formatDuration(totalDurationSec)} total`,
      mode: 'custom-intervals',
      stages: customStages.map((s) => ({ ...s })),
    };
    onSaveCustomTemplate(tpl);
    setTemplateName('');
    setSavedNotice(`Saved "${clean}" offline.`);
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleExportActiveProtocol = () => {
    const cleanName =
      templateName.trim() ||
      (protocolMode === 'wingate-30s'
        ? `Standard 30s Wingate (${activeResistanceFactorPct}% BW)`
        : `Custom Intervals (${stages.length} stages)`);
    exportProtocolFile({
      name: cleanName,
      description: `${stages.length} stages · ${formatDuration(totalDurationSec)} total · ${activeResistanceFactorPct}% BW`,
      mode: protocolMode,
      resistanceFactorPct: activeResistanceFactorPct,
      blindedHud,
      stages,
    });
    setIoStatus({
      type: 'ok',
      message: `Exported "${cleanName}" (${stages.length} stages · ${activeResistanceFactorPct}% BW · Blinded HUD ${blindedHud ? 'ON' : 'OFF'}).`,
    });
  };

  const handleProtocolFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = parseProtocolFile(String(reader.result));
        onImportProtocol(imported);
        setIoStatus({
          type: 'ok',
          message: `Loaded "${imported.name}" (${imported.stages.length} stages · ${imported.resistanceFactorPct}% BW · Blinded HUD ${imported.blindedHud ? 'ON' : 'OFF'}). Ready in Console.`,
        });
      } catch (err) {
        setIoStatus({
          type: 'err',
          message:
            err instanceof Error ? err.message : 'Failed to read WingateLab protocol file.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Test Protocol Designer
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Configure the Standard 30-Second Wingate phases, assemble custom interval tests, or share standardized protocol files across lab PCs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 rounded-md bg-neutral-200/80 dark:bg-neutral-800/90 border border-neutral-300/60 dark:border-neutral-700/80">
            <button
              type="button"
              onClick={() => onSelectProtocolMode('wingate-30s')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                protocolMode === 'wingate-30s'
                  ? 'bg-white dark:bg-[#0B0B0E] text-[#9B1B2B] dark:text-[#E64559] shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              Standard 30s Wingate
            </button>
            <button
              type="button"
              onClick={() => onSelectProtocolMode('custom-intervals')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                protocolMode === 'custom-intervals'
                  ? 'bg-white dark:bg-[#0B0B0E] text-[#9B1B2B] dark:text-[#E64559] shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              Custom Intervals
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleProtocolFileSelected}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleExportActiveProtocol}
            title="Download this protocol (stages, % BW resistance factor, and Blinded HUD setting) as a shareable .json file"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141418] text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export (.json)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import a shared WingateLab protocol (.json) file to standardize settings across testers or labs"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141418] text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>

          <button
            type="button"
            onClick={onGoToConsole}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Load in Console
          </button>
        </div>
      </div>

      {ioStatus && (
        <div
          className={`rounded-md border px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 ${
            ioStatus.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {ioStatus.type === 'ok' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
            {ioStatus.message}
          </span>
          <button
            type="button"
            onClick={() => setIoStatus(null)}
            className="text-[11px] font-medium underline opacity-80 hover:opacity-100 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Visual Proportional Stage Timeline */}
      <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
            Protocol Timeline Profile
          </span>
          <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
            {stages.length} stages · Total duration {formatDuration(totalDurationSec)}
          </span>
        </div>

        <div className="flex h-10 w-full rounded overflow-hidden gap-0.5 bg-neutral-100 dark:bg-[#0B0B0E] p-0.5">
          {stages.map((st) => {
            const pct = (st.durationSec / Math.max(1, totalDurationSec)) * 100;
            return (
              <div
                key={st.id}
                style={{ width: `${Math.max(3, pct)}%` }}
                title={`${st.name}: ${st.durationSec}s (${st.loadMode === 'bw-factor' ? `${st.bwFactorPct ?? activeResistanceFactorPct}% BW` : st.loadMode === 'fixed-torque' ? `${st.targetTorqueNm ?? 50} N·m` : st.loadMode === 'fixed-watts' ? `${st.targetWatts} W` : 'Unloaded'})`}
                className={`${STAGE_TYPE_COLORS[st.type]} h-full rounded-[2px] flex items-center justify-center px-1 overflow-hidden`}
              >
                {pct > 10 && (
                  <span className="text-[10px] font-mono font-semibold text-white truncate">
                    {st.durationSec}s
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-neutral-400 dark:bg-neutral-600" />
              Warm-Up / Cool-Down
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#F5A623]" />
              Unloaded Spin-Up (10s Std)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#9B1B2B] dark:bg-[#C82337]" />
              Maximal Sprint (% BW)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-600" />
              Active Recovery
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
            <span>
              Export bundle: <strong className="text-neutral-800 dark:text-neutral-200">{activeResistanceFactorPct}% BW</strong>
            </span>
            <button
              type="button"
              onClick={onToggleBlindedHud}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors ${
                blindedHud
                  ? 'border-sky-500/50 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                  : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
              title="Toggle whether Athlete HUD telemetry is blinded in this protocol file"
            >
              {blindedHud ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              Blinded HUD: {blindedHud ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* Custom Templates Selector (only in Custom mode) */}
      {protocolMode === 'custom-intervals' && (
        <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              Saved Interval Templates
            </h2>
            <form onSubmit={handleSaveTemplate} className="flex items-center gap-2">
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Save current stages as template…"
                className="px-2.5 py-1.5 text-xs rounded-md bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] w-56"
              />
              <button
                type="submit"
                disabled={!templateName.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </button>
            </form>
          </div>
          {savedNotice && (
            <div className="text-xs text-[#9B1B2B] dark:text-[#F5A623] font-medium">{savedNotice}</div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {customTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="p-3 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0B0B0E] flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    {tpl.name}
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                    {tpl.description}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onUpdateCustomStages(tpl.stages.map((s) => ({ ...s })))}
                    className="text-xs font-semibold text-[#9B1B2B] dark:text-[#E64559] hover:underline"
                  >
                    Load Template
                  </button>
                  {!tpl.id.startsWith('tpl-repeated') &&
                    !tpl.id.startsWith('tpl-alactic') &&
                    !tpl.id.startsWith('tpl-quick') && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomTemplate(tpl.id)}
                        className="text-neutral-400 hover:text-rose-500 p-1"
                        aria-label={`Delete template ${tpl.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stage Configuration Table */}
      <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            {protocolMode === 'wingate-30s'
              ? 'Standard 30-Second Wingate Phases (Sprint locked to 30s Bar-Or standard)'
              : 'Custom Interval Sequence'}
          </h2>
          {protocolMode === 'custom-intervals' && (
            <button
              type="button"
              onClick={addStage}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Stage
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-[#101014]">
                <th className="py-2.5 px-3 w-10">#</th>
                <th className="py-2.5 px-3">Stage Name</th>
                <th className="py-2.5 px-3">Phase Type</th>
                <th className="py-2.5 px-3">Duration (s)</th>
                <th className="py-2.5 px-3">Load Mode</th>
                <th className="py-2.5 px-3">Target Load</th>
                {protocolMode === 'custom-intervals' && (
                  <th className="py-2.5 px-3 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {stages.map((stage, idx) => {
                const isLockedStandardSprint =
                  protocolMode === 'wingate-30s' && stage.type === 'sprint';
                return (
                  <tr key={stage.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 font-mono text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={stage.name}
                        disabled={protocolMode === 'wingate-30s'}
                        onChange={(e) => updateStage(idx, { name: e.target.value })}
                        className="w-full min-w-[140px] px-2 py-1 rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-70"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={stage.type}
                        disabled={protocolMode === 'wingate-30s'}
                        onChange={(e) => updateStage(idx, { type: e.target.value as StageType })}
                        className="px-2 py-1 rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-70"
                      >
                        <option value="warmup">Warm-Up</option>
                        <option value="spinup">Spin-Up</option>
                        <option value="sprint">Sprint</option>
                        <option value="recovery">Recovery</option>
                        <option value="cooldown">Cool-Down</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min={3}
                        max={3600}
                        step={1}
                        disabled={isLockedStandardSprint}
                        value={stage.durationSec}
                        onChange={(e) =>
                          updateStage(idx, {
                            durationSec: Math.max(3, parseInt(e.target.value, 10) || 10),
                          })
                        }
                        className="w-24 px-2 py-1 font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={stage.loadMode}
                        disabled={protocolMode === 'wingate-30s'}
                        onChange={(e) => {
                          const nextMode = e.target.value as StageLoadMode;
                          updateStage(idx, {
                            loadMode: nextMode,
                            ...(nextMode === 'fixed-torque' && !stage.targetTorqueNm
                              ? { targetTorqueNm: 50 }
                              : {}),
                          });
                        }}
                        className="px-2 py-1 rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-70"
                      >
                        <option value="bw-factor">% Body Weight</option>
                        <option value="fixed-torque">Fixed Torque (N·m)</option>
                        <option value="fixed-watts">Fixed Watts (ERG)</option>
                        <option value="unloaded">Unloaded Spin</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      {stage.loadMode === 'unloaded' ? (
                        <span className="font-mono text-slate-400">Minimal flywheel load</span>
                      ) : stage.loadMode === 'fixed-torque' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={5}
                            max={160}
                            step={1}
                            value={stage.targetTorqueNm ?? 50}
                            onChange={(e) =>
                              updateStage(idx, {
                                targetTorqueNm: Math.max(
                                  5,
                                  Math.min(160, parseFloat(e.target.value) || 50)
                                ),
                              })
                            }
                            className="w-20 px-2 py-1 font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                          />
                          <span className="font-mono text-slate-500">N·m</span>
                        </div>
                      ) : stage.loadMode === 'fixed-watts' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={20}
                            max={1500}
                            step={5}
                            value={stage.targetWatts}
                            onChange={(e) =>
                              updateStage(idx, {
                                targetWatts: Math.max(20, parseInt(e.target.value, 10) || 80),
                              })
                            }
                            className="w-20 px-2 py-1 font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B]"
                          />
                          <span className="font-mono text-slate-500">W</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={15}
                            step={0.5}
                            placeholder={`${activeResistanceFactorPct}`}
                            value={stage.bwFactorPct ?? ''}
                            disabled={protocolMode === 'wingate-30s'}
                            onChange={(e) =>
                              updateStage(idx, {
                                bwFactorPct:
                                  e.target.value === ''
                                    ? null
                                    : Math.max(1, Math.min(15, parseFloat(e.target.value) || 7.5)),
                              })
                            }
                            className="w-20 px-2 py-1 font-mono tabular-nums rounded bg-neutral-50 dark:bg-[#0B0B0E] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] disabled:opacity-70"
                          />
                          <span className="font-mono text-slate-500">
                            {stage.bwFactorPct === null
                              ? `% BW (Active: ${activeResistanceFactorPct}%)`
                              : '% BW'}
                          </span>
                        </div>
                      )}
                    </td>
                    {protocolMode === 'custom-intervals' && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveStage(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 disabled:opacity-30"
                            aria-label="Move stage up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStage(idx, 1)}
                            disabled={idx === customStages.length - 1}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 disabled:opacity-30"
                            aria-label="Move stage down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateStage(idx)}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                            aria-label="Duplicate stage"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStage(idx)}
                            disabled={customStages.length <= 1}
                            className="p-1 rounded hover:bg-rose-500/15 text-slate-500 hover:text-rose-500 disabled:opacity-30"
                            aria-label="Remove stage"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}
