import {
  carnivalDb,
  carnivalRoute,
  readBody,
  readId,
  TaxRateSchema,
  writeAudit,
} from '@/lib/carnival-pl-server';
import { NotFoundError, ValidationError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TABLES: Record<string, string> = {
  game: 'carnival_game_rates',
  category: 'carnival_expense_category_rates',
  tax: 'carnival_tax_rates',
};

/** Saves the income tax rate. Game and category rates are saved with their own form. */
export const POST = carnivalRoute('write', async ({ request, userId }) => {
  const input = await readBody(request, TaxRateSchema);
  const { data, error } = await carnivalDb
    .from('carnival_tax_rates')
    .upsert({ ...input, created_by: userId }, { onConflict: 'effective_from' })
    .select('id')
    .single();
  if (error) throw error;
  await writeAudit(userId, 'CARNIVAL_TAX_RATE_SAVED', 'carnival_tax_rates', data.id, { ...input });
  return data;
});

/** Removes one dated percentage, for example one saved with a wrong date. */
export const DELETE = carnivalRoute('write', async ({ request, userId }) => {
  const params = new URL(request.url).searchParams;
  const table = TABLES[params.get('kind') ?? ''];
  if (!table) throw new ValidationError('Unknown rate type');
  const id = readId(params.get('id'));
  const { data, error } = await carnivalDb.from(table).delete().eq('id', id).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Rate', id);
  await writeAudit(userId, 'CARNIVAL_RATE_DELETED', table, id, data as Record<string, unknown>);
  return { id };
});
