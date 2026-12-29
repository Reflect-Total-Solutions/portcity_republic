/**
 * Reads a daily Carnival income file (.xlsx or .csv).
 * Columns: Date, Game, Income, Card Income, Direct Cost, Note.
 */
import * as XLSX from 'xlsx';

import { isIsoDate, round2 } from '@/lib/carnival-pl';

export const IMPORT_COLUMNS = ['Date', 'Game', 'Income', 'Card Income', 'Direct Cost', 'Note'] as const;
export const MAX_IMPORT_ROWS = 5000;

export interface CarnivalImportRow {
  game_id: string;
  entry_date: string;
  income: number | null;
  card_income: number | null;
  expense_adjustment: number;
  note: string | null;
}

const normalize = (value: unknown) => String(value ?? '').trim().toLowerCase();

function readDate(value: unknown): string | null {
  if (typeof value === 'number') {
    const parts = XLSX.SSF.parse_date_code(value);
    if (!parts) return null;
    const iso = `${parts.y}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`;
    return isIsoDate(iso) ? iso : null;
  }
  // Only yyyy-MM-dd as text: 05/11/2026 could mean 5 November or 11 May.
  const text = String(value ?? '').trim();
  return isIsoDate(text) ? text : null;
}

/** undefined = not a number, null = empty cell */
function readAmount(value: unknown): number | null | undefined {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? round2(value) : undefined;
  const text = String(value).trim();
  if (!text) return null;
  if (!/^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(text)) return undefined;
  return round2(Number(text.replace(/,/g, '')));
}

export function parseCarnivalImport(
  file: ArrayBuffer,
  games: Array<{ id: string; name: string }>
): { rows: CarnivalImportRow[]; errors: string[] } {
  let table: unknown[][];
  try {
    // raw keeps CSV text as written, so dates and amounts are not guessed.
    const workbook = XLSX.read(new Uint8Array(file), { type: 'array', raw: true, sheetRows: MAX_IMPORT_ROWS + 2 });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    table = sheet ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, blankrows: true }) : [];
  } catch {
    return { rows: [], errors: ['The file could not be read. Use an .xlsx or .csv file.'] };
  }

  const header = (table[0] ?? []).map(normalize);
  const column = (name: (typeof IMPORT_COLUMNS)[number]) => header.indexOf(normalize(name));
  const missing = (['Date', 'Game', 'Income'] as const).filter((name) => column(name) < 0);
  if (missing.length) {
    return { rows: [], errors: [`Missing column: ${missing.join(', ')}. The first row must hold the column names.`] };
  }
  if (table.length - 1 > MAX_IMPORT_ROWS) {
    return { rows: [], errors: [`The file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files.`] };
  }

  const gameIds = new Map(games.map((g) => [normalize(g.name), g.id]));
  const seen = new Set<string>();
  const rows: CarnivalImportRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < table.length; i += 1) {
    const cells = table[i] ?? [];
    // Blank rows, and template rows where only the game name is filled in, are skipped.
    if (cells.every((cell, index) => index === column('Game') || String(cell ?? '').trim() === '')) continue;
    const cell = (name: (typeof IMPORT_COLUMNS)[number]) => (column(name) < 0 ? null : cells[column(name)]);
    const fail = (message: string) => errors.push(`Row ${i + 1}: ${message}`);

    const date = readDate(cell('Date'));
    const gameId = gameIds.get(normalize(cell('Game')));
    const income = readAmount(cell('Income'));
    const card = readAmount(cell('Card Income'));
    const cost = readAmount(cell('Direct Cost'));
    const note = String(cell('Note') ?? '').trim();

    if (!date) fail('the date must be an Excel date or yyyy-MM-dd.');
    else if (!gameId) fail(`game "${String(cell('Game') ?? '')}" is not in Settings.`);
    else if (income === undefined || (income !== null && income < 0)) fail('income must be a number, 0 or more.');
    else if (card === undefined || (card !== null && card < 0)) fail('card income must be a number, 0 or more.');
    else if (cost === undefined) fail('direct cost must be a number.');
    else if (card !== null && (income === null || card > income)) fail('card income cannot be more than income.');
    else if (income === null && !cost) fail('enter an income or a direct cost.');
    else if (note.length > 300) fail('the note is longer than 300 characters.');
    else if (seen.has(`${gameId}|${date}`)) fail('this game and date appear twice in the file.');
    else {
      seen.add(`${gameId}|${date}`);
      rows.push({
        game_id: gameId,
        entry_date: date,
        income,
        card_income: card,
        expense_adjustment: cost ?? 0,
        note: note || null,
      });
    }
  }

  if (!rows.length && !errors.length) errors.push('The file has no rows.');
  return { rows, errors };
}
