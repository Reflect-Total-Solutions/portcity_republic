import { IMPORT_COLUMNS, parseCarnivalImport } from '@/lib/carnival-import';
import { carnivalRoute, loadCarnivalSettings, saveDailyEntries } from '@/lib/carnival-pl-server';
import { ERROR_CODES, HTTP_STATUS } from '@/lib/constants';
import { ValidationError } from '@/lib/errors';
import { createExcelBuffer } from '@/lib/export-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Downloads a template that lists every game. */
export const GET = carnivalRoute('read', async () => {
  const { games } = await loadCarnivalSettings();
  const rows = games
    .filter((game) => game.share_basis === 'game_income')
    .map((game) =>
      Object.fromEntries(IMPORT_COLUMNS.map((column) => [column, column === 'Game' ? game.name : '']))
    );
  return new Response(createExcelBuffer(rows, 'Daily income'), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="carnival-daily-income-template.xlsx"',
      'Cache-Control': 'no-store',
    },
  });
});

/** Saves the whole file, or nothing when any row is wrong. */
export const POST = carnivalRoute('write', async ({ request, userId }) => {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) throw new ValidationError('Choose a file to import.');
  if (file.size > MAX_FILE_BYTES) throw new ValidationError('The file is larger than 2 MB.');

  const { games } = await loadCarnivalSettings();
  const { rows, errors } = parseCarnivalImport(
    await file.arrayBuffer(),
    games.filter((game) => game.share_basis === 'game_income')
  );
  if (errors.length) {
    return Response.json(
      {
        error: 'Nothing was imported. Correct these rows and try again.',
        code: ERROR_CODES.VALIDATION_ERROR,
        details: errors.slice(0, 20),
        more: Math.max(0, errors.length - 20),
      },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  const dates = rows.map((row) => row.entry_date).sort();
  await saveDailyEntries(rows, 'import', userId);
  return { saved: rows.length, from: dates[0], to: dates[dates.length - 1] };
});
