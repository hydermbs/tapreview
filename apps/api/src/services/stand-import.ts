import type { NewStand } from '@tapreview/shared';
import { normalizeStandId } from './stands.js';

export const MAX_STANDS_PER_IMPORT = 500;
const MAX_LOCATION_NOTE_LENGTH = 60;

export interface StandImport {
  readonly stands: readonly NewStand[];
  readonly errors: readonly string[];
}

function parseLine(line: string, lineNumber: number): NewStand | string {
  const commaIndex = line.indexOf(',');
  const rawId = commaIndex === -1 ? line : line.slice(0, commaIndex);
  const rawNote = commaIndex === -1 ? '' : line.slice(commaIndex + 1);
  const id = normalizeStandId(rawId);
  if (!id) return `Line ${lineNumber}: "${rawId.trim()}" is not a stand ID like DHRJ-STAND-021`;

  const note = rawNote.trim().replace(/^"(.*)"$/, '$1').trim();
  if (note.length > MAX_LOCATION_NOTE_LENGTH) return `Line ${lineNumber}: location note is longer than ${MAX_LOCATION_NOTE_LENGTH} characters`;
  return { id, locationNote: note || null };
}

const isHeaderLine = (line: string) => /^\s*id\s*(,|$)/i.test(line);

/** One stand per line: `ID` or `ID,location note`. An optional `id,location_note` header is skipped. */
export function parseStandCsv(text: string): StandImport {
  const lines = text
    .split(/\r?\n/)
    .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
    .filter(({ line }) => line !== '' && !isHeaderLine(line));
  if (lines.length > MAX_STANDS_PER_IMPORT) return { stands: [], errors: [`Import at most ${MAX_STANDS_PER_IMPORT} stands at a time`] };

  const parsed = lines.map(({ line, lineNumber }) => parseLine(line, lineNumber));
  const errors = parsed.filter((entry): entry is string => typeof entry === 'string');
  const unique = new Map(parsed.filter((entry): entry is NewStand => typeof entry !== 'string').map((stand) => [stand.id, stand]));
  return { stands: [...unique.values()], errors };
}

export interface StandRange {
  readonly prefix: string;
  readonly from: number;
  readonly to: number;
}

/** DHRJ, 1, 50 → DHRJ-STAND-001 … DHRJ-STAND-050. */
export function generateStandRange({ prefix, from, to }: StandRange): StandImport {
  const count = to - from + 1;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || count < 1) return { stands: [], errors: ['Enter a range like 1 to 50'] };
  if (count > MAX_STANDS_PER_IMPORT) return { stands: [], errors: [`Generate at most ${MAX_STANDS_PER_IMPORT} stands at a time`] };

  const ids = Array.from({ length: count }, (_, index) => normalizeStandId(`${prefix}-STAND-${String(from + index).padStart(3, '0')}`));
  if (ids.some((id) => id === null)) return { stands: [], errors: ['The prefix must be 2–6 letters, e.g. DHRJ'] };
  return { stands: ids.flatMap((id) => (id ? [{ id, locationNote: null }] : [])), errors: [] };
}
