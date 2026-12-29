import {
  carnivalDb,
  carnivalRoute,
  checkRange,
  computeCarnivalReport,
  readBody,
  SnapshotSchema,
  snapshotTotals,
  writeAudit,
} from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SUMMARY =
  'id, from_date, to_date, total_income, gross_profit, net_profit_before_tax, net_profit_after_tax, note, created_at';

export const GET = carnivalRoute('read', async () => {
  const { data, error } = await carnivalDb
    .from('carnival_pl_snapshots')
    .select(SUMMARY)
    .order('created_at', { ascending: false })
    .order('id')
    .limit(100);
  if (error) throw error;
  return data ?? [];
});

/** Calculates the statement on the server and stores it exactly as it is now. */
export const POST = carnivalRoute('write', async ({ request, userId }) => {
  const input = await readBody(request, SnapshotSchema);
  const { from, to } = checkRange(input.from, input.to);
  const { statement } = await computeCarnivalReport(from, to);
  const { data, error } = await carnivalDb
    .from('carnival_pl_snapshots')
    .insert({
      from_date: from,
      to_date: to,
      ...snapshotTotals(statement),
      statement,
      note: input.note || null,
      created_by: userId,
    })
    .select(SUMMARY)
    .single();
  if (error) throw error;
  await writeAudit(userId, 'CARNIVAL_SNAPSHOT_SAVED', 'carnival_pl_snapshots', data.id, { from, to });
  return data;
});
