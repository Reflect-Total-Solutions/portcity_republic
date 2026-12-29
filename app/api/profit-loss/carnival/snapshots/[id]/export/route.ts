import { buildSnapshotExcel, buildSnapshotPdf } from '@/lib/carnival-export';
import { carnivalRoute, loadSnapshot, readId } from '@/lib/carnival-pl-server';
import { ValidationError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** ?format=pdf opens in the browser; ?format=xlsx downloads. */
export const GET = carnivalRoute<{ params: Promise<{ id: string }> }>('read', async ({ request, context }) => {
  const id = readId((await context.params).id);
  const format = new URL(request.url).searchParams.get('format');
  if (format !== 'pdf' && format !== 'xlsx') throw new ValidationError('Choose pdf or xlsx.');

  const snapshot = await loadSnapshot(id);
  const isPdf = format === 'pdf';
  return new Response(isPdf ? buildSnapshotPdf(snapshot) : buildSnapshotExcel(snapshot), {
    headers: {
      'Content-Type': isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `${isPdf ? 'inline' : 'attachment'}; filename="carnival-pl-${snapshot.from_date}-to-${snapshot.to_date}.${format}"`,
      'Cache-Control': 'no-store',
    },
  });
});
