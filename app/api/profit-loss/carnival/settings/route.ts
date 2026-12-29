import { carnivalRoute, loadCarnivalSettings } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = carnivalRoute('read', () => loadCarnivalSettings());
