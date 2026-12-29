import { carnivalRoute, GameSchema, readBody, saveGame } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = carnivalRoute('write', async ({ request, userId }) =>
  saveGame(null, await readBody(request, GameSchema), userId)
);
