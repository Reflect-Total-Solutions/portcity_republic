import {
  carnivalDb,
  carnivalRoute,
  ExpenseEntrySchema,
  readBody,
  readId,
  writeAudit,
} from '@/lib/carnival-pl-server';
import { NotFoundError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export const PUT = carnivalRoute<Context>('write', async ({ request, context, userId }) => {
  const id = readId((await context.params).id);
  const input = await readBody(request, ExpenseEntrySchema);
  const { data, error } = await carnivalDb
    .from('carnival_expense_entries')
    .update({ ...input, description: input.description || null })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Expense', id);
  await writeAudit(userId, 'CARNIVAL_EXPENSE_UPDATED', 'carnival_expense_entries', id, { ...input });
  return data;
});

export const DELETE = carnivalRoute<Context>('write', async ({ context, userId }) => {
  const id = readId((await context.params).id);
  const { data, error } = await carnivalDb
    .from('carnival_expense_entries')
    .delete()
    .eq('id', id)
    .select('id, category_id, period_start, period_end, amount')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Expense', id);
  await writeAudit(userId, 'CARNIVAL_EXPENSE_DELETED', 'carnival_expense_entries', id, { ...data });
  return { id };
});
