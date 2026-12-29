import { carnivalRoute, deleteSetting, GameSchema, readBody, readId, saveGame } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export const PUT = carnivalRoute<Context>('write', async ({ request, context, userId }) =>
  saveGame(readId((await context.params).id), await readBody(request, GameSchema), userId)
);

export const DELETE = carnivalRoute<Context>('write', async ({ context, userId }) =>
  deleteSetting('carnival_games', readId((await context.params).id), userId)
);
