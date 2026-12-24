import React, { useRef, useState } from 'react';
import {
  Archive,
  BarChart3,
  Download,
  FileJson,
  FileSpreadsheet,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { RecordedSession } from '../types/ergometer';
import {
  exportAllSessionsBackupJSON,
  exportAllSessionsMasterCSV,
  exportSessionToCSV,
  exportSessionToJSON,
} from '../utils/wingatePhysics';

interface SessionsArchiveProps {
  sessions: RecordedSession[];
  onInspectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onImportSessions: (imported: RecordedSession[]) => number;
  onLoadSampleSession?: () => void;
}

export const SessionsArchive: React.FC<SessionsArchiveProps> = ({
  sessions,
  onInspectSession,
  onDeleteSession,
  onImportSessions,
  onLoadSampleSession,
}) => {
  const [query, setQuery] = useState('');
  const [importStatus, setImportStatus] = useState<{ type: 'ok' | 'err'; message: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = sessions.filter((s) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      s.subject.name.toLowerCase().includes(q) ||
      s.subject.subjectId.toLowerCase().includes(q) ||
      (s.subject.notes || '').toLowerCase().includes(q) ||
      s.protocolName.toLowerCase().includes(q) ||
      s.deviceName.toLowerCase().includes(q)
    );
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(String(reader.result)) as
          | RecordedSession
          | { sessions?: RecordedSession[] }
          | RecordedSession[];

        let candidates: RecordedSession[] = [];
        if (Array.isArray(raw)) {
          candidates = raw;
        } else if (raw && typeof raw === 'object' && 'sessions' in raw && Array.isArray(raw.sessions)) {
          candidates = raw.sessions;
        } else if (raw && typeof raw === 'object' && 'id' in raw) {
          candidates = [raw as RecordedSession];
        }

        const valid = candidates.filter(
          (item) => item && typeof item.id === 'string' && Array.isArray(item.samples) && item.analysis?.primary
        );

        if (valid.length === 0) {
          throw new Error('No valid WingateLab session records found in this JSON file.');
        }

        const addedCount = onImportSessions(valid);
        setImportStatus({
          type: 'ok',
          message:
            addedCount > 0
              ? `Imported ${addedCount} session${addedCount === 1 ? '' : 's'} into the local lab archive.`
              : `Parsed ${valid.length} session${valid.length === 1 ? '' : 's'} (all already present in archive).`,
        });
      } catch (err) {
        setImportStatus({
          type: 'err',
          message: err instanceof Error ? err.message : 'Failed to parse JSON backup file.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
            Local Session Archive &amp; Lab Backup
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            {sessions.length} recorded session{sessions.length === 1 ? '' : 's'} stored offline on this PC. Export a master CSV for SPSS/Excel or back up the entire archive to JSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter subject, ID, notes…"
              className="pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#141418] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-[#9B1B2B] w-52"
            />
          </div>

          <button
            type="button"
            disabled={sessions.length === 0}
            onClick={() => exportAllSessionsMasterCSV(sessions)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#9B1B2B] hover:bg-[#B41F32] text-white transition-colors whitespace-nowrap disabled:opacity-40"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Master CSV
          </button>

          <button
            type="button"
            disabled={sessions.length === 0}
            onClick={() => exportAllSessionsBackupJSON(sessions)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap disabled:opacity-40"
          >
            <Archive className="w-3.5 h-3.5" />
            Backup All (.json)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Restore / Import
          </button>
        </div>
      </div>

      {importStatus && (
        <div
          className={`p-3 rounded-md border text-xs ${
            importStatus.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {importStatus.message}
        </div>
      )}

      <div className="bg-white dark:bg-[#141418] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-neutral-500 dark:text-neutral-400 space-y-3">
            <div>
              {sessions.length === 0
                ? 'No sessions recorded yet. Run a Wingate test from the Console to archive results here.'
                : 'No archived sessions match your filter.'}
            </div>
            {sessions.length === 0 && onLoadSampleSession && (
              <div>
                <button
                  type="button"
                  onClick={onLoadSampleSession}
                  className="px-4 py-2 text-xs font-semibold rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                >
                  Load Sample 30s Wingate
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-[#101014]">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Protocol</th>
                  <th className="py-2.5 px-4 text-right">Mass</th>
                  <th className="py-2.5 px-4 text-right">Factor</th>
                  <th className="py-2.5 px-4 text-right">Peak 5s</th>
                  <th className="py-2.5 px-4 text-right">Rel Peak</th>
                  <th className="py-2.5 px-4 text-right">Mean</th>
                  <th className="py-2.5 px-4 text-right">Fatigue</th>
                  <th className="py-2.5 px-4 text-right">RPE / Lac</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs font-mono tabular-nums">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30">
                    <td className="py-3 px-4 text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {new Date(s.createdAtIso).toLocaleDateString()}{' '}
                      <span className="text-[10px]">
                        {new Date(s.createdAtIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-sans font-medium text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                      <div>
                        {s.subject.name || s.subject.subjectId || 'Unnamed'}{' '}
                        {s.subject.name && s.subject.subjectId && (
                          <span className="text-[11px] font-mono text-neutral-400">
                            {s.subject.subjectId}
                          </span>
                        )}
                      </div>
                      {s.subject.notes && (
                        <div className="text-[11px] font-normal text-neutral-500 dark:text-neutral-400 truncate max-w-[200px]">
                          {s.subject.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-sans text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                      {s.protocolName}
                    </td>
                    <td className="py-3 px-4 text-right">{s.subject.weightKg.toFixed(1)} kg</td>
                    <td className="py-3 px-4 text-right">{s.resistanceFactorPct.toFixed(1)}%</td>
                    <td className="py-3 px-4 text-right text-[#9B1B2B] dark:text-[#E64559] font-semibold">
                      {s.analysis.primary.peakPower5sW.toFixed(0)} W
                    </td>
                    <td className="py-3 px-4 text-right">
                      {s.analysis.primary.peakPowerRelativeWkg.toFixed(2)} W/kg
                    </td>
                    <td className="py-3 px-4 text-right">
                      {s.analysis.primary.meanPowerW.toFixed(0)} W
                    </td>
                    <td className="py-3 px-4 text-right text-amber-600 dark:text-[#F5A623]">
                      {s.analysis.primary.fatigueIndexPct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {s.subject.rpeBorg != null || s.subject.lactatePostMmol != null
                        ? `${s.subject.rpeBorg ?? '—'} / ${
                            s.subject.lactatePostMmol != null ? `${s.subject.lactatePostMmol}` : '—'
                          }`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onInspectSession(s.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-sans font-semibold rounded bg-[#9B1B2B]/12 text-[#9B1B2B] dark:text-[#E64559] hover:bg-[#9B1B2B]/22 transition-colors"
                        >
                          <BarChart3 className="w-3 h-3" />
                          Analyze
                        </button>
                        <button
                          type="button"
                          onClick={() => exportSessionToCSV(s)}
                          className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500 dark:text-neutral-400"
                          title="Export CSV"
                          aria-label="Export session to CSV"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => exportSessionToJSON(s)}
                          className="p-1.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500 dark:text-neutral-400"
                          title="Export JSON"
                          aria-label="Export session to JSON"
                        >
                          <FileJson className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(s.id)}
                          className="p-1.5 rounded hover:bg-rose-500/15 text-neutral-500 hover:text-rose-500"
                          title="Delete session"
                          aria-label="Delete session"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
