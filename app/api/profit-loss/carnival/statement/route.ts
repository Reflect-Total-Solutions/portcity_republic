import { carnivalRoute, computeCarnivalReport, readRange } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = carnivalRoute('read', async ({ request }) => {
  const { from, to } = readRange(request);
  return computeCarnivalReport(from, to);
});
