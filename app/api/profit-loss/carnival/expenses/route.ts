import {
  carnivalDb,
  carnivalRoute,
  ExpenseEntrySchema,
  loadExpenseEntries,
  readBody,
  readRange,
  writeAudit,
} from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = carnivalRoute('read', async ({ request }) => {
  const { from, to } = readRange(request);
  return loadExpenseEntries(from, to);
});

export const POST = carnivalRoute('write', async ({ request, userId }) => {
  const input = await readBody(request, ExpenseEntrySchema);
  const { data, error } = await carnivalDb
    .from('carnival_expense_entries')
    .insert({ ...input, description: input.description || null, created_by: userId })
    .select('id')
    .single();
  if (error) throw error;
  await writeAudit(userId, 'CARNIVAL_EXPENSE_CREATED', 'carnival_expense_entries', data.id, { ...input });
  return data;
});
