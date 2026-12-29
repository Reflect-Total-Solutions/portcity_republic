import { carnivalRoute, CategorySchema, readBody, saveCategory } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = carnivalRoute('write', async ({ request, userId }) =>
  saveCategory(null, await readBody(request, CategorySchema), userId)
);
