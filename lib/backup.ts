import { z } from 'zod';

export const BACKUP_FORMAT_VERSION = '1.0' as const;
export const BACKUP_APP_NAME = 'portcity-republic' as const;

/**
 * Tables in topological dependency order for safe upsert/restore.
 */
export const BACKUP_TABLES = [
  'users',
  'categories',
  'activities',
  'transaction_groups',
  'transactions',
  'tokens',
  'audit_log',
  'error_logs',
  'printer_status_cache',
] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];

export type BackupTablesData = Record<BackupTableName, Record<string, unknown>[]>;

export interface BackupPayload {
  version: string;
  app: string;
  created_at: string;
  created_by: string | null;
  timezone: string;
  counts: Record<BackupTableName, number>;
  tables: BackupTablesData;
}

export const BackupPayloadSchema = z.object({
  version: z.string().min(1),
  app: z.literal(BACKUP_APP_NAME),
  created_at: z.string().min(1),
  created_by: z.string().nullable().optional(),
  timezone: z.string().optional(),
  counts: z.record(z.string(), z.number()).optional(),
  tables: z.object({
    users: z.array(z.record(z.string(), z.unknown())).default([]),
    categories: z.array(z.record(z.string(), z.unknown())).default([]),
    activities: z.array(z.record(z.string(), z.unknown())).default([]),
    transaction_groups: z.array(z.record(z.string(), z.unknown())).default([]),
    transactions: z.array(z.record(z.string(), z.unknown())).default([]),
    tokens: z.array(z.record(z.string(), z.unknown())).default([]),
    audit_log: z.array(z.record(z.string(), z.unknown())).default([]),
    error_logs: z.array(z.record(z.string(), z.unknown())).default([]),
    printer_status_cache: z.array(z.record(z.string(), z.unknown())).default([]),
  }),
});

export interface TableRestoreResult {
  table: BackupTableName;
  total: number;
  restored: number;
  skipped: number;
  error?: string;
}

function escapeSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function toSqlLiteral(value: unknown): string {
  if (value === null || value === undefined) {
    return 'NULL';
  }
  if (typeof value === 'boolean') {
    return value ? 'TRUE' : 'FALSE';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'NULL';
  }
  if (typeof value === 'object') {
    return `${escapeSqlString(JSON.stringify(value))}::jsonb`;
  }
  return escapeSqlString(String(value));
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

/**
 * Generates a self-contained PostgreSQL-compatible SQL backup script:
 * 1. Idempotent schema creation (extensions, enums, CREATE TABLE IF NOT EXISTS)
 *    so it works on both fresh local PostgreSQL databases and existing Supabase projects.
 * 2. Idempotent INSERT ... ON CONFLICT (id) DO UPDATE statements in dependency order.
 */
export function generateSqlBackup(backup: BackupPayload): string {
  const lines: string[] = [
    `-- Port City Republic Database Backup`,
    `-- Generated At: ${backup.created_at}`,
    `-- Created By: ${backup.created_by ?? 'unknown'}`,
    `-- Timezone: ${backup.timezone}`,
    ``,
    `BEGIN;`,
    ``,
    `CREATE SCHEMA IF NOT EXISTS public;`,
    `CREATE EXTENSION IF NOT EXISTS pgcrypto;`,
    ``,
    `DO $$`,
    `BEGIN`,
    `  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN`,
    `    CREATE TYPE public.user_role AS ENUM ('cashier', 'admin', 'vendor');`,
    `  END IF;`,
    `  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'price_type') THEN`,
    `    CREATE TYPE public.price_type AS ENUM ('local', 'foreign');`,
    `  END IF;`,
    `  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'print_status') THEN`,
    `    CREATE TYPE public.print_status AS ENUM ('pending', 'printed', 'failed');`,
    `  END IF;`,
    `  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_method_type') THEN`,
    `    CREATE TYPE public.payment_method_type AS ENUM ('cash', 'card');`,
    `  END IF;`,
    `END $$;`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.users (`,
    `  id uuid PRIMARY KEY,`,
    `  email text NOT NULL UNIQUE,`,
    `  role public.user_role NOT NULL DEFAULT 'cashier',`,
    `  display_name text NOT NULL,`,
    `  phone text,`,
    `  is_active boolean NOT NULL DEFAULT true,`,
    `  failed_login_attempts integer NOT NULL DEFAULT 0,`,
    `  locked_until timestamptz,`,
    `  created_at timestamptz NOT NULL DEFAULT now(),`,
    `  updated_at timestamptz NOT NULL DEFAULT now()`,
    `);`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.categories (`,
    `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
    `  name text NOT NULL UNIQUE,`,
    `  description text,`,
    `  is_active boolean NOT NULL DEFAULT true,`,
    `  created_at timestamptz NOT NULL DEFAULT now(),`,
    `  updated_at timestamptz NOT NULL DEFAULT now()`,
    `);`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.activities (`,
    `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
    `  name text NOT NULL,`,
    `  description text,`,
    `  category_id uuid REFERENCES public.categories(id),`,
    `  image_url text,`,
    `  vendor_id uuid REFERENCES public.users(id) ON DELETE SET NULL,`,
    `  local_price numeric(10, 2) NOT NULL DEFAULT 0,`,
    `  foreign_price numeric(10, 2) NOT NULL DEFAULT 0,`,
    `  is_active boolean NOT NULL DEFAULT true,`,
    `  display_order integer NOT NULL DEFAULT 0,`,
    `  created_at timestamptz NOT NULL DEFAULT now(),`,
    `  updated_at timestamptz NOT NULL DEFAULT now(),`,
    `  deleted_at timestamptz`,
    `);`,
    `ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS image_url text;`,
    `ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS vendor_id uuid REFERENCES public.users(id) ON DELETE SET NULL;`,
    `ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS deleted_at timestamptz;`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.transaction_groups (`,
    `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
    `  cashier_id uuid NOT NULL REFERENCES public.users(id),`,
    `  started_at timestamptz NOT NULL DEFAULT now(),`,
    `  completed_at timestamptz,`,
    `  notes text,`,
    `  payment_method public.payment_method_type NOT NULL DEFAULT 'cash',`,
    `  idempotency_key uuid UNIQUE,`,
    `  created_at timestamptz NOT NULL DEFAULT now()`,
    `);`,
    `ALTER TABLE public.transaction_groups ADD COLUMN IF NOT EXISTS payment_method public.payment_method_type NOT NULL DEFAULT 'cash';`,
    `ALTER TABLE public.transaction_groups ADD COLUMN IF NOT EXISTS idempotency_key uuid;`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.transactions (`,
    `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
    `  transaction_group_id uuid NOT NULL REFERENCES public.transaction_groups(id) ON DELETE CASCADE,`,
    `  cashier_id uuid NOT NULL REFERENCES public.users(id),`,
    `  activity_id uuid NOT NULL REFERENCES public.activities(id),`,
    `  price_type public.price_type NOT NULL,`,
    `  payment_method public.payment_method_type NOT NULL DEFAULT 'cash',`,
    `  amount numeric(10, 2) NOT NULL,`,
    `  token_index integer,`,
    `  token_total integer,`,
    `  txn_reference text NOT NULL UNIQUE,`,
    `  print_status public.print_status NOT NULL DEFAULT 'pending',`,
    `  printed_at timestamptz,`,
    `  cancelled_at timestamptz,`,
    `  exchanged_to_transaction_id uuid REFERENCES public.transactions(id),`,
    `  exchanged_from_transaction_id uuid REFERENCES public.transactions(id),`,
    `  is_exchanged boolean NOT NULL DEFAULT false,`,
    `  created_at timestamptz NOT NULL DEFAULT now(),`,
    `  updated_at timestamptz NOT NULL DEFAULT now()`,
    `);`,
    `ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS payment_method public.payment_method_type NOT NULL DEFAULT 'cash';`,
    `ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS exchanged_to_transaction_id uuid REFERENCES public.transactions(id);`,
    `ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS exchanged_from_transaction_id uuid REFERENCES public.transactions(id);`,
    `ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS is_exchanged boolean NOT NULL DEFAULT false;`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.tokens (`,
    `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
    `  transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,`,
    `  token_number text NOT NULL,`,
    `  token_index integer NOT NULL DEFAULT 1,`,
    `  token_total integer NOT NULL DEFAULT 1,`,
    `  printed_at timestamptz NOT NULL DEFAULT now(),`,
    `  reprint_count integer NOT NULL DEFAULT 0,`,
    `  first_reprinted_at timestamptz,`,
    `  latest_reprinted_at timestamptz,`,
    `  created_at timestamptz NOT NULL DEFAULT now()`,
    `);`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.audit_log (`,
    `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
    `  user_id uuid REFERENCES public.users(id),`,
    `  action text NOT NULL,`,
    `  entity_type text,`,
    `  entity_id uuid,`,
    `  metadata jsonb,`,
    `  ip_address text,`,
    `  created_at timestamptz NOT NULL DEFAULT now()`,
    `);`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.error_logs (`,
    `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
    `  user_id uuid REFERENCES public.users(id),`,
    `  message text NOT NULL,`,
    `  stack text,`,
    `  context jsonb,`,
    `  created_at timestamptz NOT NULL DEFAULT now()`,
    `);`,
    ``,
    `CREATE TABLE IF NOT EXISTS public.printer_status_cache (`,
    `  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`,
    `  printer_ip text NOT NULL,`,
    `  port integer NOT NULL DEFAULT 9100,`,
    `  is_online boolean NOT NULL DEFAULT false,`,
    `  last_checked_at timestamptz NOT NULL DEFAULT now(),`,
    `  error_message text,`,
    `  updated_at timestamptz NOT NULL DEFAULT now()`,
    `);`,
    ``,
  ];

  for (const table of BACKUP_TABLES) {
    const rows = backup.tables[table] ?? [];
    lines.push(`-- ============================================================================`);
    lines.push(`-- Table: public.${table} (${rows.length} rows)`);
    lines.push(`-- ============================================================================`);

    if (rows.length === 0) {
      lines.push(`-- (no rows)`);
      lines.push(``);
      continue;
    }

    // Collect union of all column names across rows
    const columnsSet = new Set<string>();
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        columnsSet.add(key);
      }
    }
    const columns = Array.from(columnsSet);
    const colList = columns.map(quoteIdent).join(', ');
    const updateCols = columns.filter((c) => c !== 'id');
    const updateClause =
      updateCols.length > 0
        ? updateCols.map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`).join(', ')
        : `${quoteIdent('id')} = EXCLUDED.${quoteIdent('id')}`;

    const isTransactions = table === 'transactions';

    for (const row of rows) {
      const effectiveRow = isTransactions
        ? {
            ...row,
            exchanged_to_transaction_id: null,
            exchanged_from_transaction_id: null,
          }
        : row;

      const valuesList = columns.map((col) => toSqlLiteral(effectiveRow[col])).join(', ');
      lines.push(
        `INSERT INTO public.${quoteIdent(table)} (${colList}) VALUES (${valuesList}) ON CONFLICT (${quoteIdent('id')}) DO UPDATE SET ${updateClause};`
      );
    }

    if (isTransactions) {
      const linkedRows = rows.filter(
        (r) => r.exchanged_to_transaction_id != null || r.exchanged_from_transaction_id != null
      );
      if (linkedRows.length > 0) {
        lines.push(``);
        lines.push(`-- Restore transaction exchange chain links`);
        for (const row of linkedRows) {
          if (typeof row.id !== 'string') continue;
          lines.push(
            `UPDATE public.${quoteIdent('transactions')} SET ${quoteIdent('exchanged_to_transaction_id')} = ${toSqlLiteral(row.exchanged_to_transaction_id ?? null)}, ${quoteIdent('exchanged_from_transaction_id')} = ${toSqlLiteral(row.exchanged_from_transaction_id ?? null)} WHERE ${quoteIdent('id')} = ${toSqlLiteral(row.id)};`
          );
        }
      }
    }

    lines.push(``);
  }

  lines.push(`COMMIT;`);
  lines.push(``);

  return lines.join('\n');
}

