import { amendStatement } from '@/lib/carnival-pl';
import {
  carnivalDb,
  carnivalRoute,
  computeCarnivalReport,
  loadSnapshot,
  readBody,
  readId,
  SnapshotUpdateSchema,
  snapshotTotals,
  writeAudit,
} from '@/lib/carnival-pl-server';
import { NotFoundError, ValidationError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export const GET = carnivalRoute<Context>('read', async ({ context }) => loadSnapshot(readId((await context.params).id)));

/** Changes the note, and the figures if asked: typed corrections, or a fresh calculation. */
export const PUT = carnivalRoute<Context>('write', async ({ request, context, userId }) => {
  const id = readId((await context.params).id);
  const input = await readBody(request, SnapshotUpdateSchema);
  const before = await loadSnapshot(id);

  let statement = before.statement;
  if (input.recalculate) {
    statement = (await computeCarnivalReport(before.from_date, before.to_date)).statement;
    statement.changed = { at: new Date().toISOString(), how: 'recalculated' };
  } else if (input.edits) {
    const known = new Set([
      ...statement.games.map((g) => g.game_id ?? 'unassigned'),
      ...[...statement.direct_lines, ...statement.admin_lines, ...statement.finance_lines].map((l) => l.key),
    ]);
    const keys = [...Object.keys(input.edits.incomes), ...Object.keys(input.edits.lines)];
    if (keys.some((key) => !known.has(key))) throw new ValidationError('A changed line is not in this snapshot.');
    statement = amendStatement(statement, input.edits);
    statement.changed = { at: new Date().toISOString(), how: 'edited' };
  }

  const { data, error } = await carnivalDb
    .from('carnival_pl_snapshots')
    .update({ note: input.note || null, statement, ...snapshotTotals(statement) })
    .eq('id', id)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Snapshot', id);
  await writeAudit(userId, 'CARNIVAL_SNAPSHOT_UPDATED', 'carnival_pl_snapshots', id, {
    ...input,
    before: { note: before.note, ...snapshotTotals(before.statement) },
    after: snapshotTotals(statement),
  });
  return data;
});

export const DELETE = carnivalRoute<Context>('write', async ({ context, userId }) => {
  const id = readId((await context.params).id);
  const { data, error } = await carnivalDb
    .from('carnival_pl_snapshots')
    .delete()
    .eq('id', id)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Snapshot', id);
  await writeAudit(userId, 'CARNIVAL_SNAPSHOT_DELETED', 'carnival_pl_snapshots', id, { ...data });
  return { id };
});
