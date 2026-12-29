import {
  carnivalRoute,
  DailyEntriesSchema,
  loadCarnivalDay,
  readBody,
  saveDailyEntries,
} from '@/lib/carnival-pl-server';
import { isIsoDate } from '@/lib/carnival-pl';
import { ValidationError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = carnivalRoute('read', async ({ request }) => {
  const date = new URL(request.url).searchParams.get('date');
  if (!isIsoDate(date)) throw new ValidationError('Choose a valid date.');
  return loadCarnivalDay(date);
});

export const PUT = carnivalRoute('write', async ({ request, userId }) => {
  const { date, rows } = await readBody(request, DailyEntriesSchema);
  const saved = await saveDailyEntries(
    rows.map((row) => ({ ...row, entry_date: date })),
    'manual',
    userId
  );
  return { saved };
});