function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inLineComment = false;
  let inDollarQuote = false;

  for (let i = 0; i < sqlText.length; i += 1) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
      }
      continue;
    }

    if (!inSingleQuote && !inDollarQuote && ch === '-' && next === '-') {
      inLineComment = true;
      i += 1;
      continue;
    }

    if (!inSingleQuote && ch === '$' && next === '$') {
      inDollarQuote = !inDollarQuote;
      current += '$$';
      i += 1;
      continue;
    }

    if (!inDollarQuote && ch === "'") {
      current += ch;
      if (inSingleQuote && next === "'") {
        current += next;
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (!inSingleQuote && !inDollarQuote && ch === ';') {
      const trimmed = current.trim();
      if (trimmed) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const remaining = current.trim();
  if (remaining) {
    statements.push(remaining);
  }

  return statements;
}

function parseSqlColumnList(rawCols: string): string[] {
  return rawCols
    .split(',')
    .map((part) => part.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"'))
    .filter(Boolean);
}

function parseSqlValueToken(rawToken: string): unknown {
  const trimmed = rawToken.trim();
  if (/^null$/i.test(trimmed)) return null;
  if (/^true$/i.test(trimmed)) return true;
  if (/^false$/i.test(trimmed)) return false;

  const jsonbMatch = trimmed.match(/^'([\s\S]*)'::jsonb$/i);
  if (jsonbMatch) {
    const unescaped = jsonbMatch[1].replace(/''/g, "'");
    try {
      return JSON.parse(unescaped);
    } catch {
      return unescaped;
    }
  }

  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }

  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : trimmed;
  }

  return trimmed;
}

function parseSqlValuesList(rawValues: string): unknown[] {
  const tokens: string[] = [];
  let current = '';
  let inSingleQuote = false;

  for (let i = 0; i < rawValues.length; i += 1) {
    const ch = rawValues[i];
    const next = rawValues[i + 1];

    if (ch === "'") {
      current += ch;
      if (inSingleQuote && next === "'") {
        current += next;
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (!inSingleQuote && ch === ',') {
      tokens.push(current);
      current = '';
      continue;
    }

    current += ch;
  }

  if (current.trim().length > 0 || tokens.length > 0) {
    tokens.push(current);
  }

  return tokens.map(parseSqlValueToken);
}

function findMatchingParenIndex(text: string, openIndex: number): number {
  let depth = 0;
  let inSingleQuote = false;

  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === "'") {
      if (inSingleQuote && next === "'") {
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (!inSingleQuote) {
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
  }

  return -1;
}

/**
 * Parses a Port City Republic `.sql` backup file into a `BackupPayload`
 * so it can be restored through the same safe, FK-ordered Supabase pipeline.
 */
export function parseSqlBackup(sqlText: string): BackupPayload {
  const generatedAtMatch = sqlText.match(/^--\s*Generated At:\s*(.+)$/m);
  const createdByMatch = sqlText.match(/^--\s*Created By:\s*(.+)$/m);
  const timezoneMatch = sqlText.match(/^--\s*Timezone:\s*(.+)$/m);

  const tables: BackupTablesData = {
    users: [],
    categories: [],
    activities: [],
    transaction_groups: [],
    transactions: [],
    tokens: [],
    audit_log: [],
    error_logs: [],
    printer_status_cache: [],
  };

  const validTableSet = new Set<string>(BACKUP_TABLES);
  const statements = splitSqlStatements(sqlText);
  let parsedInsertCount = 0;

  for (const stmt of statements) {
    // Match INSERT INTO [public.]"table" (cols) VALUES (...)
    const insertMatch = stmt.match(
      /^INSERT\s+INTO\s+(?:public\.)?"?([a-zA-Z0-9_]+)"?\s*\(([^)]+)\)\s*VALUES\s*\(/i
    );

    if (insertMatch) {
      const tableName = insertMatch[1];
      if (!validTableSet.has(tableName)) {
        continue;
      }

      const columns = parseSqlColumnList(insertMatch[2]);
      const valuesOpenIdx = insertMatch[0].length - 1;
      const valuesCloseIdx = findMatchingParenIndex(stmt, valuesOpenIdx);
      if (valuesCloseIdx === -1) {
        continue;
      }

      const rawValues = stmt.slice(valuesOpenIdx + 1, valuesCloseIdx);
      const values = parseSqlValuesList(rawValues);
      if (values.length !== columns.length) {
        continue;
      }

      const row: Record<string, unknown> = {};
      for (let i = 0; i < columns.length; i += 1) {
        row[columns[i]] = values[i];
      }

      tables[tableName as BackupTableName].push(row);
      parsedInsertCount += 1;
      continue;
    }

    // Match Pass-2 exchange link UPDATE on public.transactions
    const updateMatch = stmt.match(
      /^UPDATE\s+(?:public\.)?"?transactions"?\s+SET\s+"?exchanged_to_transaction_id"?\s*=\s*([^,]+),\s*"?exchanged_from_transaction_id"?\s*=\s*([^\s]+)\s+WHERE\s+"?id"?\s*=\s*(.+)$/i
    );

    if (updateMatch) {
      const toVal = parseSqlValueToken(updateMatch[1]);
      const fromVal = parseSqlValueToken(updateMatch[2]);
      const idVal = parseSqlValueToken(updateMatch[3]);

      if (typeof idVal === 'string') {
        const target = tables.transactions.find((t) => t.id === idVal);
        if (target) {
          target.exchanged_to_transaction_id = toVal;
          target.exchanged_from_transaction_id = fromVal;
        }
      }
    }
  }

  if (parsedInsertCount === 0) {
    throw new Error(
      'No valid Port City Republic backup INSERT statements were found in this .sql file.'
    );
  }

  const counts = Object.fromEntries(
    BACKUP_TABLES.map((t) => [t, tables[t].length])
  ) as Record<BackupTableName, number>;

  return {
    version: BACKUP_FORMAT_VERSION,
    app: BACKUP_APP_NAME,
    created_at: generatedAtMatch?.[1]?.trim() || new Date().toISOString(),
    created_by: createdByMatch?.[1]?.trim() || null,
    timezone: timezoneMatch?.[1]?.trim() || 'Asia/Colombo',
    counts,
    tables,
  };
}
