import { carnivalRoute, deleteSetting, CategorySchema, readBody, readId, saveCategory } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export const PUT = carnivalRoute<Context>('write', async ({ request, context, userId }) =>
  saveCategory(readId((await context.params).id), await readBody(request, CategorySchema), userId)
);

export const DELETE = carnivalRoute<Context>('write', async ({ context, userId }) =>
  deleteSetting('carnival_expense_categories', readId((await context.params).id), userId)
);
