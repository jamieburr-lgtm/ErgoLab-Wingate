import type { SubjectProfile } from '../types/ergometer';
import { lbsToKg } from './wingatePhysics';

export interface RosterParticipant {
  key: string;
  subject: SubjectProfile;
}

const ROSTER_STORAGE_KEY = 'wingatelab_participant_roster_v1';

export function loadStoredRoster(): RosterParticipant[] {
  try {
    const raw = window.localStorage.getItem(ROSTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RosterParticipant =>
        Boolean(item && typeof item.key === 'string' && item.subject && typeof item.subject.weightKg === 'number')
    );
  } catch {
    return [];
  }
}

export function saveStoredRoster(roster: RosterParticipant[]): void {
  try {
    if (roster.length === 0) {
      window.localStorage.removeItem(ROSTER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(ROSTER_STORAGE_KEY, JSON.stringify(roster));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeSex(raw: string): 'M' | 'F' | 'Other' | '' {
  const val = raw.trim().toLowerCase();
  if (!val) return '';
  if (val === 'm' || val === 'male' || val === 'man') return 'M';
  if (val === 'f' || val === 'female' || val === 'woman') return 'F';
  if (val === 'other' || val === 'non-binary' || val === 'nb' || val === 'x') return 'Other';
  return '';
}

/**
 * Parses a participant roster CSV into pre-loadable SubjectProfile entries.
 * Recognizes common lab spreadsheet headers (e.g. Subject ID, Name, Weight (kg) / Weight (lb),
 * Sex, Age, Crank (mm), Seat Height (cm), Notes).
 */
export function parseParticipantRosterCSV(csvText: string): RosterParticipant[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length < 2) {
    throw new Error('CSV needs a header row and at least one participant row (e.g. Subject ID, Weight kg, Sex, Age).');
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());

  const findCol = (patterns: RegExp[]): number =>
    headers.findIndex((h) => patterns.some((p) => p.test(h)));

  const idIdx = findCol([/^subject id$/, /^participant id$/, /^sub id$/, /^id$/, /^code$/]);
  const nameIdx = findCol([/^name$/, /^athlete/, /^subject name$/, /^participant$/]);
  const weightKgIdx = findCol([/^weight kg$/, /^mass kg$/, /^body mass/, /^body weight/, /^weight$/, /^mass$/, /^kg$/]);
  const weightLbIdx = findCol([/^weight lb/, /^weight lbs/, /^lbs$/, /^pounds$/]);
  const sexIdx = findCol([/^sex$/, /^gender$/]);
  const ageIdx = findCol([/^age/]);
  const crankIdx = findCol([/^crank/]);
  const seatIdx = findCol([/^seat/]);
  const notesIdx = findCol([/^note/]);

  if (idIdx === -1 && nameIdx === -1) {
    throw new Error('Could not find a "Subject ID" or "Name" column in the CSV header.');
  }

  const useLbs = weightKgIdx === -1 && weightLbIdx !== -1;
  const weightIdx = weightKgIdx !== -1 ? weightKgIdx : weightLbIdx;

  const map = new Map<string, RosterParticipant>();

  for (let r = 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r]);
    const subjectId = idIdx !== -1 ? (cols[idIdx] || '').trim() : '';
    const name = nameIdx !== -1 ? (cols[nameIdx] || '').trim() : '';
    if (!subjectId && !name) continue;

    let weightKg = 75.0;
    if (weightIdx !== -1 && cols[weightIdx]) {
      const parsedW = parseFloat(cols[weightIdx]);
      if (Number.isFinite(parsedW) && parsedW > 0) {
        const converted = useLbs ? lbsToKg(parsedW) : parsedW;
        if (converted >= 25 && converted <= 250) {
          weightKg = Number(converted.toFixed(1));
        }
      }
    }

    const sex = sexIdx !== -1 ? normalizeSex(cols[sexIdx] || '') : '';
    const rawAge = ageIdx !== -1 ? parseInt(cols[ageIdx] || '', 10) : NaN;
    const ageYears = Number.isFinite(rawAge) && rawAge >= 8 && rawAge <= 105 ? rawAge : null;

    const rawCrank = crankIdx !== -1 ? parseFloat(cols[crankIdx] || '') : NaN;
    const crankLengthMm =
      Number.isFinite(rawCrank) && rawCrank >= 145 && rawCrank <= 190 ? rawCrank : 172.5;

    const rawSeat = seatIdx !== -1 ? parseFloat(cols[seatIdx] || '') : NaN;
    const seatHeightCm =
      Number.isFinite(rawSeat) && rawSeat >= 40 && rawSeat <= 120 ? Number(rawSeat.toFixed(1)) : null;

    const notes = notesIdx !== -1 ? (cols[notesIdx] || '').trim() : '';

    const key = `roster:${(subjectId || name).toLowerCase()}`;
    map.set(key, {
      key,
      subject: {
        name,
        subjectId,
        weightKg,
        weightUnit: useLbs ? 'lbs' : 'kg',
        crankLengthMm,
        seatHeightCm,
        sex,
        ageYears,
        notes,
      },
    });
  }

  const results = Array.from(map.values());
  if (results.length === 0) {
    throw new Error('No valid participant rows found in this CSV file.');
  }
  return results;
}
