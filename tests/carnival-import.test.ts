import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as XLSX from 'xlsx';

import { parseCarnivalImport } from '../lib/carnival-import';

const GAMES = [
  { id: 'avr', name: 'AVR' },
  { id: 'own', name: 'Own Games' },
];

const csv = (text: string): ArrayBuffer => new Uint8Array(Buffer.from(text, 'utf8')).buffer;
const xlsx = (rows: unknown[][]): ArrayBuffer => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Sheet1');
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer).buffer;
};

test('reads a CSV without guessing dates or amounts', () => {
  const { rows, errors } = parseCarnivalImport(
    csv('Date,Game,Income,Card Income,Direct Cost,Note\n2026-11-05,avr,"1,250.50",250,,rain\n2026-11-05,Own Games,0,,-10,\n'),
    GAMES
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(rows, [
    { game_id: 'avr', entry_date: '2026-11-05', income: 1250.5, card_income: 250, expense_adjustment: 0, note: 'rain' },
    { game_id: 'own', entry_date: '2026-11-05', income: 0, card_income: null, expense_adjustment: -10, note: null },
  ]);
});

test('reads Excel dates, and skips blank and untouched template rows', () => {
  const nov5 = 46331; // Excel serial number of 2026-11-05
  const { rows, errors } = parseCarnivalImport(
    xlsx([['Date', 'Game', 'Income'], [nov5, 'AVR', 500], [], [null, 'Own Games', null]]),
    GAMES
  );
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entry_date, '2026-11-05');
});

test('refuses wrong rows and says which', () => {
  const { errors } = parseCarnivalImport(
    csv(
      [
        'Date,Game,Income,Card Income',
        '05/11/2026,AVR,100,',
        '2026-11-05,Unknown,100,',
        '2026-11-05,AVR,-5,',
        '2026-11-05,AVR,100,200',
        '2026-11-06,AVR,abc,',
        '2026-11-07,AVR,1,',
        '2026-11-07,AVR,2,',
      ].join('\n')
    ),
    GAMES
  );
  assert.deepEqual(errors.map((e) => e.slice(0, 6)), ['Row 2:', 'Row 3:', 'Row 4:', 'Row 5:', 'Row 6:', 'Row 8:']);
});

test('refuses a file without the needed columns', () => {
  assert.match(parseCarnivalImport(csv('Day,Amount\n1,2\n'), GAMES).errors[0], /Missing column: Date, Game, Income/);
});
