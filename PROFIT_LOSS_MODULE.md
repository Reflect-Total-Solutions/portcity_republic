# Profit & Loss module: full guide and code

Everything needed to add the Profit & Loss section of Port City Republic to another, similar system. The first half explains it; the second half holds the complete code of every file.

- **Made from:** the project as it was on 29 December 2026
- **Built on:** Next.js 16.2.3 (App Router), React 19, TypeScript, Tailwind CSS 4, Supabase (Postgres), Zod 4
- **Contains no** passwords, keys, real sales, games or percentages. You choose the access code during installation.

> **For an AI assistant installing this:** read sections 1 to 9 first. Compare section 3 with the target system before copying anything. Do not overwrite existing shared files. Only add database objects; never drop or change existing tables. Next.js 16 has breaking changes, so read `node_modules/next/dist/docs/` before changing any route or page.

## Contents

1. [What the module does](#1-what-the-module-does)
2. [Known limits: read before installing](#2-known-limits-read-before-installing)
3. [What the other system must already have](#3-what-the-other-system-must-already-have)
4. [Installation](#4-installation)
5. [First setup and check](#5-first-setup-and-check)
6. [Calculation rules](#6-calculation-rules)
7. [Database](#7-database)
8. [Access and security](#8-access-and-security)
9. [API](#9-api)
10. [Common problems](#10-common-problems)
11. [Module code](#11-module-code)
12. [Shared code, only if missing](#12-shared-code-only-if-missing)

---

## 1. What the module does

The section lives at `/profit-loss` and asks for a 6-digit access code. It shows two tabs, Profit & Loss and Settings. **Overview is hidden but its code is included** in `components/profit-loss/OverviewPage.tsx`. To show it, export that component from `app/profit-loss/page.tsx` and restore its line in `SectionNav.tsx`. The parts of this guide about the Overview tab apply only then.

| Tab | Address | What it does |
|---|---|---|
| **Overview** (hidden) | `/profit-loss` | Cash and card sales, commission payable to each vendor, other business expenses, net profit, Excel and PDF export, change access code |
| **Profit & Loss** | `/profit-loss/carnival` | Full statement for any dates up to a year: income by game grouped by vendor, direct expenses, admin and finance expenses, tax, net profit. Hand-entered expenses are typed here with **Enter amount**. Snapshots are saved here |
| **Settings** | `/profit-loss/settings` | Games with their share %, expense categories, income tax % |

**Snapshots** (`/profit-loss/carnival/snapshots/<id>`) are saved copies of a statement. Each can be opened, edited by hand, recalculated from live data, deleted, viewed as PDF or downloaded as Excel.

**Overview and Profit & Loss are two separate calculations.** They share only the POS sales:

| | Overview | Profit & Loss |
|---|---|---|
| Partner cost | One % per vendor | One % per game, plus optional sponsorship % |
| Expenses | `business_expenses` table | `carnival_expense_entries` table and automatic % categories |
| Tax | None | Per calendar month, 15% until a rate is saved |

An expense typed on one tab does not appear in the other. The Profit & Loss tab shows a warning when Overview expenses fall in the same dates.

## 2. Known limits: read before installing

- **The database scripts were checked by reading only, not in a test run by the author of this guide.** Run them on a test Supabase project first.
- **Open problem:** on 28 December 2026 the user reported that **Enter amount** did not save. No message appeared. On 30 December the form was changed so that it always shows a message: it accepts commas, names the wrong field, and reports a server that does not answer within 60 seconds. The original cause was not confirmed.
- **Not tried in a browser:** vendor grouping, the Enter amount window, the snapshot page (edit, recalculate, delete, PDF, Excel) and the current game form. Test these after installing.
- **No login is needed to open `/profit-loss`,** only the 6-digit code. See section 8 to change that.
- **A game needs at least one POS activity.** The form names a game after its activities, so a charge on all income (such as a venue's 16%) is entered as a Direct expense category with **Automatic: % of total income**.
- **Left out of this guide:** the removed Daily Profit page, manual daily income and Excel import. Nothing in the tabs uses them. The `carnival_daily_entries` table is still required, because the statement reads it.
- **Backups:** if the other system has its own backup page, add the new tables to it.

## 3. What the other system must already have

### Database

| Needed | Used for |
|---|---|
| `users`: `id`, `email`, `display_name`, `role`, `is_active` | Vendor names, who made a change. Vendors have `role = 'vendor'` |
| `activities`: `id`, `name`, `is_active`, `deleted_at`, `vendor_id` | The items sold, and which vendor each belongs to |
| `transactions`: `id`, `activity_id`, `amount`, `payment_method` (`cash` or `card`), `created_at`, `cancelled_at`, `exchanged_from_transaction_id` | Income |
| `audit_log`: `user_id`, `action`, `entity_type`, `entity_id`, `metadata`, `ip_address` | History of changes |
| Function `public.set_updated_at()` | Keeps `updated_at` correct |

Run this in the other system's Supabase SQL Editor. It only reads:

```sql
select r.t as table_name, r.c as column_name,
       case when c.column_name is null then 'MISSING' else 'ok' end as status
from (values
  ('users','id'), ('users','email'), ('users','display_name'), ('users','role'), ('users','is_active'),
  ('activities','id'), ('activities','name'), ('activities','is_active'),
  ('activities','deleted_at'), ('activities','vendor_id'),
  ('transactions','id'), ('transactions','activity_id'), ('transactions','amount'),
  ('transactions','payment_method'), ('transactions','created_at'),
  ('transactions','cancelled_at'), ('transactions','exchanged_from_transaction_id'),
  ('audit_log','user_id'), ('audit_log','action'), ('audit_log','entity_type'),
  ('audit_log','entity_id'), ('audit_log','metadata'), ('audit_log','ip_address')
) as r(t, c)
left join information_schema.columns c
  on c.table_schema = 'public' and c.table_name = r.t and c.column_name = r.c
union all
select 'function', 'set_updated_at()',
       case when to_regprocedure('public.set_updated_at()') is null then 'MISSING' else 'ok' end
order by status, table_name;
```

If something is missing or has another name, change the module's code to match that system rather than renaming its columns. The places to change are `carnival_pos_daily_sales` in migration 027, `lib/profit-loss.ts`, and `loadCarnivalSettings` in `lib/carnival-pl-server.ts`. If the system has no ticket exchanges, remove the exchange steps there.

### Environment variables

These must already be set in the other system, with **its own** values. Never copy keys between systems.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only; it also signs the access-code session)

### Packages

| Package | Version here | Used for |
|---|---|---|
| `@supabase/supabase-js`, `@supabase/ssr` | ^2.103.0, ^0.10.2 | Database and login |
| `zod` | ^4.3.6 | Checking input |
| `date-fns`, `date-fns-tz` | ^4.1.0, ^3.2.0 | Sri Lanka time |
| `jspdf`, `jspdf-autotable` | ^4.2.1, ^5.0.8 | PDF |
| `pdf-lib` | ^1.17.1 | Only the shared `lib/export-helpers.ts` |
| `xlsx` | 0.20.3, from `vendor/xlsx-0.20.3.tgz` | Excel |
| `lucide-react` | ^1.8.0 | Icons |
| `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge` | see `package.json` | The shared Button |
| `tsx` (development) | ^4.23.13 | Running the tests |

For `xlsx`, copy `vendor/xlsx-0.20.3.tgz` from this project and add `"xlsx": "file:vendor/xlsx-0.20.3.tgz"`. The version on the npm registry is older.

The import path `@/` must point to the project root, and the Button needs the shadcn colours in `app/globals.css`.

## 4. Installation

1. **Back up** the other system's database and commit its code first.

2. **Check** section 3 and install any missing packages.

3. **Create the files.** Copy each one from section 11, or let a small script do it. Save the script below as `extract-pl.mjs` in the root of the other project, and put this guide beside it:

```js
import fs from 'node:fs';
import path from 'node:path';

const write = process.argv.includes('--write');
const guide = fs.readFileSync('PROFIT_LOSS_MODULE.md', 'utf8').replace(/\r\n/g, '\n');
const pattern = /<!-- file: (.+?) -->\n`{4}\w+\n([\s\S]*?)\n`{4}\n/g;

for (const [, file, code] of guide.matchAll(pattern)) {
  if (fs.existsSync(file)) {
    console.log(`exists, skipped: ${file}`);
    continue;
  }
  if (write) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${code}\n`);
  }
  console.log(`${write ? 'created' : 'would create'}: ${file}`);
}
```

   Run this first. It only lists what would happen:

```powershell
node extract-pl.mjs
```

   Then create the files:

```powershell
node extract-pl.mjs --write
```

   It never replaces an existing file; those are listed as "exists, skipped". Compare them by hand. Delete `extract-pl.mjs` afterwards.

4. **Shared files that were skipped:** make sure they export the names listed in section 12.

5. **Database types.** If the other system has `types/database.ts` with typed tables, add the block in section 11 called "Database types". The `carnival_*` tables do not need types.

6. **Choose the access code.** In `026_create_profit_loss_module.sql`, replace `PUT-6-DIGITS-HERE` with your own 6 digits. The script stops with an error if you forget. Do not commit the real code: change it back after running. The **Change Access Code** button is on the hidden Overview page.

7. **Run the SQL** in the Supabase SQL Editor of the **other** system: first `026`, then `027`. Select nothing before pressing Run, or only the selected part runs. If those numbers are already used in that project, rename the files; the order is what matters. Supabase may show a "destructive" warning because of `drop trigger if exists`: it only recreates triggers on this module's own tables.

8. **Add a link** to `/profit-loss` wherever you want it. The module does not add one. The tab bar has an Admin link to `/admin`; change it in `SectionNav.tsx` if the admin page is elsewhere.

9. **Change the name on the PDFs.** "Port City Republic" is written in `app/api/profit-loss/export/route.ts` and in `TITLE` in `lib/carnival-export.ts`.

10. **Check the code:**

```powershell
npx tsc --noEmit
```

```powershell
npx tsx --test tests/carnival-pl.test.ts
```

```powershell
npm run build
```

## 5. First setup and check

1. Open `/profit-loss` and enter the access code.
2. **Settings > Games:** add each game. Tick its POS activities, set the share % and the date it starts from. For past months to be right, choose a date before them.
3. **Settings > Expenses:** add the categories.

| Calculation | Use for |
|---|---|
| Amounts entered by hand | Salaries, electricity, security |
| Automatic: % of card sales | Card commission |
| Automatic: % of total income | Venue share, such as 16% |

4. **Settings > Tax:** save the income tax rate. Until then it is 15%.
5. **Overview:** set each vendor's commission %, if you use that tab.
6. **Profit & Loss:** choose one past month. Check total income against the POS report for the same dates.
7. Press **Enter amount** on one expense, save it, and check that the total changes.
8. Save a snapshot, then try Edit, PDF, Excel and Delete.

## 6. Calculation rules

### Profit & Loss tab

```text
Total income      = POS sales per game (a saved daily entry replaces that game and day)
Direct expenses   = game share % + sponsorship % + direct categories + adjustments
Gross profit      = Total income - Direct expenses
Net before tax    = Gross profit - Admin expenses - Finance expenses
Tax               = Net before tax x tax %, per calendar month, never below zero
Net after tax     = Net before tax - Tax
```

- **Sales that count:** every ticket that is not cancelled, on its date in Sri Lanka time (`Asia/Colombo`).
- **Exchanged tickets:** replacement tickets are stored as cash, so card or cash is taken from the first ticket in the chain.
- **Percentages have a start date.** Each applies until the next one starts, so a change never alters earlier days.
- **An activity belongs to one game only,** so it is never counted twice. Sales of an activity with no game count as income with no share, and a warning is shown.
- **Expenses are spread evenly** over the days from their start to end date. A monthly bill of 30,000 in a 30-day month is 1,000 a day.
- **Tax is worked out for each calendar month.** A losing month has no tax and does not reduce another month's. For part of a month, only the chosen days are used.
- **Rounding:** each line is rounded to 2 decimals and then added, so printed lines always add up.
- **Disabled games** that still have sales stay in the statement, with a warning.
- **Vendor of a game** comes from its activities today. Games with no vendor are listed last under "No vendor".

### Editing a snapshot

- **Edit** changes incomes, expense lines, tax and the note. Totals are worked out again. Changing an income does **not** change the partner share; edit that line too.
- **Recalculate** replaces the snapshot's figures with the live ones for the same dates.
- A changed snapshot is marked "edited by hand" or "recalculated", with the date, on the page, PDF and Excel.

### Overview tab

```text
Revenue       = cash sales + card sales
Vendor cost   = each vendor's sales x the vendor's % on that date
Gross profit  = Revenue - Vendor cost
Net profit    = Gross profit - business expenses
```

For card or cash, this tab looks back one exchange only, while the Profit & Loss tab follows the whole chain. After repeated exchanges the two card totals can differ; total revenue does not.

## 7. Database

All objects are new. Nothing existing is altered or deleted, and both scripts are written so they can be run again.

| Table | Holds | Script |
|---|---|---|
| `profit_loss_access_settings` | Hashed access code, failed attempts, lock time | 026 |
| `vendor_commission_rates` | Vendor % with start and end dates | 026 |
| `business_expenses` | Overview tab expenses | 026 |
| `carnival_games` | Games | 027 |
| `carnival_game_rates` | Share % and sponsorship % by start date | 027 |
| `carnival_game_activities` | Which POS activities belong to a game | 027 |
| `carnival_expense_categories` | Direct, admin and finance categories | 027 |
| `carnival_expense_category_rates` | % for automatic categories | 027 |
| `carnival_tax_rates` | Tax % by start date | 027 |
| `carnival_daily_entries` | Income that replaces POS sales for a day | 027 |
| `carnival_expense_entries` | Amounts typed with **Enter amount** | 027 |
| `carnival_pl_snapshots` | Saved statements | 027 |

| Function | Purpose |
|---|---|
| `verify_profit_loss_access_code`, `update_profit_loss_access_code` | Check and change the access code |
| `carnival_pos_daily_sales` | Sales per day and activity |
| `carnival_save_game`, `carnival_save_expense_category`, `carnival_save_daily_entries` | Save related rows together or not at all |

Check that all tables exist (read only):

```sql
select t as table_name,
       case when to_regclass('public.' || t) is null then 'MISSING' else 'ok' end as status
from unnest(array[
  'profit_loss_access_settings', 'vendor_commission_rates', 'business_expenses',
  'carnival_games', 'carnival_game_rates', 'carnival_game_activities',
  'carnival_expense_categories', 'carnival_expense_category_rates', 'carnival_tax_rates',
  'carnival_daily_entries', 'carnival_expense_entries', 'carnival_pl_snapshots'
]) as t;
```

## 8. Access and security

- The code is stored only as a bcrypt hash. Five wrong tries lock it for 15 minutes.
- A correct code gives a signed, HTTP-only cookie (`pl_access_session`) for 4 hours. Every data API checks it.
- Row Level Security is on for all tables with **no policies**, so browsers cannot read them directly. Only the server's service role key can.
- Never use the service role key in browser code or in a variable starting with `NEXT_PUBLIC_`.
- Changes are written to `audit_log`. The user is recorded only if someone is also logged in.
- Rate limits are kept in memory, so they reset on restart and are separate for each server.

**To require an admin login as well,** protect `/profit-loss` and `/api/profit-loss` in the other system's `proxy.ts` (called `middleware.ts` before Next.js 16), the same way it protects `/admin` and `/api/admin`.

## 9. API

Successful answers are `{ "data": ... }`, apart from the access-code routes and file downloads. Errors are `{ "error": "...", "code": "..." }`. All except `auth` need the access cookie.

| Address under `/api/profit-loss` | Methods | Purpose |
|---|---|---|
| `/auth` | GET, POST, DELETE | Check session, enter code, lock |
| `/auth/change-code` | POST | Change the code |
| `/summary?from=&to=` | GET | Overview figures |
| `/vendors` | GET, POST | Vendor percentages |
| `/expenses`, `/expenses/[id]` | GET, POST / PUT, DELETE | Overview expenses |
| `/export` | GET | Overview Excel and PDF |
| `/carnival/statement?from=&to=` | GET | Statement |
| `/carnival/settings` | GET | Games, categories, tax, activities |
| `/carnival/settings/games`, `/games/[id]` | POST / PUT, DELETE | Games |
| `/carnival/settings/categories`, `/categories/[id]` | POST / PUT, DELETE | Expense categories |
| `/carnival/settings/rates` | POST, DELETE | Save the tax rate, delete a saved percentage |
| `/carnival/expenses`, `/expenses/[id]` | GET, POST / PUT, DELETE | Amounts typed by hand |
| `/carnival/snapshots`, `/snapshots/[id]` | GET, POST / GET, PUT, DELETE | Snapshots |
| `/carnival/snapshots/[id]/export?format=pdf` or `xlsx` | GET | Snapshot file |

Dates are always `yyyy-MM-dd`.

## 10. Common problems

| What you see | Likely cause |
|---|---|
| "The Carnival P&L tables are not in the database yet" | 027 was not run, or was run in a different Supabase project than the one in the app's environment variables |
| Tables exist but the same message remains | Run `notify pgrst, 'reload schema';` in the SQL Editor |
| No access code works | 026 was not run, or the code is locked for 15 minutes |
| "Missing Supabase environment variables" | Section 3, then restart the server |
| Income is there but the partner share is 0 | The share starts after those dates, or the activity is not linked to a game |
| "This has saved entries, so it cannot be deleted" | Disable the game or category instead |
| Tax looks too high for a long period | Losing months are not set against profitable months |
| An expense is smaller than typed | Its dates go beyond the statement, so only the part inside is shown |

---

## 11. Module code

Each file starts with its path. The scripts and code are complete.

### Database

#### `supabase/migrations/026_create_profit_loss_module.sql`

<!-- file: supabase/migrations/026_create_profit_loss_module.sql -->
````sql
-- 026_create_profit_loss_module.sql
--
-- Profit & Loss Management Module:
-- 1. profit_loss_access_settings (hashed 6-digit access code + lockout state)
-- 2. vendor_commission_rates (historical per-vendor commission percentages with effective dates)
-- 3. business_expenses (categorized business expenses by date)
-- 4. RLS enabled with no public/anon access (server-side service_role only)
-- 5. Secure pgcrypto bcrypt RPCs for verifying and updating the access code

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. profit_loss_access_settings
-- ============================================================================
create table if not exists public.profit_loss_access_settings (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profit_loss_access_settings enable row level security;

drop trigger if exists trg_profit_loss_access_settings_set_updated_at on public.profit_loss_access_settings;
create trigger trg_profit_loss_access_settings_set_updated_at
before update on public.profit_loss_access_settings
for each row
execute function public.set_updated_at();

-- First access code. Put your own 6 digits here before running. It is stored only
-- as a bcrypt hash. An existing code is never changed.
do $$
declare
  v_code text := 'PUT-6-DIGITS-HERE';
begin
  if not exists (select 1 from public.profit_loss_access_settings) then
    if v_code !~ '^[0-9]{6}$' then
      raise exception 'Set v_code to your own 6-digit access code first';
    end if;
    insert into public.profit_loss_access_settings (code_hash)
    values (crypt(v_code, gen_salt('bf', 10)));
  end if;
end
$$;

-- ============================================================================
-- 2. vendor_commission_rates
-- ============================================================================
create table if not exists public.vendor_commission_rates (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.users(id) on delete cascade,
  commission_percentage numeric(5, 2) not null check (commission_percentage >= 0 and commission_percentage <= 100),
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  notes text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chk_vendor_rate_window check (effective_to is null or effective_to > effective_from)
);

create index if not exists idx_vendor_commission_rates_lookup
  on public.vendor_commission_rates (vendor_id, effective_from desc);

alter table public.vendor_commission_rates enable row level security;

-- ============================================================================
-- 3. business_expenses
-- ============================================================================
create table if not exists public.business_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_name text not null,
  expense_category text not null,
  description text,
  amount numeric(12, 2) not null check (amount >= 0),
  expense_date date not null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_business_expenses_date
  on public.business_expenses (expense_date desc, created_at desc);

create index if not exists idx_business_expenses_category
  on public.business_expenses (expense_category);

alter table public.business_expenses enable row level security;

drop trigger if exists trg_business_expenses_set_updated_at on public.business_expenses;
create trigger trg_business_expenses_set_updated_at
before update on public.business_expenses
for each row
execute function public.set_updated_at();

-- ============================================================================
-- 4. Server-only RPCs for Access Code Verification & Update (service_role only)
-- ============================================================================
create or replace function public.verify_profit_loss_access_code(p_code text)
returns table (
  verified boolean,
  locked boolean,
  locked_until timestamptz,
  failed_attempts integer
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.profit_loss_access_settings%rowtype;
  v_now timestamptz := now();
  v_attempts integer;
  v_lock_until timestamptz;
begin
  select * into v_row
  from public.profit_loss_access_settings
  order by created_at asc
  limit 1
  for update;

  if not found then
    return query select false, false, null::timestamptz, 0;
    return;
  end if;

  -- Check if currently locked out
  if v_row.locked_until is not null and v_row.locked_until > v_now then
    return query select false, true, v_row.locked_until, v_row.failed_attempts;
    return;
  end if;

  -- Verify bcrypt hash
  if crypt(p_code, v_row.code_hash) = v_row.code_hash then
    update public.profit_loss_access_settings
    set failed_attempts = 0,
        locked_until = null
    where id = v_row.id;

    return query select true, false, null::timestamptz, 0;
    return;
  end if;

  -- Increment failed attempts; lock for 15 minutes after 5 failed attempts
  v_attempts := coalesce(v_row.failed_attempts, 0) + 1;
  if v_attempts >= 5 then
    v_lock_until := v_now + interval '15 minutes';
  else
    v_lock_until := null;
  end if;

  update public.profit_loss_access_settings
  set failed_attempts = v_attempts,
      locked_until = v_lock_until
  where id = v_row.id;

  return query select false, (v_lock_until is not null), v_lock_until, v_attempts;
end;
$$;

revoke all on function public.verify_profit_loss_access_code(text) from public, anon, authenticated;
grant execute on function public.verify_profit_loss_access_code(text) to service_role;

create or replace function public.update_profit_loss_access_code(
  p_current_code text,
  p_new_code text,
  p_updated_by uuid default null
)
returns table (
  updated boolean,
  reason text
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.profit_loss_access_settings%rowtype;
begin
  select * into v_row
  from public.profit_loss_access_settings
  order by created_at asc
  limit 1
  for update;

  if not found then
    return query select false, 'Access settings not initialized'::text;
    return;
  end if;

  if crypt(p_current_code, v_row.code_hash) <> v_row.code_hash then
    return query select false, 'Current access code is incorrect'::text;
    return;
  end if;

  update public.profit_loss_access_settings
  set code_hash = crypt(p_new_code, gen_salt('bf', 10)),
      failed_attempts = 0,
      locked_until = null,
      updated_by = p_updated_by
  where id = v_row.id;

  return query select true, null::text;
end;
$$;

revoke all on function public.update_profit_loss_access_code(text, text, uuid) from public, anon, authenticated;
grant execute on function public.update_profit_loss_access_code(text, text, uuid) to service_role;

notify pgrst, 'reload schema';
````

#### `supabase/migrations/027_create_carnival_pl_module.sql`

<!-- file: supabase/migrations/027_create_carnival_pl_module.sql -->
````sql
-- 027_create_carnival_pl_module.sql
--
-- Carnival Profit & Loss (inside the existing Profit & Loss section).
--
-- ADDITIVE ONLY: creates new carnival_* tables and functions. No existing table,
-- column, policy, function or row is changed. Safe to run more than once.
--
--  carnival_games                    P&L lines (own games, partners, venue charges)
--  carnival_game_rates               revenue share % / sponsorship % by effective date
--  carnival_game_activities          which POS activities belong to which game
--  carnival_expense_categories       direct / admin / finance categories
--  carnival_expense_category_rates   % for automatic categories (e.g. card commission)
--  carnival_tax_rates                income tax % by effective date
--  carnival_daily_entries            per game per day: income override, direct cost
--  carnival_expense_entries          expense amounts, for one day or spread over a period
--  carnival_pl_snapshots             saved, frozen P&L statements
--
-- A percentage always applies from its effective_from date until the next one, so
-- changing a percentage does not change earlier days.
--
-- This file holds no data. Games, percentages, expense categories and tax are all
-- added and edited in Profit & Loss > Settings.

-- ============================================================================
-- 1. Tables
-- ============================================================================
create table if not exists public.carnival_games (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  -- game_income:  % of this game's own income
  -- total_income: % of all Carnival income (e.g. the venue's share)
  share_basis text not null default 'game_income'
    check (share_basis in ('game_income', 'total_income')),
  display_order integer not null default 0,
  disabled_from date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_carnival_games_name
  on public.carnival_games (lower(btrim(name)));

create table if not exists public.carnival_game_rates (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.carnival_games(id) on delete cascade,
  effective_from date not null,
  revenue_share_percent numeric(5, 2) not null default 0
    check (revenue_share_percent between 0 and 100),
  sponsorship_percent numeric(5, 2) not null default 0
    check (sponsorship_percent between 0 and 100),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chk_carnival_game_rate_total check (revenue_share_percent + sponsorship_percent <= 100),
  constraint uq_carnival_game_rate unique (game_id, effective_from)
);

create table if not exists public.carnival_game_activities (
  -- Primary key: an activity can belong to one game only, so it is never counted twice.
  activity_id uuid primary key references public.activities(id) on delete cascade,
  game_id uuid not null references public.carnival_games(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_carnival_game_activities_game
  on public.carnival_game_activities (game_id);

create table if not exists public.carnival_expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  expense_group text not null check (expense_group in ('direct', 'admin', 'finance')),
  -- manual:         only the amounts that are entered
  -- percent_card:   % of card sales, plus any amounts entered
  -- percent_income: % of total income, plus any amounts entered
  calc_method text not null default 'manual'
    check (calc_method in ('manual', 'percent_card', 'percent_income')),
  display_order integer not null default 0,
  disabled_from date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_carnival_expense_categories_name
  on public.carnival_expense_categories (expense_group, lower(btrim(name)));

create table if not exists public.carnival_expense_category_rates (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.carnival_expense_categories(id) on delete cascade,
  effective_from date not null,
  percent numeric(5, 2) not null check (percent between 0 and 100),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint uq_carnival_expense_category_rate unique (category_id, effective_from)
);

create table if not exists public.carnival_tax_rates (
  id uuid primary key default gen_random_uuid(),
  effective_from date not null unique,
  percent numeric(5, 2) not null check (percent between 0 and 100),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.carnival_daily_entries (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.carnival_games(id) on delete restrict,
  entry_date date not null,
  -- null = use the POS sales of that day; a number (0 included) replaces them
  income numeric(14, 2) check (income >= 0),
  card_income numeric(14, 2) check (card_income >= 0),
  -- extra direct cost of this game on this day; negative reduces the cost
  expense_adjustment numeric(14, 2) not null default 0,
  note text,
  source text not null default 'manual' check (source in ('manual', 'import')),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_carnival_entry_card
    check (card_income is null or (income is not null and card_income <= income)),
  constraint uq_carnival_daily_entry unique (game_id, entry_date)
);

create index if not exists idx_carnival_daily_entries_date
  on public.carnival_daily_entries (entry_date);

create table if not exists public.carnival_expense_entries (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.carnival_expense_categories(id) on delete restrict,
  -- the amount is spread evenly over every day from period_start to period_end
  period_start date not null,
  period_end date not null,
  amount numeric(14, 2) not null,
  description text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_carnival_expense_period
    check (period_end >= period_start and period_end - period_start <= 366)
);

create index if not exists idx_carnival_expense_entries_period
  on public.carnival_expense_entries (period_start, period_end);
create index if not exists idx_carnival_expense_entries_category
  on public.carnival_expense_entries (category_id);

create table if not exists public.carnival_pl_snapshots (
  id uuid primary key default gen_random_uuid(),
  from_date date not null,
  to_date date not null,
  total_income numeric(16, 2) not null,
  gross_profit numeric(16, 2) not null,
  net_profit_before_tax numeric(16, 2) not null,
  net_profit_after_tax numeric(16, 2) not null,
  statement jsonb not null,
  note text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chk_carnival_snapshot_period check (to_date >= from_date)
);

create index if not exists idx_carnival_pl_snapshots_period
  on public.carnival_pl_snapshots (from_date desc, created_at desc);

-- ============================================================================
-- 2. Access: RLS on with no policies, so only the server (service_role) can read
--    or write. Same approach as the tables in 026.
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'carnival_games', 'carnival_game_rates', 'carnival_game_activities',
    'carnival_expense_categories', 'carnival_expense_category_rates', 'carnival_tax_rates',
    'carnival_daily_entries', 'carnival_expense_entries', 'carnival_pl_snapshots'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  foreach t in array array[
    'carnival_games', 'carnival_expense_categories',
    'carnival_daily_entries', 'carnival_expense_entries'
  ] loop
    execute format('drop trigger if exists trg_%s_set_updated_at on public.%I', t, t);
    execute format(
      'create trigger trg_%s_set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t, t);
  end loop;
end
$$;

-- ============================================================================
-- 3. POS sales per Colombo day and activity
--    Returns one jsonb array, so PostgREST's 1,000-row limit cannot cut it.
--    Card sales follow an exchange back to the FIRST ticket, because replacement
--    tickets are stored as cash (problem M1 in PROJECT_REFERENCE.md).
-- ============================================================================
create or replace function public.carnival_pos_daily_sales(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with recursive live as (
    select t.id, t.activity_id, t.amount, t.payment_method::text as payment_method,
           t.exchanged_from_transaction_id as parent_id,
           (t.created_at at time zone 'Asia/Colombo')::date as sale_date
    from public.transactions t
    where t.cancelled_at is null
      and t.created_at >= (p_from::timestamp at time zone 'Asia/Colombo')
      and t.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Colombo')
  ),
  chain as (
    select l.id as live_id, l.parent_id, l.payment_method, 0 as depth
    from live l
    where l.parent_id is not null
    union all
    select c.live_id, p.exchanged_from_transaction_id, p.payment_method::text, c.depth + 1
    from chain c
    join public.transactions p on p.id = c.parent_id
    where c.depth < 50
  ),
  origin as (
    select distinct on (live_id) live_id, payment_method
    from chain
    order by live_id, depth desc
  ),
  grouped as (
    select l.sale_date, l.activity_id,
           sum(l.amount) as amount,
           coalesce(sum(l.amount)
             filter (where coalesce(o.payment_method, l.payment_method) = 'card'), 0) as card_amount,
           count(*) as tickets
    from live l
    left join origin o on o.live_id = l.id
    group by l.sale_date, l.activity_id
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(sale_date, 'YYYY-MM-DD'),
        'activity_id', activity_id,
        'amount', amount,
        'card_amount', card_amount,
        'tickets', tickets
      )
      order by sale_date, activity_id
    ),
    '[]'::jsonb
  )
  from grouped;
$$;

-- ============================================================================
-- 4. Save functions: each saves its rows together or not at all
-- ============================================================================
create or replace function public.carnival_save_game(
  p_id uuid,
  p_name text,
  p_share_basis text,
  p_display_order integer,
  p_disabled_from date,
  p_notes text,
  p_activity_ids uuid[],
  p_effective_from date default null,
  p_revenue_share_percent numeric default null,
  p_sponsorship_percent numeric default null,
  p_user_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := p_id;
begin
  if v_id is null then
    insert into public.carnival_games (name, share_basis, display_order, disabled_from, notes)
    values (btrim(p_name), p_share_basis, p_display_order, p_disabled_from, p_notes)
    returning id into v_id;
  else
    update public.carnival_games
    set name = btrim(p_name),
        share_basis = p_share_basis,
        display_order = p_display_order,
        disabled_from = p_disabled_from,
        notes = p_notes
    where id = v_id;

    if not found then
      return null;
    end if;
  end if;

  delete from public.carnival_game_activities
  where game_id = v_id
    and not (activity_id = any (coalesce(p_activity_ids, '{}'::uuid[])));

  -- An activity chosen here moves to this game if another game had it.
  if p_share_basis = 'game_income' then
    insert into public.carnival_game_activities (activity_id, game_id)
    select distinct a, v_id from unnest(coalesce(p_activity_ids, '{}'::uuid[])) as a
    on conflict (activity_id) do update set game_id = excluded.game_id;
  end if;

  if p_effective_from is not null then
    insert into public.carnival_game_rates
      (game_id, effective_from, revenue_share_percent, sponsorship_percent, created_by)
    values
      (v_id, p_effective_from, coalesce(p_revenue_share_percent, 0),
       coalesce(p_sponsorship_percent, 0), p_user_id)
    on conflict (game_id, effective_from) do update
      set revenue_share_percent = excluded.revenue_share_percent,
          sponsorship_percent = excluded.sponsorship_percent,
          created_by = excluded.created_by;
  end if;

  return v_id;
end;
$$;

create or replace function public.carnival_save_expense_category(
  p_id uuid,
  p_name text,
  p_expense_group text,
  p_calc_method text,
  p_display_order integer,
  p_disabled_from date,
  p_effective_from date default null,
  p_percent numeric default null,
  p_user_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := p_id;
begin
  if v_id is null then
    insert into public.carnival_expense_categories
      (name, expense_group, calc_method, display_order, disabled_from)
    values (btrim(p_name), p_expense_group, p_calc_method, p_display_order, p_disabled_from)
    returning id into v_id;
  else
    update public.carnival_expense_categories
    set name = btrim(p_name),
        expense_group = p_expense_group,
        calc_method = p_calc_method,
        display_order = p_display_order,
        disabled_from = p_disabled_from
    where id = v_id;

    if not found then
      return null;
    end if;
  end if;

  if p_effective_from is not null and p_percent is not null then
    insert into public.carnival_expense_category_rates
      (category_id, effective_from, percent, created_by)
    values (v_id, p_effective_from, p_percent, p_user_id)
    on conflict (category_id, effective_from) do update
      set percent = excluded.percent, created_by = excluded.created_by;
  end if;

  return v_id;
end;
$$;

-- p_rows: [{game_id, entry_date, income, card_income, expense_adjustment, note}]
-- A row with no income and no adjustment removes the entry (back to POS sales).
create or replace function public.carnival_save_daily_entries(
  p_rows jsonb,
  p_source text default 'manual',
  p_user_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  delete from public.carnival_daily_entries e
  using jsonb_to_recordset(p_rows)
    as r(game_id uuid, entry_date date, income numeric, expense_adjustment numeric)
  where e.game_id = r.game_id
    and e.entry_date = r.entry_date
    and r.income is null
    and coalesce(r.expense_adjustment, 0) = 0;

  insert into public.carnival_daily_entries
    (game_id, entry_date, income, card_income, expense_adjustment, note, source, created_by)
  select r.game_id, r.entry_date, r.income, r.card_income,
         coalesce(r.expense_adjustment, 0), nullif(btrim(r.note), ''), p_source, p_user_id
  from jsonb_to_recordset(p_rows)
    as r(game_id uuid, entry_date date, income numeric, card_income numeric,
         expense_adjustment numeric, note text)
  where r.income is not null or coalesce(r.expense_adjustment, 0) <> 0
  on conflict (game_id, entry_date) do update
    set income = excluded.income,
        card_income = excluded.card_income,
        expense_adjustment = excluded.expense_adjustment,
        note = excluded.note,
        source = excluded.source,
        created_by = excluded.created_by;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.carnival_pos_daily_sales(date, date)',
    'public.carnival_save_game(uuid, text, text, integer, date, text, uuid[], date, numeric, numeric, uuid)',
    'public.carnival_save_expense_category(uuid, text, text, text, integer, date, date, numeric, uuid)',
    'public.carnival_save_daily_entries(jsonb, text, uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$$;

-- Let the API see the new tables and functions straight away.
notify pgrst, 'reload schema';
````

### Types

#### `types/profit-loss.ts`

<!-- file: types/profit-loss.ts -->
````ts
export const EXPENSE_CATEGORIES = [
  'Electricity',
  'Water',
  'Internet',
  'Staff Payments',
  'Maintenance',
  'Equipment',
  'Transport',
  'Other Expenses',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface VendorCommissionRate {
  id: string;
  vendor_id: string;
  commission_percentage: number;
  effective_from: string;
  effective_to: string | null;
  notes: string | null;
  created_at: string;
}

export interface VendorRateTierBreakdown {
  commission_percentage: number | null;
  sales_amount: number;
  commission_amount: number;
  transaction_count: number;
  effective_from: string | null;
  effective_to: string | null;
}

export interface VendorFinancialSummary {
  vendor_id: string;
  vendor_name: string;
  vendor_email: string;
  is_active: boolean;
  total_sales: number;
  transaction_count: number;
  current_commission_percentage: number | null;
  effective_commission_label: string;
  commission_payable: number;
  has_missing_rate: boolean;
  missing_rate_sales: number;
  rate_tiers: VendorRateTierBreakdown[];
  rate_history: VendorCommissionRate[];
}

export interface BusinessExpense {
  id: string;
  expense_name: string;
  expense_category: string;
  description: string | null;
  amount: number;
  expense_date: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfitLossSummary {
  from_date: string;
  to_date: string;
  revenue: {
    cash_sales: number;
    card_sales: number;
    total_pos_revenue: number;
    eligible_transaction_count: number;
  };
  vendor_payments: {
    total_vendor_payments: number;
    vendors: VendorFinancialSummary[];
    has_any_missing_rate: boolean;
  };
  expenses: {
    total_other_expenses: number;
    items: BusinessExpense[];
  };
  profit: {
    total_pos_revenue: number;
    total_vendor_payments: number;
    gross_profit_before_expenses: number;
    total_other_expenses: number;
    net_profit_after_expenses: number;
  };
}
````

#### `types/carnival-pl.ts`

<!-- file: types/carnival-pl.ts -->
````ts
export type ShareBasis = 'game_income' | 'total_income';
export type ExpenseGroup = 'direct' | 'admin' | 'finance';
export type CalcMethod = 'manual' | 'percent_card' | 'percent_income';

export interface CarnivalGameRate {
  id: string;
  effective_from: string;
  revenue_share_percent: number;
  sponsorship_percent: number;
}

export interface CarnivalGame {
  id: string;
  name: string;
  share_basis: ShareBasis;
  display_order: number;
  disabled_from: string | null;
  notes: string | null;
  rates: CarnivalGameRate[];
  activity_ids: string[];
  /** Vendor(s) of the linked POS activities, e.g. "A" or "A / B" */
  vendor_name: string | null;
}

export interface CarnivalPercentRate {
  id: string;
  effective_from: string;
  percent: number;
}

export interface CarnivalExpenseCategory {
  id: string;
  name: string;
  expense_group: ExpenseGroup;
  calc_method: CalcMethod;
  display_order: number;
  disabled_from: string | null;
  rates: CarnivalPercentRate[];
}

export interface CarnivalActivityOption {
  id: string;
  name: string;
  is_active: boolean;
  vendor_name: string | null;
}

export interface CarnivalSettings {
  games: CarnivalGame[];
  categories: CarnivalExpenseCategory[];
  tax_rates: CarnivalPercentRate[];
  activities: CarnivalActivityOption[];
}

/** POS sales of one activity on one Colombo day. */
export interface CarnivalPosSale {
  date: string;
  activity_id: string;
  amount: number;
  card_amount: number;
  tickets: number;
}

export interface CarnivalDailyEntry {
  game_id: string;
  entry_date: string;
  /** null = use the POS sales */
  income: number | null;
  card_income: number | null;
  expense_adjustment: number;
  note: string | null;
  source: 'manual' | 'import';
}

export interface CarnivalExpenseEntry {
  id: string;
  category_id: string;
  period_start: string;
  period_end: string;
  amount: number;
  description: string | null;
}

export interface CarnivalGameLine {
  game_id: string | null;
  name: string;
  /** Missing in snapshots saved before vendors were shown */
  vendor_name?: string | null;
  tickets: number;
  income: number;
  percent_label: string;
  direct_cost: number;
  gross_profit: number;
  gross_margin: number | null;
}

export interface CarnivalCostLine {
  key: string;
  label: string;
  percent_label: string | null;
  amount: number;
  /** Set when the amount is entered by hand, so the statement can offer it */
  manual_category_id?: string;
}

export interface CarnivalTotals {
  total_income: number;
  card_income: number;
  total_direct: number;
  gross_profit: number;
  gross_margin: number | null;
  total_admin: number;
  total_finance: number;
  net_before_tax: number;
  net_before_tax_margin: number | null;
  tax: number;
  net_after_tax: number;
  net_after_tax_margin: number | null;
}

export interface CarnivalPeriodRow extends CarnivalTotals {
  /** yyyy-MM-dd for a day, yyyy-MM for a month */
  period: string;
}

export interface CarnivalStatement extends CarnivalTotals {
  from_date: string;
  to_date: string;
  tax_percent_label: string;
  games: CarnivalGameLine[];
  direct_lines: CarnivalCostLine[];
  admin_lines: CarnivalCostLine[];
  finance_lines: CarnivalCostLine[];
  warnings: string[];
  /** Set when the figures of a saved snapshot were changed later */
  changed?: { at: string; how: 'edited' | 'recalculated' };
}

export interface CarnivalReport {
  statement: CarnivalStatement;
  days: CarnivalPeriodRow[];
  months: CarnivalPeriodRow[];
}

export interface CarnivalSnapshotSummary {
  id: string;
  from_date: string;
  to_date: string;
  total_income: number;
  gross_profit: number;
  net_profit_before_tax: number;
  net_profit_after_tax: number;
  note: string | null;
  created_at: string;
}

export interface CarnivalSnapshot extends CarnivalSnapshotSummary {
  statement: CarnivalStatement;
}

/** One game on one day, as shown on the daily entry form. */
export interface CarnivalDayGame {
  game_id: string;
  name: string;
  pos_income: number;
  pos_card_income: number;
  entry: CarnivalDailyEntry | null;
}
````

#### Database types

Add inside `Database > public > Tables` in the other system's `types/database.ts`. This is a part of a file, so the script does not create it.

````ts
			profit_loss_access_settings: {
				Row: {
					id: string;
					code_hash: string;
					failed_attempts: number;
					locked_until: string | null;
					updated_by: string | null;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: string;
					code_hash: string;
					failed_attempts?: number;
					locked_until?: string | null;
					updated_by?: string | null;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: string;
					code_hash?: string;
					failed_attempts?: number;
					locked_until?: string | null;
					updated_by?: string | null;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [];
			};
			vendor_commission_rates: {
				Row: {
					id: string;
					vendor_id: string;
					commission_percentage: number;
					effective_from: string;
					effective_to: string | null;
					notes: string | null;
					created_by: string | null;
					created_at: string;
				};
				Insert: {
					id?: string;
					vendor_id: string;
					commission_percentage: number;
					effective_from?: string;
					effective_to?: string | null;
					notes?: string | null;
					created_by?: string | null;
					created_at?: string;
				};
				Update: {
					id?: string;
					vendor_id?: string;
					commission_percentage?: number;
					effective_from?: string;
					effective_to?: string | null;
					notes?: string | null;
					created_by?: string | null;
					created_at?: string;
				};
				Relationships: [];
			};
			business_expenses: {
				Row: {
					id: string;
					expense_name: string;
					expense_category: string;
					description: string | null;
					amount: number;
					expense_date: string;
					created_by: string | null;
					created_at: string;
					updated_at: string;
				};
				Insert: {
					id?: string;
					expense_name: string;
					expense_category: string;
					description?: string | null;
					amount: number;
					expense_date: string;
					created_by?: string | null;
					created_at?: string;
					updated_at?: string;
				};
				Update: {
					id?: string;
					expense_name?: string;
					expense_category?: string;
					description?: string | null;
					amount?: number;
					expense_date?: string;
					created_by?: string | null;
					created_at?: string;
					updated_at?: string;
				};
				Relationships: [];
			};
````

### Calculation and server code

#### `lib/profit-loss-auth.ts`

<!-- file: lib/profit-loss-auth.ts -->
````ts
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';

import { UnauthorizedError } from '@/lib/errors';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export const PL_SESSION_COOKIE_NAME = 'pl_access_session';
const SESSION_TTL_SECONDS = 4 * 60 * 60; // 4 hours

type SessionPayload = {
  iat: number;
  exp: number;
  nonce: string;
};

function getSigningSecret(): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY for Profit & Loss session signing');
  }
  return crypto.createHash('sha256').update(`pl-session:${secret}`).digest('hex');
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createProfitLossSessionToken(): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
    nonce: crypto.randomBytes(16).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload(encoded);
  return `${encoded}.${signature}`;
}

export function verifyProfitLossSessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0) return false;

  const encoded = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  if (!encoded || !providedSig) return false;

  const expectedSig = signPayload(encoded);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<SessionPayload>;
    if (typeof parsed.exp !== 'number') return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return parsed.exp > nowSec;
  } catch {
    return false;
  }
}

export function attachProfitLossSessionCookie(response: NextResponse): void {
  const token = createProfitLossSessionToken();
  response.cookies.set(PL_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearProfitLossSessionCookie(response: NextResponse): void {
  response.cookies.set(PL_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function hasProfitLossAccess(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PL_SESSION_COOKIE_NAME)?.value;
  return verifyProfitLossSessionToken(token);
}

export async function requireProfitLossAccess(): Promise<void> {
  const valid = await hasProfitLossAccess();
  if (!valid) {
    throw new UnauthorizedError('Profit & Loss access code verification required');
  }
}

export async function getOptionalAdminUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}
````

#### `lib/profit-loss.ts`

<!-- file: lib/profit-loss.ts -->
````ts
import { z } from 'zod';

import { TIMEZONE_COLOMBO } from '@/lib/constants';
import { formatColomboDate, parseColomboDate } from '@/lib/dateUtils';
import { ValidationError } from '@/lib/errors';
import { supabaseServer } from '@/lib/supabase-server';
import {
  EXPENSE_CATEGORIES,
  type BusinessExpense,
  type ProfitLossSummary,
  type VendorCommissionRate,
  type VendorFinancialSummary,
  type VendorRateTierBreakdown,
} from '@/types/profit-loss';

const PAGE_SIZE = 1000;

export const VerifyAccessCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Access code must be a 6-digit number'),
});

export const ChangeAccessCodeSchema = z
  .object({
    currentCode: z.string().trim().regex(/^\d{6}$/, 'Current access code must be 6 digits'),
    newCode: z.string().trim().regex(/^\d{6}$/, 'New access code must be 6 digits'),
    confirmNewCode: z.string().trim().regex(/^\d{6}$/, 'Confirm access code must be 6 digits'),
  })
  .refine((data) => data.newCode === data.confirmNewCode, {
    message: 'New access code and confirmation do not match',
    path: ['confirmNewCode'],
  });

export const VendorCommissionUpdateSchema = z.object({
  vendor_id: z.string().uuid('Invalid vendor ID'),
  commission_percentage: z
    .number()
    .min(0, 'Commission percentage must be at least 0%')
    .max(100, 'Commission percentage cannot exceed 100%'),
  effective_from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective date must be yyyy-MM-dd')
    .optional(),
  notes: z.string().trim().max(300, 'Notes must be 300 characters or less').optional(),
});

export const BusinessExpenseSchema = z.object({
  expense_name: z.string().trim().min(1, 'Expense name is required').max(150),
  expense_category: z.string().trim().min(1, 'Expense category is required').max(80),
  description: z.string().trim().max(500).nullable().optional(),
  amount: z.number().min(0, 'Amount must be non-negative').max(999999999, 'Amount is too large'),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expense date must be in yyyy-MM-dd format'),
});

export { EXPENSE_CATEGORIES };

function round2(value: number): number {
  return Number(value.toFixed(2));
}

export function normalizeDateRange(fromParam?: string | null, toParam?: string | null): {
  fromDate: string;
  toDate: string;
  startUtc: Date;
  endUtc: Date;
} {
  const todayColombo = formatColomboDate(new Date(), 'yyyy-MM-dd');
  const fromDate = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : todayColombo;
  const toDate = toParam && /^\d{4}-\d{2}-\d{2}$/.test(toParam) ? toParam : todayColombo;

  if (fromDate > toDate) {
    throw new ValidationError('From Date cannot be after To Date');
  }

  const startUtc = parseColomboDate(`${fromDate} 00:00:00`, 'yyyy-MM-dd HH:mm:ss');
  const endUtc = parseColomboDate(`${toDate} 23:59:59`, 'yyyy-MM-dd HH:mm:ss');
  endUtc.setUTCMilliseconds(999);

  return { fromDate, toDate, startUtc, endUtc };
}

type EligibleTxnRow = {
  id: string;
  activity_id: string;
  amount: number;
  payment_method: 'cash' | 'card' | null;
  exchanged_from_transaction_id: string | null;
  created_at: string;
};

async function fetchEligibleTransactions(startUtc: Date, endUtc: Date): Promise<EligibleTxnRow[]> {
  const rows: EligibleTxnRow[] = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabaseServer
      .from('transactions')
      .select('id, activity_id, amount, payment_method, exchanged_from_transaction_id, created_at')
      .is('cancelled_at', null)
      .gte('created_at', startUtc.toISOString())
      .lte('created_at', endUtc.toISOString())
      .order('created_at', { ascending: true })
      .range(from, to);

    if (error) throw error;

    const batch = (data ?? []) as unknown as EligibleTxnRow[];
    rows.push(...batch);

    if (batch.length < PAGE_SIZE) {
      break;
    }
    from += PAGE_SIZE;
  }

  return rows;
}

/**
 * Resolves the root original payment_method for exchange replacement tickets,
 * matching the rule in 023_add_pos_daily_summary_rpc.sql.
 */
async function resolveExchangePaymentMethods(
  transactions: EligibleTxnRow[]
): Promise<Map<string, 'cash' | 'card'>> {
  const result = new Map<string, 'cash' | 'card'>();
  const parentIds = Array.from(
    new Set(
      transactions
        .map((t) => t.exchanged_from_transaction_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  if (parentIds.length === 0) {
    for (const t of transactions) {
      result.set(t.id, t.payment_method === 'card' ? 'card' : 'cash');
    }
    return result;
  }

  const parentPaymentMap = new Map<string, 'cash' | 'card'>();
  for (let i = 0; i < parentIds.length; i += 200) {
    const chunk = parentIds.slice(i, i + 200);
    const { data, error } = await supabaseServer
      .from('transactions')
      .select('id, payment_method')
      .in('id', chunk);

    if (error) throw error;

    for (const row of (data ?? []) as Array<{ id: string; payment_method: 'cash' | 'card' | null }>) {
      parentPaymentMap.set(row.id, row.payment_method === 'card' ? 'card' : 'cash');
    }
  }

  for (const t of transactions) {
    if (t.exchanged_from_transaction_id && parentPaymentMap.has(t.exchanged_from_transaction_id)) {
      result.set(t.id, parentPaymentMap.get(t.exchanged_from_transaction_id)!);
    } else {
      result.set(t.id, t.payment_method === 'card' ? 'card' : 'cash');
    }
  }

  return result;
}

function findApplicableRate(
  rates: VendorCommissionRate[],
  txnCreatedAtIso: string
): VendorCommissionRate | null {
  const txnMs = new Date(txnCreatedAtIso).getTime();
  let matched: VendorCommissionRate | null = null;

  for (const rate of rates) {
    const fromMs = new Date(rate.effective_from).getTime();
    const toMs = rate.effective_to ? new Date(rate.effective_to).getTime() : Number.POSITIVE_INFINITY;

    if (txnMs >= fromMs && txnMs < toMs) {
      if (!matched || fromMs >= new Date(matched.effective_from).getTime()) {
        matched = rate;
      }
    }
  }

  return matched;
}

export async function listVendorsWithRates(): Promise<
  Array<{
    vendor_id: string;
    vendor_name: string;
    vendor_email: string;
    is_active: boolean;
    current_commission_percentage: number | null;
    rate_history: VendorCommissionRate[];
  }>
> {
  const [vendorsResult, ratesResult] = await Promise.all([
    supabaseServer
      .from('users')
      .select('id, display_name, email, is_active')
      .eq('role', 'vendor')
      .order('display_name', { ascending: true }),
    supabaseServer
      .from('vendor_commission_rates')
      .select('*')
      .order('effective_from', { ascending: false }),
  ]);

  if (vendorsResult.error) throw vendorsResult.error;
  if (ratesResult.error) throw ratesResult.error;

  const vendors = (vendorsResult.data ?? []) as Array<{
    id: string;
    display_name: string;
    email: string;
    is_active: boolean;
  }>;
  const allRates = (ratesResult.data ?? []) as unknown as VendorCommissionRate[];

  const ratesByVendor = new Map<string, VendorCommissionRate[]>();
  for (const r of allRates) {
    const list = ratesByVendor.get(r.vendor_id) ?? [];
    list.push({
      ...r,
      commission_percentage: Number(r.commission_percentage),
    });
    ratesByVendor.set(r.vendor_id, list);
  }

  const nowMs = Date.now();

  return vendors.map((v) => {
    const history = ratesByVendor.get(v.id) ?? [];
    const activeRate =
      history.find((r) => {
        const fromMs = new Date(r.effective_from).getTime();
        const toMs = r.effective_to ? new Date(r.effective_to).getTime() : Number.POSITIVE_INFINITY;
        return nowMs >= fromMs && nowMs < toMs;
      }) ?? null;

    return {
      vendor_id: v.id,
      vendor_name: v.display_name,
      vendor_email: v.email,
      is_active: v.is_active,
      current_commission_percentage: activeRate ? Number(activeRate.commission_percentage) : null,
      rate_history: history,
    };
  });
}

export async function setVendorCommissionRate(input: {
  vendorId: string;
  commissionPercentage: number;
  effectiveFromDate?: string;
  notes?: string;
  createdBy: string | null;
}): Promise<VendorCommissionRate> {
  // Verify vendor exists and has role 'vendor'
  const { data: vendorRow, error: vendorErr } = await supabaseServer
    .from('users')
    .select('id, role')
    .eq('id', input.vendorId)
    .maybeSingle();

  if (vendorErr) throw vendorErr;
  const vendor = vendorRow as { id: string; role: string } | null;
  if (!vendor || vendor.role !== 'vendor') {
    throw new ValidationError('Selected user is not a valid vendor');
  }

  // Determine effective_from timestamp in Asia/Colombo
  const effectiveFromUtc = input.effectiveFromDate
    ? parseColomboDate(`${input.effectiveFromDate} 00:00:00`, 'yyyy-MM-dd HH:mm:ss')
    : new Date();
  const effectiveFromIso = effectiveFromUtc.toISOString();

  // Fetch existing rates for this vendor
  const { data: existingData, error: existingErr } = await supabaseServer
    .from('vendor_commission_rates')
    .select('*')
    .eq('vendor_id', input.vendorId)
    .order('effective_from', { ascending: true });

  if (existingErr) throw existingErr;
  const existingRates = (existingData ?? []) as unknown as VendorCommissionRate[];

  // Close any open or overlapping rates that started before effectiveFromIso
  for (const rate of existingRates) {
    const rateFromMs = new Date(rate.effective_from).getTime();
    const newFromMs = effectiveFromUtc.getTime();

    if (rateFromMs >= newFromMs) {
      // Remove future/same-instant rate rows being superseded by this effective date
      await supabaseServer.from('vendor_commission_rates').delete().eq('id', rate.id);
    } else if (!rate.effective_to || new Date(rate.effective_to).getTime() > newFromMs) {
      await supabaseServer
        .from('vendor_commission_rates')
        .update({ effective_to: effectiveFromIso } as never)
        .eq('id', rate.id);
    }
  }

  const { data: inserted, error: insertErr } = await supabaseServer
    .from('vendor_commission_rates')
    .insert({
      vendor_id: input.vendorId,
      commission_percentage: round2(input.commissionPercentage),
      effective_from: effectiveFromIso,
      effective_to: null,
      notes: input.notes ?? null,
      created_by: input.createdBy,
    } as never)
    .select('*')
    .single();

  if (insertErr || !inserted) {
    throw insertErr ?? new Error('Failed to save vendor commission rate');
  }

  const row = inserted as unknown as VendorCommissionRate;
  return {
    ...row,
    commission_percentage: Number(row.commission_percentage),
  };
}

export async function computeProfitLossSummary(
  fromParam?: string | null,
  toParam?: string | null
): Promise<ProfitLossSummary> {
  const { fromDate, toDate, startUtc, endUtc } = normalizeDateRange(fromParam, toParam);

  const [transactions, vendorsWithRates, activitiesResult, expensesResult] = await Promise.all([
    fetchEligibleTransactions(startUtc, endUtc),
    listVendorsWithRates(),
    supabaseServer.from('activities').select('id, vendor_id'),
    supabaseServer
      .from('business_expenses')
      .select('*')
      .gte('expense_date', fromDate)
      .lte('expense_date', toDate)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ]);

  if (activitiesResult.error) throw activitiesResult.error;
  if (expensesResult.error) throw expensesResult.error;

  const paymentMethodByTxn = await resolveExchangePaymentMethods(transactions);

  // Revenue totals
  let cashSales = 0;
  let cardSales = 0;
  for (const txn of transactions) {
    const amt = Number(txn.amount) || 0;
    const method = paymentMethodByTxn.get(txn.id) ?? 'cash';
    if (method === 'card') {
      cardSales += amt;
    } else {
      cashSales += amt;
    }
  }
  cashSales = round2(cashSales);
  cardSales = round2(cardSales);
  const totalPosRevenue = round2(cashSales + cardSales);

  // Map activity -> vendor_id
  const activityVendorMap = new Map<string, string>();
  for (const act of (activitiesResult.data ?? []) as Array<{ id: string; vendor_id: string | null }>) {
    if (act.vendor_id) {
      activityVendorMap.set(act.id, act.vendor_id);
    }
  }

  // Group transactions by vendor_id
  const txnsByVendor = new Map<string, EligibleTxnRow[]>();
  for (const txn of transactions) {
    const vendorId = activityVendorMap.get(txn.activity_id);
    if (!vendorId) continue;
    const list = txnsByVendor.get(vendorId) ?? [];
    list.push(txn);
    txnsByVendor.set(vendorId, list);
  }

  // Compute historical vendor commissions
  const vendorSummaries: VendorFinancialSummary[] = vendorsWithRates.map((vendor) => {
    const vendorTxns = txnsByVendor.get(vendor.vendor_id) ?? [];
    const chronologicalRates = [...vendor.rate_history].sort(
      (a, b) => new Date(a.effective_from).getTime() - new Date(b.effective_from).getTime()
    );

    const tierMap = new Map<string, VendorRateTierBreakdown>();
    let totalSales = 0;
    let totalCommission = 0;
    let hasMissingRate = false;
    let missingRateSales = 0;

    for (const txn of vendorTxns) {
      const amt = Number(txn.amount) || 0;
      totalSales += amt;

      const rate = findApplicableRate(chronologicalRates, txn.created_at);
      if (!rate) {
        hasMissingRate = true;
        missingRateSales += amt;
        const missingKey = 'missing';
        const existingTier = tierMap.get(missingKey) ?? {
          commission_percentage: null,
          sales_amount: 0,
          commission_amount: 0,
          transaction_count: 0,
          effective_from: null,
          effective_to: null,
        };
        existingTier.sales_amount = round2(existingTier.sales_amount + amt);
        existingTier.transaction_count += 1;
        tierMap.set(missingKey, existingTier);
      } else {
        const pct = Number(rate.commission_percentage);
        const comm = (amt * pct) / 100;
        totalCommission += comm;

        const tierKey = rate.id;
        const existingTier = tierMap.get(tierKey) ?? {
          commission_percentage: pct,
          sales_amount: 0,
          commission_amount: 0,
          transaction_count: 0,
          effective_from: rate.effective_from,
          effective_to: rate.effective_to,
        };
        existingTier.sales_amount = round2(existingTier.sales_amount + amt);
        existingTier.commission_amount = round2(existingTier.commission_amount + comm);
        existingTier.transaction_count += 1;
        tierMap.set(tierKey, existingTier);
      }
    }

    // If a vendor has 0 transactions in the selected period and no configured rate, still warn
    if (vendor.current_commission_percentage === null && vendorTxns.length === 0 && vendor.rate_history.length === 0) {
      hasMissingRate = true;
    }

    const rateTiers = Array.from(tierMap.values());
    const distinctPcts = Array.from(
      new Set(
        rateTiers
          .map((t) => t.commission_percentage)
          .filter((p): p is number => p !== null)
      )
    );

    let effectiveCommissionLabel = 'Not configured';
    if (distinctPcts.length === 1 && !hasMissingRate) {
      effectiveCommissionLabel = `${distinctPcts[0]}%`;
    } else if (distinctPcts.length > 1) {
      effectiveCommissionLabel = `Historical (${distinctPcts.map((p) => `${p}%`).join(' / ')})`;
    } else if (distinctPcts.length === 1 && hasMissingRate) {
      effectiveCommissionLabel = `${distinctPcts[0]}% (Partial)`;
    } else if (vendor.current_commission_percentage !== null) {
      effectiveCommissionLabel = `${vendor.current_commission_percentage}%`;
    }

    return {
      vendor_id: vendor.vendor_id,
      vendor_name: vendor.vendor_name,
      vendor_email: vendor.vendor_email,
      is_active: vendor.is_active,
      total_sales: round2(totalSales),
      transaction_count: vendorTxns.length,
      current_commission_percentage: vendor.current_commission_percentage,
      effective_commission_label: effectiveCommissionLabel,
      commission_payable: round2(totalCommission),
      has_missing_rate: hasMissingRate,
      missing_rate_sales: round2(missingRateSales),
      rate_tiers: rateTiers,
      rate_history: vendor.rate_history,
    };
  });

  const totalVendorPayments = round2(
    vendorSummaries.reduce((sum, v) => sum + v.commission_payable, 0)
  );
  const hasAnyMissingRate = vendorSummaries.some((v) => v.has_missing_rate);

  const expenses = ((expensesResult.data ?? []) as unknown as BusinessExpense[]).map((e) => ({
    ...e,
    amount: Number(e.amount),
  }));
  const totalOtherExpenses = round2(expenses.reduce((sum, e) => sum + e.amount, 0));

  const grossProfitBeforeExpenses = round2(totalPosRevenue - totalVendorPayments);
  const netProfitAfterExpenses = round2(grossProfitBeforeExpenses - totalOtherExpenses);

  return {
    from_date: fromDate,
    to_date: toDate,
    revenue: {
      cash_sales: cashSales,
      card_sales: cardSales,
      total_pos_revenue: totalPosRevenue,
      eligible_transaction_count: transactions.length,
    },
    vendor_payments: {
      total_vendor_payments: totalVendorPayments,
      vendors: vendorSummaries,
      has_any_missing_rate: hasAnyMissingRate,
    },
    expenses: {
      total_other_expenses: totalOtherExpenses,
      items: expenses,
    },
    profit: {
      total_pos_revenue: totalPosRevenue,
      total_vendor_payments: totalVendorPayments,
      gross_profit_before_expenses: grossProfitBeforeExpenses,
      total_other_expenses: totalOtherExpenses,
      net_profit_after_expenses: netProfitAfterExpenses,
    },
  };
}

export function getColomboTodayString(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_COLOMBO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
````

#### `lib/carnival-pl.ts`

<!-- file: lib/carnival-pl.ts -->
````ts
/**
 * Carnival Profit & Loss calculation.
 *
 * Pure functions only (no database, no server imports), so the rules can be tested
 * directly: see tests/carnival-pl.test.ts.
 *
 *   Total income       = POS sales per game, or the entered amount when there is one
 *   Direct expenses    = partner shares + venue charges + direct categories + adjustments
 *   Gross profit       = total income - direct expenses
 *   Net before tax     = gross profit - admin expenses - finance expenses
 *   Tax                = net before tax x tax %, per calendar month, never below zero
 *   Net after tax      = net before tax - tax
 */
import type {
  CarnivalCostLine,
  CarnivalDailyEntry,
  CarnivalExpenseCategory,
  CarnivalExpenseEntry,
  CarnivalGame,
  CarnivalGameLine,
  CarnivalPercentRate,
  CarnivalPeriodRow,
  CarnivalPosSale,
  CarnivalReport,
  CarnivalStatement,
  CarnivalTotals,
  ExpenseGroup,
} from '@/types/carnival-pl';

export const MAX_REPORT_DAYS = 366;

/** Used for months before the first tax rate saved in Settings. */
export const DEFAULT_TAX_PERCENT = 15;

export interface CarnivalReportInput {
  from: string;
  to: string;
  games: CarnivalGame[];
  categories: CarnivalExpenseCategory[];
  taxRates: CarnivalPercentRate[];
  sales: CarnivalPosSale[];
  entries: CarnivalDailyEntry[];
  expenses: CarnivalExpenseEntry[];
}

const DAY_MS = 86_400_000;

export function round2(value: number): number {
  const rounded = Math.round((value + Math.sign(value) * 1e-9) * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/** True only for a real calendar date written yyyy-MM-dd (2026-02-30 is refused). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

// Calendar dates only: UTC is used as a neutral calendar, not as a time zone.
function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

export function countDays(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from) + 1;
}

export function listDays(from: string, to: string): string[] {
  const start = dayNumber(from);
  return Array.from({ length: Math.max(0, countDays(from, to)) }, (_, i) =>
    new Date((start + i) * DAY_MS).toISOString().slice(0, 10)
  );
}

export function monthRange(month: string): { from: string; to: string } {
  const [year, monthNo] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, monthNo, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

/** The rate in force on a day: the latest one that starts on or before it. */
export function rateOn<T extends { effective_from: string }>(rates: T[], date: string): T | null {
  let match: T | null = null;
  for (const rate of rates) {
    if (rate.effective_from <= date && (!match || rate.effective_from > match.effective_from)) {
      match = rate;
    }
  }
  return match;
}

function isDisabledOn(item: { disabled_from: string | null }, date: string): boolean {
  return item.disabled_from !== null && item.disabled_from <= date;
}

function percentLabel(percents: Iterable<number>): string {
  const unique = Array.from(new Set(percents));
  return unique.length ? unique.map((p) => `${p}%`).join(' / ') : '-';
}

function margin(amount: number, income: number): number | null {
  return income > 0 ? amount / income : null;
}

type CostEntry = {
  label: string;
  group: ExpenseGroup;
  order: number;
  amount: number;
  percents: Set<number> | null;
};

type GameTotal = { income: number; tickets: number; cost: number; percents: Set<number> };

const UNASSIGNED = 'unassigned';

/** Collects unrounded amounts for one period. */
class Bucket {
  cardIncome = 0;
  readonly games = new Map<string, GameTotal>();
  readonly costs = new Map<string, CostEntry>();

  addIncome(gameId: string, income: number, card: number, tickets: number): void {
    const game = this.game(gameId);
    game.income += income;
    game.tickets += tickets;
    this.cardIncome += card;
  }

  game(gameId: string): GameTotal {
    let game = this.games.get(gameId);
    if (!game) {
      game = { income: 0, tickets: 0, cost: 0, percents: new Set() };
      this.games.set(gameId, game);
    }
    return game;
  }

  addCost(key: string, info: Omit<CostEntry, 'amount' | 'percents'>, amount: number, percent?: number): void {
    let cost = this.costs.get(key);
    if (!cost) {
      cost = { ...info, amount: 0, percents: null };
      this.costs.set(key, cost);
    }
    cost.amount += amount;
    if (percent !== undefined) {
      cost.percents = (cost.percents ?? new Set()).add(percent);
    }
  }

  /** Lines are rounded first and then added, so the printed lines always add up. */
  group(group: ExpenseGroup): number {
    let total = 0;
    for (const cost of this.costs.values()) {
      if (cost.group === group) total += round2(cost.amount);
    }
    return round2(total);
  }

  income(): number {
    let total = 0;
    for (const game of this.games.values()) total += round2(game.income);
    return round2(total);
  }
}

function buildTotals(bucket: Bucket, taxFor: (netBeforeTax: number) => number): CarnivalTotals {
  const income = bucket.income();
  const direct = bucket.group('direct');
  const admin = bucket.group('admin');
  const finance = bucket.group('finance');
  const gross = round2(income - direct);
  const before = round2(gross - admin - finance);
  const tax = round2(taxFor(before));
  const after = round2(before - tax);

  return {
    total_income: income,
    card_income: round2(bucket.cardIncome),
    total_direct: direct,
    gross_profit: gross,
    gross_margin: margin(gross, income),
    total_admin: admin,
    total_finance: finance,
    net_before_tax: before,
    net_before_tax_margin: margin(before, income),
    tax,
    net_after_tax: after,
    net_after_tax_margin: margin(after, income),
  };
}

export function buildCarnivalReport(input: CarnivalReportInput): CarnivalReport {
  const { from, to } = input;
  const days = listDays(from, to);

  const gameById = new Map(input.games.map((g) => [g.id, g]));
  const gameByActivity = new Map<string, string>();
  for (const game of input.games) {
    if (game.share_basis !== 'game_income') continue;
    for (const activityId of game.activity_ids) gameByActivity.set(activityId, game.id);
  }

  const salesByDay = groupBy(input.sales, (s) => s.date);
  const entriesByDay = groupBy(input.entries, (e) => e.entry_date);
  const venueCharges = input.games.filter((g) => g.share_basis === 'total_income');
  const automatic = input.categories.filter((c) => c.calc_method !== 'manual');
  const categoryById = new Map(input.categories.map((c) => [c.id, c]));

  const whole = new Bucket();
  const months = new Map<string, Bucket>();
  const dayBuckets: Array<{ date: string; bucket: Bucket }> = [];

  const missingShare = new Set<string>();
  const soldWhileDisabled = new Set<string>();
  const missingPercent = new Set<string>();

  for (const date of days) {
    const day = new Bucket();
    const month = getOrCreate(months, date.slice(0, 7), () => new Bucket());
    const targets = [day, month, whole];
    dayBuckets.push({ date, bucket: day });

    // Income: POS sales first, then entered amounts replace them.
    const income = new Map<string, { income: number; card: number; tickets: number }>();
    for (const sale of salesByDay.get(date) ?? []) {
      const row = getOrCreate(income, gameByActivity.get(sale.activity_id) ?? UNASSIGNED, () => ({
        income: 0,
        card: 0,
        tickets: 0,
      }));
      row.income += sale.amount;
      row.card += sale.card_amount;
      row.tickets += sale.tickets;
    }

    for (const entry of entriesByDay.get(date) ?? []) {
      const game = gameById.get(entry.game_id);
      if (!game || game.share_basis !== 'game_income') continue;

      if (entry.income !== null) {
        const pos = income.get(game.id);
        income.set(game.id, {
          income: entry.income,
          card: entry.card_income ?? Math.min(pos?.card ?? 0, entry.income),
          tickets: pos?.tickets ?? 0,
        });
      }

      if (entry.expense_adjustment !== 0) {
        for (const target of targets) {
          target.game(game.id).cost += entry.expense_adjustment;
          target.addCost(
            `adjust:${game.id}`,
            { label: `${game.name} - Other direct cost`, group: 'direct', order: game.display_order + 0.3 },
            entry.expense_adjustment
          );
        }
      }
    }

    let totalIncome = 0;
    let totalCard = 0;
    for (const [gameId, row] of income) {
      totalIncome += row.income;
      totalCard += row.card;
      for (const target of targets) target.addIncome(gameId, row.income, row.card, row.tickets);

      const game = gameById.get(gameId);
      if (!game) continue;
      if (row.income > 0 && isDisabledOn(game, date)) soldWhileDisabled.add(game.name);

      const rate = rateOn(game.rates, date);
      if (!rate) {
        if (row.income > 0) missingShare.add(game.name);
        continue;
      }
      addShare(targets, game, rate, row.income, true);
    }

    for (const game of venueCharges) {
      if (isDisabledOn(game, date)) continue;
      const rate = rateOn(game.rates, date);
      if (rate) addShare(targets, game, rate, totalIncome, false);
      else if (totalIncome > 0) missingShare.add(game.name);
    }

    for (const category of automatic) {
      if (isDisabledOn(category, date)) continue;
      const base = category.calc_method === 'percent_card' ? totalCard : totalIncome;
      const rate = rateOn(category.rates, date);
      if (!rate) {
        if (base > 0) missingPercent.add(category.name);
        continue;
      }
      for (const target of targets) {
        target.addCost(categoryKey(category), categoryInfo(category), (base * rate.percent) / 100, rate.percent);
      }
    }

    for (const expense of input.expenses) {
      if (expense.period_start > date || expense.period_end < date) continue;
      const category = categoryById.get(expense.category_id);
      if (!category) continue;
      const share = expense.amount / countDays(expense.period_start, expense.period_end);
      for (const target of targets) {
        target.addCost(categoryKey(category), categoryInfo(category), share);
      }
    }
  }

  // Tax is worked out per calendar month. A losing month has no tax.
  const taxPercents = new Set<number>();
  const taxRateByMonth = new Map<string, number>();
  const monthRows: CarnivalPeriodRow[] = [];
  let totalTax = 0;

  for (const [month, bucket] of months) {
    const lastDay = days.filter((d) => d.startsWith(month)).at(-1) ?? to;
    const percent = rateOn(input.taxRates, lastDay)?.percent ?? DEFAULT_TAX_PERCENT;
    taxPercents.add(percent);

    const totals = buildTotals(bucket, (net) => (Math.max(0, net) * percent) / 100);
    taxRateByMonth.set(month, totals.net_before_tax > 0 ? percent : 0);
    totalTax += totals.tax;
    monthRows.push({ period: month, ...totals });
  }

  // A losing day inside a profitable month lowers that month's tax, so its own
  // share of the tax is negative. This keeps the daily tax adding up to the month.
  const dayRows: CarnivalPeriodRow[] = dayBuckets.map(({ date, bucket }) => ({
    period: date,
    ...buildTotals(bucket, (net) => (net * (taxRateByMonth.get(date.slice(0, 7)) ?? 0)) / 100),
  }));

  const warnings: string[] = [];
  const unassigned = round2(whole.games.get(UNASSIGNED)?.income ?? 0);
  if (unassigned > 0) {
    warnings.push(
      `POS sales of LKR ${unassigned.toLocaleString('en-US')} are not assigned to a game. They are counted as income with no partner share. Assign the activities in Settings.`
    );
  }
  if (missingShare.size) {
    warnings.push(`No share % is set for part of this period: ${[...missingShare].join(', ')}. 0% was used.`);
  }
  if (missingPercent.size) {
    warnings.push(`No % is set for part of this period: ${[...missingPercent].join(', ')}. 0% was used.`);
  }
  if (soldWhileDisabled.size) {
    warnings.push(`Income was recorded after these games were disabled: ${[...soldWhileDisabled].join(', ')}.`);
  }

  const statement: CarnivalStatement = {
    from_date: from,
    to_date: to,
    ...buildTotals(whole, () => totalTax),
    tax_percent_label: percentLabel(taxPercents),
    games: buildGameLines(whole, input.games, to),
    direct_lines: buildCostLines(whole, 'direct', input, to),
    admin_lines: buildCostLines(whole, 'admin', input, to),
    finance_lines: buildCostLines(whole, 'finance', input, to),
    warnings,
  };

  return { statement, days: dayRows, months: monthRows };
}

function addShare(
  targets: Bucket[],
  game: CarnivalGame,
  rate: { revenue_share_percent: number; sponsorship_percent: number },
  base: number,
  ownIncome: boolean
): void {
  const parts = [
    { kind: 'share', label: 'Revenue Share', percent: rate.revenue_share_percent, order: 0.1 },
    { kind: 'sponsor', label: 'Sponsorship', percent: rate.sponsorship_percent, order: 0.2 },
  ];
  for (const target of targets) {
    for (const part of parts) {
      if (ownIncome) target.game(game.id).percents.add(rate.revenue_share_percent + rate.sponsorship_percent);
      if (part.percent === 0) continue;
      const amount = (base * part.percent) / 100;
      if (ownIncome) target.game(game.id).cost += amount;
      target.addCost(
        `${part.kind}:${game.id}`,
        { label: `${game.name} - ${part.label}`, group: 'direct', order: game.display_order + part.order },
        amount,
        part.percent
      );
    }
  }
}

function buildGameLines(bucket: Bucket, games: CarnivalGame[], to: string): CarnivalGameLine[] {
  const lines: CarnivalGameLine[] = [];
  const add = (id: string | null, name: string, vendor: string | null, total: GameTotal | undefined, label: string) => {
    const income = round2(total?.income ?? 0);
    const cost = round2(total?.cost ?? 0);
    const gross = round2(income - cost);
    lines.push({
      game_id: id,
      name,
      vendor_name: vendor,
      tickets: total?.tickets ?? 0,
      income,
      percent_label: label,
      direct_cost: cost,
      gross_profit: gross,
      gross_margin: margin(gross, income),
    });
  };

  for (const game of [...games].sort(byOrder)) {
    if (game.share_basis !== 'game_income') continue;
    const total = bucket.games.get(game.id);
    const hasFigures = Boolean(total && (total.income !== 0 || total.cost !== 0));
    if (!hasFigures && isDisabledOn(game, to)) continue;
    const current = rateOn(game.rates, to);
    const percents = total?.percents.size
      ? total.percents
      : current
        ? [current.revenue_share_percent + current.sponsorship_percent]
        : [];
    add(game.id, game.name, game.vendor_name, total, percentLabel(percents));
  }

  const unassigned = bucket.games.get(UNASSIGNED);
  if (unassigned) add(null, 'Not assigned to a game', null, unassigned, '-');
  return lines;
}

function buildCostLines(
  bucket: Bucket,
  group: ExpenseGroup,
  input: CarnivalReportInput,
  to: string
): CarnivalCostLine[] {
  const lines = new Map<string, CarnivalCostLine & { order: number }>();

  for (const [key, cost] of bucket.costs) {
    if (cost.group !== group) continue;
    lines.set(key, {
      key,
      label: cost.label,
      percent_label: cost.percents ? percentLabel(cost.percents) : null,
      amount: round2(cost.amount),
      order: cost.order,
    });
  }

  // Enabled categories and partners with no figures are still listed, as in the workbook.
  for (const category of input.categories) {
    const key = categoryKey(category);
    if (category.expense_group !== group || lines.has(key) || isDisabledOn(category, to)) continue;
    lines.set(key, { key, ...categoryInfo(category), percent_label: null, amount: 0 });
  }
  if (group === 'direct') {
    for (const game of input.games) {
      const key = `share:${game.id}`;
      const rate = rateOn(game.rates, to);
      if (lines.has(key) || isDisabledOn(game, to) || !rate?.revenue_share_percent) continue;
      lines.set(key, {
        key,
        label: `${game.name} - Revenue Share`,
        percent_label: `${rate.revenue_share_percent}%`,
        amount: 0,
        order: game.display_order + 0.1,
      });
    }
  }

  const manualIds = new Map(
    input.categories.filter((c) => c.calc_method === 'manual').map((c) => [categoryKey(c), c.id])
  );
  return Array.from(lines.values())
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
    .map(({ key, label, percent_label, amount }) => ({
      key,
      label,
      percent_label,
      amount,
      manual_category_id: manualIds.get(key),
    }));
}

function categoryKey(category: CarnivalExpenseCategory): string {
  return `category:${category.id}`;
}

function categoryInfo(category: CarnivalExpenseCategory) {
  // Direct categories are listed after the partner shares.
  const offset = category.expense_group === 'direct' ? 1_000_000 : 0;
  return {
    label: category.name,
    group: category.expense_group,
    order: offset + category.display_order,
  };
}

function byOrder(
  a: { display_order: number; name: string },
  b: { display_order: number; name: string }
): number {
  return a.display_order - b.display_order || a.name.localeCompare(b.name);
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) getOrCreate(map, key(item), () => [] as T[]).push(item);
  return map;
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key);
  if (value === undefined) {
    value = create();
    map.set(key, value);
  }
  return value;
}

/** Groups rows by vendor, vendors by name and "No vendor" last. Row order is kept. */
export function groupByVendor<T extends { vendor_name?: string | null }>(rows: T[]): Array<{ vendor: string; rows: T[] }> {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const vendor = row.vendor_name ?? null;
    groups.set(vendor, [...(groups.get(vendor) ?? []), row]);
  }
  return Array.from(groups)
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)))
    .map(([vendor, items]) => ({ vendor: vendor ?? 'No vendor', rows: items }));
}

export interface StatementEdits {
  /** New income by game id, or "unassigned" */
  incomes: Record<string, number>;
  /** New amount by cost line key */
  lines: Record<string, number>;
  /** null = work it out from the new profit */
  tax: number | null;
}

/** Applies typed corrections to a saved statement and works out every total again. */
export function amendStatement(s: CarnivalStatement, edits: StatementEdits): CarnivalStatement {
  const costChange = new Map<string, number>();
  const amend = (items: CarnivalCostLine[]) =>
    items.map((line) => {
      const amount = round2(edits.lines[line.key] ?? line.amount);
      const [kind, id] = line.key.split(':');
      if (kind !== 'category') costChange.set(id, (costChange.get(id) ?? 0) + amount - line.amount);
      return { ...line, amount };
    });
  const sum = (items: Array<{ amount: number }>) => round2(items.reduce((total, item) => total + item.amount, 0));

  const direct_lines = amend(s.direct_lines);
  const admin_lines = amend(s.admin_lines);
  const finance_lines = amend(s.finance_lines);
  const games = s.games.map((game) => {
    const income = round2(edits.incomes[game.game_id ?? UNASSIGNED] ?? game.income);
    const direct_cost = round2(game.direct_cost + (costChange.get(game.game_id ?? '') ?? 0));
    const gross_profit = round2(income - direct_cost);
    return { ...game, income, direct_cost, gross_profit, gross_margin: margin(gross_profit, income) };
  });

  const total_income = round2(games.reduce((total, game) => total + game.income, 0));
  const total_direct = sum(direct_lines);
  const total_admin = sum(admin_lines);
  const total_finance = sum(finance_lines);
  const gross_profit = round2(total_income - total_direct);
  const net_before_tax = round2(gross_profit - total_admin - total_finance);
  const tax = round2(edits.tax ?? amendedTax(s, net_before_tax));
  const net_after_tax = round2(net_before_tax - tax);

  return {
    ...s,
    games,
    direct_lines,
    admin_lines,
    finance_lines,
    total_income,
    total_direct,
    gross_profit,
    gross_margin: margin(gross_profit, total_income),
    total_admin,
    total_finance,
    net_before_tax,
    net_before_tax_margin: margin(net_before_tax, total_income),
    tax,
    net_after_tax,
    net_after_tax_margin: margin(net_after_tax, total_income),
  };
}

function amendedTax(s: CarnivalStatement, net: number): number {
  if (net === s.net_before_tax) return s.tax;
  if (net <= 0) return 0;
  // "15%" is one rate; "15% / 20%" means the rate changed during the period.
  const single = /^([\d.]+)%$/.exec(s.tax_percent_label);
  const percent = single
    ? Number(single[1])
    : s.net_before_tax > 0
      ? (s.tax / s.net_before_tax) * 100
      : DEFAULT_TAX_PERCENT;
  if (s.from_date.slice(0, 7) === s.to_date.slice(0, 7)) return (net * percent) / 100;
  // Several months: a saved statement has no monthly split, so only the difference is taxed.
  return Math.max(0, s.tax + ((net - s.net_before_tax) * percent) / 100);
}
````

#### `lib/carnival-pl-server.ts`

<!-- file: lib/carnival-pl-server.ts -->
````ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { buildCarnivalReport, countDays, isIsoDate, MAX_REPORT_DAYS } from '@/lib/carnival-pl';
import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { ApiErrorBase, ConflictError, NotFoundError, RateLimitError, toApiError, ValidationError } from '@/lib/errors';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';
import type {
  CarnivalDailyEntry,
  CarnivalDayGame,
  CarnivalExpenseCategory,
  CarnivalExpenseEntry,
  CarnivalGame,
  CarnivalGameRate,
  CarnivalPercentRate,
  CarnivalPosSale,
  CarnivalReport,
  CarnivalSettings,
  CarnivalSnapshot,
  CarnivalStatement,
} from '@/types/carnival-pl';

// types/database.ts does not describe the carnival_* tables, so rows are typed here.
// Service role: every caller must go through carnivalRoute(), which checks access.
export const carnivalDb = supabaseServer as unknown as SupabaseClient;

const PAGE_SIZE = 1000;

// ---------------------------------------------------------------------------
// Input rules
// ---------------------------------------------------------------------------
export const DateSchema = z.string().refine(isIsoDate, 'must be a real date (yyyy-MM-dd)');
const PercentSchema = z.number().min(0).max(100);
const NameSchema = z.string().trim().min(1, 'is required').max(120);
const AmountSchema = z.number().min(-999_999_999).max(999_999_999);
const DisplayOrderSchema = z.number().int().min(0).max(100_000);

const sharesFit = (v: { revenue_share_percent: number; sponsorship_percent: number }) =>
  v.revenue_share_percent + v.sponsorship_percent <= 100;

const GameRateSchema = z
  .object({
    effective_from: DateSchema,
    revenue_share_percent: PercentSchema,
    sponsorship_percent: PercentSchema,
  })
  .refine(sharesFit, 'share and sponsorship together cannot be more than 100%');

const PercentRateSchema = z.object({ effective_from: DateSchema, percent: PercentSchema });

export const GameSchema = z.object({
  name: NameSchema,
  share_basis: z.enum(['game_income', 'total_income']),
  display_order: DisplayOrderSchema,
  disabled_from: DateSchema.nullable(),
  notes: z.string().trim().max(300).nullable(),
  activity_ids: z.array(z.string().uuid()).max(500),
  rate: GameRateSchema.nullable(),
});

export const CategorySchema = z.object({
  name: NameSchema,
  expense_group: z.enum(['direct', 'admin', 'finance']),
  calc_method: z.enum(['manual', 'percent_card', 'percent_income']),
  display_order: DisplayOrderSchema,
  disabled_from: DateSchema.nullable(),
  rate: PercentRateSchema.nullable(),
});

export const TaxRateSchema = PercentRateSchema;

export const ExpenseEntrySchema = z
  .object({
    category_id: z.string().uuid(),
    period_start: DateSchema,
    period_end: DateSchema,
    amount: AmountSchema,
    description: z.string().trim().max(300).nullable(),
  })
  .refine((v) => v.period_end >= v.period_start, 'the end date cannot be before the start date')
  .refine((v) => countDays(v.period_start, v.period_end) <= MAX_REPORT_DAYS, 'the period is longer than a year');

export const DailyEntriesSchema = z.object({
  date: DateSchema,
  rows: z
    .array(
      z
        .object({
          game_id: z.string().uuid(),
          income: AmountSchema.min(0).nullable(),
          card_income: AmountSchema.min(0).nullable(),
          expense_adjustment: AmountSchema,
          note: z.string().trim().max(300).nullable(),
        })
        .refine(
          (r) => r.card_income === null || (r.income !== null && r.card_income <= r.income),
          'card income cannot be more than income'
        )
    )
    .min(1)
    .max(500)
    .refine((rows) => new Set(rows.map((r) => r.game_id)).size === rows.length, 'a game appears twice'),
});

/** At most one of edits and recalculate; with neither, only the note changes. */
export const SnapshotUpdateSchema = z
  .object({
    note: z.string().trim().max(300).nullable(),
    recalculate: z.boolean().optional(),
    edits: z
      .object({
        incomes: z.record(z.string(), AmountSchema.min(0)),
        lines: z.record(z.string(), AmountSchema),
        tax: AmountSchema.min(0).nullable(),
      })
      .nullish(),
  })
  .refine((v) => !(v.recalculate && v.edits), 'choose either edits or recalculate');

export const SnapshotSchema = z.object({
  from: DateSchema,
  to: DateSchema,
  note: z.string().trim().max(300).nullable(),
});

// ---------------------------------------------------------------------------
// Route helper: access check, rate limit and error replies in one place
// ---------------------------------------------------------------------------
export function carnivalRoute<Context = unknown>(
  kind: 'read' | 'write',
  handler: (args: { request: Request; context: Context; userId: string | null }) => Promise<unknown>
) {
  return async (request: Request, context: Context): Promise<Response> => {
    try {
      await requireProfitLossAccess();
      const userId = await getOptionalAdminUserId();
      const limit = kind === 'read' ? RATE_LIMITS.READ_OPERATIONS : RATE_LIMITS.ADMIN_MUTATIONS;
      if (!rateLimit(`profit-loss:carnival:${kind}:${userId ?? 'session'}`, limit.attempts, limit.windowMs)) {
        throw new RateLimitError();
      }

      const result = await handler({ request, context, userId });
      return result instanceof Response ? result : NextResponse.json({ data: result });
    } catch (error) {
      const apiError = describeError(error);
      return NextResponse.json(
        { error: apiError.message, code: apiError.code },
        { status: apiError.statusCode }
      );
    }
  };
}

function describeError(error: unknown): ApiErrorBase {
  const apiError = toApiError(error);
  switch (apiError.code) {
    case '42P01': // table missing
    case 'PGRST202': // function missing
    case 'PGRST205': // table not in the API cache
      return new ApiErrorBase(
        'The Carnival P&L tables are not in the database yet. Run migration 027_create_carnival_pl_module.sql.',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.SERVICE_UNAVAILABLE
      );
    case '23505':
      return new ApiErrorBase('That name or date is already used.', HTTP_STATUS.CONFLICT, ERROR_CODES.DUPLICATE_ENTRY);
    case '23503':
      return new ValidationError('This refers to a record that does not exist, or one that is still in use.');
    case '23514':
    case '22003':
      return new ValidationError('One of the values is outside the allowed range.');
    default:
      return apiError;
  }
}

export async function readBody<T>(request: Request, schema: z.ZodSchema<T>): Promise<T> {
  const result = validateInput(schema, await request.json().catch(() => null));
  if (!result.valid) {
    throw new ValidationError(result.errors.map((e) => e.replace(/^: /, '')).join('; '), result.errors);
  }
  return result.data;
}

export function readId(value: string | null | undefined): string {
  if (!z.string().uuid().safeParse(value).success) throw new ValidationError('Invalid ID');
  return value as string;
}

export function readRange(request: Request): { from: string; to: string } {
  const params = new URL(request.url).searchParams;
  return checkRange(params.get('from'), params.get('to'));
}

export function checkRange(from: unknown, to: unknown): { from: string; to: string } {
  if (!isIsoDate(from) || !isIsoDate(to)) throw new ValidationError('Choose a valid from and to date.');
  if (from > to) throw new ValidationError('From Date cannot be after To Date');
  if (countDays(from, to) > MAX_REPORT_DAYS) throw new ValidationError('Choose a period of one year or less.');
  return { from, to };
}

export async function writeAudit(
  userId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  // The change itself is already saved, so a failed log line must not report failure.
  const { error } = await carnivalDb
    .from('audit_log')
    .insert({ user_id: userId, action, entity_type: entityType, entity_id: entityId, metadata });
  if (error) console.error('Carnival P&L audit log failed:', error.message);
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------
type Page = PromiseLike<{ data: unknown; error: unknown }>;

async function fetchAll<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
  }
}

const allOf = <T>(table: string, columns: string, order: string) =>
  fetchAll<T>((from, to) => carnivalDb.from(table).select(columns).order(order).range(from, to));

const toPercentRate = (r: CarnivalPercentRate): CarnivalPercentRate => ({
  id: r.id,
  effective_from: r.effective_from,
  percent: Number(r.percent),
});

export async function loadCarnivalSettings(): Promise<CarnivalSettings> {
  const [games, gameRates, links, categories, categoryRates, taxRates, activities, users] = await Promise.all([
    allOf<Omit<CarnivalGame, 'rates' | 'activity_ids' | 'vendor_name'>>(
      'carnival_games',
      'id, name, share_basis, display_order, disabled_from, notes',
      'id'
    ),
    allOf<CarnivalGameRate & { game_id: string }>(
      'carnival_game_rates',
      'id, game_id, effective_from, revenue_share_percent, sponsorship_percent',
      'id'
    ),
    allOf<{ activity_id: string; game_id: string }>('carnival_game_activities', 'activity_id, game_id', 'activity_id'),
    allOf<Omit<CarnivalExpenseCategory, 'rates'>>(
      'carnival_expense_categories',
      'id, name, expense_group, calc_method, display_order, disabled_from',
      'id'
    ),
    allOf<CarnivalPercentRate & { category_id: string }>(
      'carnival_expense_category_rates',
      'id, category_id, effective_from, percent',
      'id'
    ),
    allOf<CarnivalPercentRate>('carnival_tax_rates', 'id, effective_from, percent', 'id'),
    allOf<{ id: string; name: string; is_active: boolean; deleted_at: string | null; vendor_id: string | null }>(
      'activities',
      'id, name, is_active, deleted_at, vendor_id',
      'id'
    ),
    allOf<{ id: string; display_name: string }>('users', 'id, display_name', 'id'),
  ]);

  const userNames = new Map(users.map((u) => [u.id, u.display_name]));
  const vendorByActivity = new Map(
    activities.map((a) => [a.id, (a.vendor_id && userNames.get(a.vendor_id)) || null])
  );
  const vendorsOf = (activityIds: string[]) =>
    Array.from(new Set(activityIds.map((id) => vendorByActivity.get(id) ?? null)))
      .filter((name) => name !== null)
      .sort((a, b) => a.localeCompare(b))
      .join(' / ') || null;

  const newestFirst = (a: { effective_from: string }, b: { effective_from: string }) =>
    b.effective_from.localeCompare(a.effective_from);
  const byOrder = (a: { display_order: number; name: string }, b: { display_order: number; name: string }) =>
    a.display_order - b.display_order || a.name.localeCompare(b.name);

  return {
    games: games
      .map((game) => ({ game, activityIds: links.filter((l) => l.game_id === game.id).map((l) => l.activity_id) }))
      .map(({ game, activityIds }) => ({
        ...game,
        rates: gameRates
          .filter((r) => r.game_id === game.id)
          .map((r) => ({
            id: r.id,
            effective_from: r.effective_from,
            revenue_share_percent: Number(r.revenue_share_percent),
            sponsorship_percent: Number(r.sponsorship_percent),
          }))
          .sort(newestFirst),
        activity_ids: activityIds,
        vendor_name: vendorsOf(activityIds),
      }))
      .sort(byOrder),
    categories: categories
      .map((category) => ({
        ...category,
        rates: categoryRates.filter((r) => r.category_id === category.id).map(toPercentRate).sort(newestFirst),
      }))
      .sort(byOrder),
    tax_rates: taxRates.map(toPercentRate).sort(newestFirst),
    activities: activities
      .map((a) => ({
        id: a.id,
        name: a.name,
        is_active: a.is_active && !a.deleted_at,
        vendor_name: vendorByActivity.get(a.id) ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

async function loadPosSales(from: string, to: string): Promise<CarnivalPosSale[]> {
  const { data, error } = await carnivalDb.rpc('carnival_pos_daily_sales', { p_from: from, p_to: to });
  if (error) throw error;
  return ((data ?? []) as CarnivalPosSale[]).map((row) => ({
    ...row,
    amount: Number(row.amount),
    card_amount: Number(row.card_amount),
    tickets: Number(row.tickets),
  }));
}

async function loadDailyEntries(from: string, to: string): Promise<CarnivalDailyEntry[]> {
  const rows = await fetchAll<CarnivalDailyEntry>((start, end) =>
    carnivalDb
      .from('carnival_daily_entries')
      .select('game_id, entry_date, income, card_income, expense_adjustment, note, source')
      .gte('entry_date', from)
      .lte('entry_date', to)
      .order('id')
      .range(start, end)
  );
  return rows.map((row) => ({
    ...row,
    income: row.income === null ? null : Number(row.income),
    card_income: row.card_income === null ? null : Number(row.card_income),
    expense_adjustment: Number(row.expense_adjustment),
  }));
}

export async function loadExpenseEntries(from: string, to: string): Promise<CarnivalExpenseEntry[]> {
  const rows = await fetchAll<CarnivalExpenseEntry>((start, end) =>
    carnivalDb
      .from('carnival_expense_entries')
      .select('id, category_id, period_start, period_end, amount, description')
      .lte('period_start', to)
      .gte('period_end', from)
      .order('period_start', { ascending: false })
      .order('id')
      .range(start, end)
  );
  return rows.map((row) => ({ ...row, amount: Number(row.amount) }));
}

export async function computeCarnivalReport(from: string, to: string): Promise<CarnivalReport> {
  const [settings, sales, entries, expenses, otherExpenses] = await Promise.all([
    loadCarnivalSettings(),
    loadPosSales(from, to),
    loadDailyEntries(from, to),
    loadExpenseEntries(from, to),
    // Expenses typed on the older P&L overview page. Not part of this statement.
    carnivalDb
      .from('business_expenses')
      .select('id', { count: 'exact', head: true })
      .gte('expense_date', from)
      .lte('expense_date', to),
  ]);
  if (otherExpenses.error) throw otherExpenses.error;

  const report = buildCarnivalReport({
    from,
    to,
    games: settings.games,
    categories: settings.categories,
    taxRates: settings.tax_rates,
    sales,
    entries,
    expenses,
  });

  if (otherExpenses.count) {
    report.statement.warnings.push(
      `${otherExpenses.count} expense(s) from the hidden Overview page fall in this period. They are kept separately and are not included here.`
    );
  }
  return report;
}

export async function loadSnapshot(id: string): Promise<CarnivalSnapshot> {
  const { data, error } = await carnivalDb.from('carnival_pl_snapshots').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Snapshot', id);
  return data as CarnivalSnapshot;
}

/** The totals kept beside the statement for the snapshot list. */
export const snapshotTotals = (statement: CarnivalStatement) => ({
  total_income: statement.total_income,
  gross_profit: statement.gross_profit,
  net_profit_before_tax: statement.net_before_tax,
  net_profit_after_tax: statement.net_after_tax,
});

export async function loadCarnivalDay(date: string): Promise<CarnivalDayGame[]> {
  const [settings, sales, entries] = await Promise.all([
    loadCarnivalSettings(),
    loadPosSales(date, date),
    loadDailyEntries(date, date),
  ]);

  return settings.games
    .filter((game) => game.share_basis === 'game_income')
    .map((game) => {
      const own = sales.filter((s) => game.activity_ids.includes(s.activity_id));
      return {
        game_id: game.id,
        name: game.name,
        pos_income: own.reduce((sum, s) => sum + s.amount, 0),
        pos_card_income: own.reduce((sum, s) => sum + s.card_amount, 0),
        entry: entries.find((e) => e.game_id === game.id) ?? null,
        disabled: game.disabled_from !== null && game.disabled_from <= date,
      };
    })
    .filter((row) => !row.disabled || row.pos_income > 0 || row.entry)
    .map((row) => ({
      game_id: row.game_id,
      name: row.name,
      pos_income: row.pos_income,
      pos_card_income: row.pos_card_income,
      entry: row.entry,
    }));
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------
export async function saveGame(
  id: string | null,
  input: z.infer<typeof GameSchema>,
  userId: string | null
): Promise<{ id: string }> {
  const { data, error } = await carnivalDb.rpc('carnival_save_game', {
    p_id: id,
    p_name: input.name,
    p_share_basis: input.share_basis,
    p_display_order: input.display_order,
    p_disabled_from: input.disabled_from,
    p_notes: input.notes || null,
    p_activity_ids: input.activity_ids,
    p_effective_from: input.rate?.effective_from ?? null,
    p_revenue_share_percent: input.rate?.revenue_share_percent ?? null,
    p_sponsorship_percent: input.rate?.sponsorship_percent ?? null,
    p_user_id: userId,
  });
  if (error) throw error;
  if (!data) throw new NotFoundError('Game', id ?? undefined);
  await writeAudit(userId, id ? 'CARNIVAL_GAME_UPDATED' : 'CARNIVAL_GAME_CREATED', 'carnival_games', data as string, {
    ...input,
  });
  return { id: data as string };
}

export async function saveCategory(
  id: string | null,
  input: z.infer<typeof CategorySchema>,
  userId: string | null
): Promise<{ id: string }> {
  const { data, error } = await carnivalDb.rpc('carnival_save_expense_category', {
    p_id: id,
    p_name: input.name,
    p_expense_group: input.expense_group,
    p_calc_method: input.calc_method,
    p_display_order: input.display_order,
    p_disabled_from: input.disabled_from,
    p_effective_from: input.rate?.effective_from ?? null,
    p_percent: input.rate?.percent ?? null,
    p_user_id: userId,
  });
  if (error) throw error;
  if (!data) throw new NotFoundError('Expense category', id ?? undefined);
  await writeAudit(
    userId,
    id ? 'CARNIVAL_EXPENSE_CATEGORY_UPDATED' : 'CARNIVAL_EXPENSE_CATEGORY_CREATED',
    'carnival_expense_categories',
    data as string,
    { ...input }
  );
  return { id: data as string };
}

export async function saveDailyEntries(
  rows: Array<Omit<CarnivalDailyEntry, 'source'>>,
  source: CarnivalDailyEntry['source'],
  userId: string | null
): Promise<number> {
  const { data, error } = await carnivalDb.rpc('carnival_save_daily_entries', {
    p_rows: rows,
    p_source: source,
    p_user_id: userId,
  });
  if (error) throw error;
  await writeAudit(userId, 'CARNIVAL_DAILY_ENTRIES_SAVED', 'carnival_daily_entries', null, {
    source,
    rows: rows.length,
    dates: Array.from(new Set(rows.map((r) => r.entry_date))).sort(),
  });
  return Number(data ?? 0);
}

/** Refused by the database while daily entries or expenses still use the record. */
export async function deleteSetting(
  table: 'carnival_games' | 'carnival_expense_categories',
  id: string,
  userId: string | null
): Promise<{ id: string }> {
  const { data, error } = await carnivalDb.from(table).delete().eq('id', id).select('id, name').maybeSingle();
  if (error?.code === '23503') {
    throw new ConflictError('This has saved entries, so it cannot be deleted. Disable it instead.');
  }
  if (error) throw error;
  if (!data) throw new NotFoundError('Record', id);
  await writeAudit(userId, 'CARNIVAL_SETTING_DELETED', table, id, { name: data.name });
  return { id };
}
````

#### `lib/carnival-export.ts`

<!-- file: lib/carnival-export.ts -->
````ts
/** PDF and Excel copies of a saved Carnival P&L snapshot. */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

import { groupByVendor } from '@/lib/carnival-pl';
import { formatColomboDateTime } from '@/lib/dateUtils';
import type { CarnivalCostLine, CarnivalSnapshot } from '@/types/carnival-pl';

type Cell = string | number | null;
type Section = { title: string; head: string[]; rows: Array<{ cells: Cell[]; strong?: boolean }> };

const percent = (value: number | null) => (value === null ? '-' : `${(value * 100).toFixed(2)}%`);

function buildSections({ statement: s }: CarnivalSnapshot): Section[] {
  const costs = (items: CarnivalCostLine[]) =>
    items.map((l) => ({ cells: [l.label, l.percent_label ?? '', l.amount] as Cell[] }));
  const total = (label: string, rate: string, amount: number) => ({ cells: [label, rate, amount] as Cell[], strong: true });

  const assigned = s.games.filter((g) => g.game_id !== null);
  const hasVendors = assigned.some((g) => g.vendor_name !== undefined);
  const gameRow = (g: (typeof s.games)[number], indent: string) => ({
    cells: [indent + g.name, g.income, g.percent_label, g.direct_cost, g.gross_profit, percent(g.gross_margin)] as Cell[],
  });
  const gameRows: Section['rows'] = hasVendors
    ? groupByVendor(assigned).flatMap(({ vendor, rows }) => {
        const income = rows.reduce((sum, g) => sum + g.income, 0);
        const gross = rows.reduce((sum, g) => sum + g.gross_profit, 0);
        const cost = rows.reduce((sum, g) => sum + g.direct_cost, 0);
        return [
          { cells: [vendor, income, '', cost, gross, percent(income > 0 ? gross / income : null)], strong: true },
          ...rows.map((g) => gameRow(g, '   ')),
        ];
      })
    : assigned.map((g) => gameRow(g, ''));

  return [
    {
      title: 'Summary',
      head: ['Description', '% of income', 'Amount (LKR)'],
      rows: [
        total('Total Income', '', s.total_income),
        { cells: ['Less: Direct Expenses', '', s.total_direct] },
        total('Gross Profit', percent(s.gross_margin), s.gross_profit),
        { cells: ['Less: Administration Expenses', '', s.total_admin] },
        { cells: ['Less: Finance Expenses', '', s.total_finance] },
        total('Net Profit Before Tax', percent(s.net_before_tax_margin), s.net_before_tax),
        { cells: [`Less: Provision for Income Tax (${s.tax_percent_label})`, '', s.tax] },
        total('Net Profit After Tax', percent(s.net_after_tax_margin), s.net_after_tax),
      ],
    },
    {
      title: 'Income by Vendor and Game',
      head: ['Vendor / game', 'Income', 'Share %', 'Direct cost', 'Gross profit', 'Margin'],
      rows: [
        ...gameRows,
        ...s.games.filter((g) => g.game_id === null).map((g) => gameRow(g, '')),
        { cells: ['Total Income', s.total_income, '', null, null, ''], strong: true },
      ],
    },
    {
      title: 'Direct Expenses / Revenue Share',
      head: ['Description', 'Rate', 'Amount (LKR)'],
      rows: [...costs(s.direct_lines), total('Total Direct Expenses', '', s.total_direct)],
    },
    {
      title: 'Administration Expenses',
      head: ['Description', 'Rate', 'Amount (LKR)'],
      rows: [...costs(s.admin_lines), total('Total Administration Expenses', '', s.total_admin)],
    },
    {
      title: 'Finance Expenses',
      head: ['Description', 'Rate', 'Amount (LKR)'],
      rows: [...costs(s.finance_lines), total('Total Finance Expenses', '', s.total_finance)],
    },
  ];
}

function headerLines(snapshot: CarnivalSnapshot): string[] {
  const { changed } = snapshot.statement;
  return [
    `Period: ${snapshot.from_date} to ${snapshot.to_date} (Asia/Colombo)`,
    `Snapshot saved: ${formatColomboDateTime(new Date(snapshot.created_at))}`,
    ...(changed
      ? [`Figures ${changed.how === 'edited' ? 'edited by hand' : 'recalculated'}: ${formatColomboDateTime(new Date(changed.at))}`]
      : []),
    ...(snapshot.note ? [`Note: ${snapshot.note}`] : []),
  ];
}

const TITLE = 'Port City Republic - Carnival Profit & Loss';

export function buildSnapshotExcel(snapshot: CarnivalSnapshot): ArrayBuffer {
  const rows: Cell[][] = [[TITLE], ...headerLines(snapshot).map((line) => [line]), []];
  for (const section of buildSections(snapshot)) {
    rows.push([section.title], section.head, ...section.rows.map((r) => r.cells), []);
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  for (const [address, cell] of Object.entries(sheet)) {
    if (!address.startsWith('!') && cell.t === 'n') cell.z = '#,##0.00';
  }
  sheet['!cols'] = [44, 18, 18, 18, 18, 12].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Profit & Loss');
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

export function buildSnapshotPdf(snapshot: CarnivalSnapshot): ArrayBuffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 40;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  let y = 44;
  doc.setProperties({ title: TITLE });
  doc.setFont('helvetica', 'bold').setFontSize(15).text(TITLE, margin, y);
  doc.setFont('helvetica', 'normal').setFontSize(9);
  for (const line of headerLines(snapshot)) {
    for (const part of doc.splitTextToSize(line, width) as string[]) doc.text(part, margin, (y += 13));
  }
  y += 14;

  const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  for (const section of buildSections(snapshot)) {
    autoTable(doc, {
      startY: y,
      head: [
        [{ content: section.title, colSpan: section.head.length, styles: { halign: 'left', fontSize: 10 } }],
        section.head.map((content, i) => ({
          content,
          styles: { halign: i ? 'right' : 'left', fillColor: [241, 245, 249], textColor: [71, 85, 105] },
        })),
      ],
      body: section.rows.map((row) =>
        row.cells.map((cell, i) => ({
          content: typeof cell === 'number' ? money.format(cell) : (cell ?? ''),
          styles: {
            halign: i ? ('right' as const) : ('left' as const),
            fontStyle: row.strong ? ('bold' as const) : ('normal' as const),
          },
        }))
      ),
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 3.5 },
      headStyles: { fillColor: [15, 23, 42] },
      rowPageBreak: 'avoid',
      margin: { left: margin, right: margin },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 16;
  }
  return doc.output('arraybuffer');
}
````

### API routes

#### `app/api/profit-loss/auth/change-code/route.ts`

<!-- file: app/api/profit-loss/auth/change-code/route.ts -->
````ts
import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import { ChangeAccessCodeSchema } from '@/lib/profit-loss';
import {
  attachProfitLossSessionCookie,
  getOptionalAdminUserId,
  requireProfitLossAccess,
} from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:change-code:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const body = await request.json().catch(() => null);
    const validation = validateInput(ChangeAccessCodeSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? 'Invalid access code input',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const { data, error } = await supabaseServer.rpc(
      'update_profit_loss_access_code',
      {
        p_current_code: validation.data.currentCode,
        p_new_code: validation.data.newCode,
        p_updated_by: adminUserId,
      } as never
    );

    if (error) {
      throw error;
    }

    type UpdateRpcRow = {
      updated: boolean;
      reason: string | null;
    };
    const rows = data as unknown as UpdateRpcRow[] | UpdateRpcRow | null;
    const row = Array.isArray(rows) ? rows[0] : rows;

    if (!row || !row.updated) {
      return NextResponse.json(
        {
          error: row?.reason ?? 'Current access code is incorrect',
          code: ERROR_CODES.INVALID_CREDENTIALS,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'PROFIT_LOSS_ACCESS_CODE_CHANGED',
        entity_type: 'profit_loss_access_settings',
      } as never);
    } catch {
      // Non-fatal
    }

    const response = NextResponse.json(
      { success: true, message: 'Access code updated successfully.' },
      { status: HTTP_STATUS.OK }
    );
    attachProfitLossSessionCookie(response);
    return response;
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}
````

#### `app/api/profit-loss/auth/route.ts`

<!-- file: app/api/profit-loss/auth/route.ts -->
````ts
import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import { VerifyAccessCodeSchema } from '@/lib/profit-loss';
import {
  attachProfitLossSessionCookie,
  clearProfitLossSessionCookie,
  getOptionalAdminUserId,
  hasProfitLossAccess,
} from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return request.headers.get('x-real-ip') ?? 'unknown';
}

export async function GET() {
  try {
    const authenticated = await hasProfitLossAccess();
    return NextResponse.json({ authenticated }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const allowed = rateLimit(
      `profit-loss:login:${clientIp}`,
      RATE_LIMITS.LOGIN.attempts,
      RATE_LIMITS.LOGIN.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        {
          error: 'Too many failed access attempts. Please wait 15 minutes and try again.',
          code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
        },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const body = await request.json().catch(() => null);
    const validation = validateInput(VerifyAccessCodeSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: 'Access code must be a 6-digit number',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const { data, error } = await supabaseServer.rpc(
      'verify_profit_loss_access_code',
      { p_code: validation.data.code } as never
    );

    if (error) {
      throw error;
    }

    type VerifyRpcRow = {
      verified: boolean;
      locked: boolean;
      locked_until: string | null;
      failed_attempts: number;
    };
    const rows = data as unknown as VerifyRpcRow[] | VerifyRpcRow | null;
    const row = Array.isArray(rows) ? rows[0] : rows;

    if (!row || !row.verified) {
      if (row?.locked) {
        const untilStr = row.locked_until
          ? new Date(row.locked_until).toLocaleTimeString('en-LK', { timeZone: 'Asia/Colombo' })
          : '15 minutes';
        return NextResponse.json(
          {
            error: `Access temporarily locked due to repeated failed attempts. Try again after ${untilStr}.`,
            code: ERROR_CODES.ACCOUNT_LOCKED,
            locked: true,
            locked_until: row.locked_until,
          },
          { status: HTTP_STATUS.RATE_LIMITED }
        );
      }

      return NextResponse.json(
        {
          error: 'Invalid 6-digit access code.',
          code: ERROR_CODES.INVALID_CREDENTIALS,
        },
        { status: HTTP_STATUS.UNAUTHORIZED }
      );
    }

    const adminUserId = await getOptionalAdminUserId();
    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'PROFIT_LOSS_ACCESS_GRANTED',
        entity_type: 'profit_loss_access_settings',
        ip_address: clientIp,
      } as never);
    } catch {
      // Non-fatal
    }

    const response = NextResponse.json({ authenticated: true }, { status: HTTP_STATUS.OK });
    attachProfitLossSessionCookie(response);
    return response;
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false }, { status: HTTP_STATUS.OK });
  clearProfitLossSessionCookie(response);
  return response;
}
````

#### `app/api/profit-loss/carnival/expenses/[id]/route.ts`

<!-- file: app/api/profit-loss/carnival/expenses/[id]/route.ts -->
````ts
import {
  carnivalDb,
  carnivalRoute,
  ExpenseEntrySchema,
  readBody,
  readId,
  writeAudit,
} from '@/lib/carnival-pl-server';
import { NotFoundError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export const PUT = carnivalRoute<Context>('write', async ({ request, context, userId }) => {
  const id = readId((await context.params).id);
  const input = await readBody(request, ExpenseEntrySchema);
  const { data, error } = await carnivalDb
    .from('carnival_expense_entries')
    .update({ ...input, description: input.description || null })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Expense', id);
  await writeAudit(userId, 'CARNIVAL_EXPENSE_UPDATED', 'carnival_expense_entries', id, { ...input });
  return data;
});

export const DELETE = carnivalRoute<Context>('write', async ({ context, userId }) => {
  const id = readId((await context.params).id);
  const { data, error } = await carnivalDb
    .from('carnival_expense_entries')
    .delete()
    .eq('id', id)
    .select('id, category_id, period_start, period_end, amount')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Expense', id);
  await writeAudit(userId, 'CARNIVAL_EXPENSE_DELETED', 'carnival_expense_entries', id, { ...data });
  return { id };
});
````

#### `app/api/profit-loss/carnival/expenses/route.ts`

<!-- file: app/api/profit-loss/carnival/expenses/route.ts -->
````ts
import {
  carnivalDb,
  carnivalRoute,
  ExpenseEntrySchema,
  loadExpenseEntries,
  readBody,
  readRange,
  writeAudit,
} from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = carnivalRoute('read', async ({ request }) => {
  const { from, to } = readRange(request);
  return loadExpenseEntries(from, to);
});

export const POST = carnivalRoute('write', async ({ request, userId }) => {
  const input = await readBody(request, ExpenseEntrySchema);
  const { data, error } = await carnivalDb
    .from('carnival_expense_entries')
    .insert({ ...input, description: input.description || null, created_by: userId })
    .select('id')
    .single();
  if (error) throw error;
  await writeAudit(userId, 'CARNIVAL_EXPENSE_CREATED', 'carnival_expense_entries', data.id, { ...input });
  return data;
});
````

#### `app/api/profit-loss/carnival/settings/categories/[id]/route.ts`

<!-- file: app/api/profit-loss/carnival/settings/categories/[id]/route.ts -->
````ts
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
````

#### `app/api/profit-loss/carnival/settings/categories/route.ts`

<!-- file: app/api/profit-loss/carnival/settings/categories/route.ts -->
````ts
import { carnivalRoute, CategorySchema, readBody, saveCategory } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = carnivalRoute('write', async ({ request, userId }) =>
  saveCategory(null, await readBody(request, CategorySchema), userId)
);
````

#### `app/api/profit-loss/carnival/settings/games/[id]/route.ts`

<!-- file: app/api/profit-loss/carnival/settings/games/[id]/route.ts -->
````ts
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
````

#### `app/api/profit-loss/carnival/settings/games/route.ts`

<!-- file: app/api/profit-loss/carnival/settings/games/route.ts -->
````ts
import { carnivalRoute, GameSchema, readBody, saveGame } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = carnivalRoute('write', async ({ request, userId }) =>
  saveGame(null, await readBody(request, GameSchema), userId)
);
````

#### `app/api/profit-loss/carnival/settings/rates/route.ts`

<!-- file: app/api/profit-loss/carnival/settings/rates/route.ts -->
````ts
import {
  carnivalDb,
  carnivalRoute,
  readBody,
  readId,
  TaxRateSchema,
  writeAudit,
} from '@/lib/carnival-pl-server';
import { NotFoundError, ValidationError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TABLES: Record<string, string> = {
  game: 'carnival_game_rates',
  category: 'carnival_expense_category_rates',
  tax: 'carnival_tax_rates',
};

/** Saves the income tax rate. Game and category rates are saved with their own form. */
export const POST = carnivalRoute('write', async ({ request, userId }) => {
  const input = await readBody(request, TaxRateSchema);
  const { data, error } = await carnivalDb
    .from('carnival_tax_rates')
    .upsert({ ...input, created_by: userId }, { onConflict: 'effective_from' })
    .select('id')
    .single();
  if (error) throw error;
  await writeAudit(userId, 'CARNIVAL_TAX_RATE_SAVED', 'carnival_tax_rates', data.id, { ...input });
  return data;
});

/** Removes one dated percentage, for example one saved with a wrong date. */
export const DELETE = carnivalRoute('write', async ({ request, userId }) => {
  const params = new URL(request.url).searchParams;
  const table = TABLES[params.get('kind') ?? ''];
  if (!table) throw new ValidationError('Unknown rate type');
  const id = readId(params.get('id'));
  const { data, error } = await carnivalDb.from(table).delete().eq('id', id).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Rate', id);
  await writeAudit(userId, 'CARNIVAL_RATE_DELETED', table, id, data as Record<string, unknown>);
  return { id };
});
````

#### `app/api/profit-loss/carnival/settings/route.ts`

<!-- file: app/api/profit-loss/carnival/settings/route.ts -->
````ts
import { carnivalRoute, loadCarnivalSettings } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = carnivalRoute('read', () => loadCarnivalSettings());
````

#### `app/api/profit-loss/carnival/snapshots/[id]/export/route.ts`

<!-- file: app/api/profit-loss/carnival/snapshots/[id]/export/route.ts -->
````ts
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
````

#### `app/api/profit-loss/carnival/snapshots/[id]/route.ts`

<!-- file: app/api/profit-loss/carnival/snapshots/[id]/route.ts -->
````ts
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
````

#### `app/api/profit-loss/carnival/snapshots/route.ts`

<!-- file: app/api/profit-loss/carnival/snapshots/route.ts -->
````ts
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
````

#### `app/api/profit-loss/carnival/statement/route.ts`

<!-- file: app/api/profit-loss/carnival/statement/route.ts -->
````ts
import { carnivalRoute, computeCarnivalReport, readRange } from '@/lib/carnival-pl-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = carnivalRoute('read', async ({ request }) => {
  const { from, to } = readRange(request);
  return computeCarnivalReport(from, to);
});
````

#### `app/api/profit-loss/expenses/[id]/route.ts`

<!-- file: app/api/profit-loss/expenses/[id]/route.ts -->
````ts
import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { NotFoundError, toApiError, ValidationError } from '@/lib/errors';
import { BusinessExpenseSchema } from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';
import type { BusinessExpense } from '@/types/profit-loss';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireProfitLossAccess();

    const { id } = await params;
    if (!id || !UUID_REGEX.test(id)) {
      throw new ValidationError('Invalid expense ID');
    }

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:expenses:update:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const body = await request.json().catch(() => null);
    const validation = validateInput(BusinessExpenseSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? 'Invalid expense payload',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const { data, error } = await supabaseServer
      .from('business_expenses')
      .update({
        expense_name: validation.data.expense_name,
        expense_category: validation.data.expense_category,
        description: validation.data.description ?? null,
        amount: Number(validation.data.amount.toFixed(2)),
        expense_date: validation.data.expense_date,
      } as never)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new NotFoundError('Expense', id);
    }

    const updated = data as unknown as BusinessExpense;

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'BUSINESS_EXPENSE_UPDATED',
        entity_type: 'business_expenses',
        entity_id: id,
        metadata: {
          expense_name: updated.expense_name,
          expense_category: updated.expense_category,
          amount: updated.amount,
          expense_date: updated.expense_date,
        },
      } as never);
    } catch {
      // Non-fatal
    }

    return NextResponse.json(
      { data: { ...updated, amount: Number(updated.amount) } },
      { status: HTTP_STATUS.OK }
    );
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireProfitLossAccess();

    const { id } = await params;
    if (!id || !UUID_REGEX.test(id)) {
      throw new ValidationError('Invalid expense ID');
    }

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:expenses:delete:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const { data, error } = await supabaseServer
      .from('business_expenses')
      .delete()
      .eq('id', id)
      .select('id, expense_name')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new NotFoundError('Expense', id);
    }

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'BUSINESS_EXPENSE_DELETED',
        entity_type: 'business_expenses',
        entity_id: id,
      } as never);
    } catch {
      // Non-fatal
    }

    return NextResponse.json({ success: true, id }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}
````

#### `app/api/profit-loss/expenses/route.ts`

<!-- file: app/api/profit-loss/expenses/route.ts -->
````ts
import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import { BusinessExpenseSchema } from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';
import type { BusinessExpense } from '@/types/profit-loss';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:expenses:read:${adminUserId ?? 'session'}`,
      RATE_LIMITS.READ_OPERATIONS.attempts,
      RATE_LIMITS.READ_OPERATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const { searchParams } = new URL(request.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const category = searchParams.get('category');

    let query = supabaseServer
      .from('business_expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      query = query.gte('expense_date', from);
    }

    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      query = query.lte('expense_date', to);
    }

    if (category && category !== 'ALL') {
      query = query.eq('expense_category', category);
    }

    const { data, error } = await query;
    if (error) throw error;

    const items = ((data ?? []) as unknown as BusinessExpense[]).map((item) => ({
      ...item,
      amount: Number(item.amount),
    }));

    return NextResponse.json({ data: items }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}

export async function POST(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:expenses:create:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const body = await request.json().catch(() => null);
    const validation = validateInput(BusinessExpenseSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? 'Invalid expense payload',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const { data, error } = await supabaseServer
      .from('business_expenses')
      .insert({
        expense_name: validation.data.expense_name,
        expense_category: validation.data.expense_category,
        description: validation.data.description ?? null,
        amount: Number(validation.data.amount.toFixed(2)),
        expense_date: validation.data.expense_date,
        created_by: adminUserId,
      } as never)
      .select('*')
      .single();

    if (error || !data) {
      throw error ?? new Error('Failed to create expense');
    }

    const created = data as unknown as BusinessExpense;

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'BUSINESS_EXPENSE_CREATED',
        entity_type: 'business_expenses',
        entity_id: created.id,
        metadata: {
          expense_name: created.expense_name,
          expense_category: created.expense_category,
          amount: created.amount,
          expense_date: created.expense_date,
        },
      } as never);
    } catch {
      // Non-fatal
    }

    return NextResponse.json(
      { data: { ...created, amount: Number(created.amount) } },
      { status: HTTP_STATUS.CREATED }
    );
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}
````

#### `app/api/profit-loss/export/route.ts`

<!-- file: app/api/profit-loss/export/route.ts -->
````ts
import { NextResponse } from 'next/server';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { formatColomboDateTime } from '@/lib/dateUtils';
import { toApiError, ValidationError } from '@/lib/errors';
import {
  buildReportFilename,
  createExcelBufferSheets,
  type ExportRow,
  type ExportSheet,
} from '@/lib/export-helpers';
import { computeProfitLossSummary } from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import type { ProfitLossSummary } from '@/types/profit-loss';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function formatLkr(amount: number): string {
  return `LKR ${new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function buildProfitLossExcel(summary: ProfitLossSummary): ArrayBuffer {
  const summaryRows: ExportRow[] = [
    { Metric: 'Report Period From', Amount_LKR: summary.from_date },
    { Metric: 'Report Period To', Amount_LKR: summary.to_date },
    { Metric: 'Total Cash Sales (LKR)', Amount_LKR: summary.revenue.cash_sales },
    { Metric: 'Total Card Sales (LKR)', Amount_LKR: summary.revenue.card_sales },
    { Metric: 'Total POS Revenue (LKR)', Amount_LKR: summary.profit.total_pos_revenue },
    { Metric: 'Less: Total Vendor Payments (LKR)', Amount_LKR: summary.profit.total_vendor_payments },
    { Metric: 'Gross Profit Before Expenses (LKR)', Amount_LKR: summary.profit.gross_profit_before_expenses },
    { Metric: 'Less: Total Other Expenses (LKR)', Amount_LKR: summary.profit.total_other_expenses },
    { Metric: 'Net Profit After Expenses (LKR)', Amount_LKR: summary.profit.net_profit_after_expenses },
  ];

  const vendorRows: ExportRow[] = summary.vendor_payments.vendors.map((v) => ({
    Vendor: v.vendor_name,
    Email: v.vendor_email,
    Transactions: v.transaction_count,
    Total_Sales_LKR: v.total_sales,
    Commission_Rate: v.effective_commission_label,
    Amount_Payable_LKR: v.commission_payable,
    Missing_Rate_Warning: v.has_missing_rate ? 'YES' : 'NO',
  }));

  const expenseRows: ExportRow[] = summary.expenses.items.map((e) => ({
    Expense_Date: e.expense_date,
    Expense_Name: e.expense_name,
    Category: e.expense_category,
    Description: e.description ?? '',
    Amount_LKR: e.amount,
  }));

  const sheets: ExportSheet[] = [
    { name: 'Profit & Loss Summary', rows: summaryRows },
    { name: 'Vendor Commissions', rows: vendorRows },
    { name: 'Other Expenses', rows: expenseRows },
  ];

  return createExcelBufferSheets(sheets);
}

function buildProfitLossPdf(summary: ProfitLossSummary): ArrayBuffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 40;
  let y = 44;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Port City Republic - Profit & Loss Statement', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(80, 80, 80);
  doc.text(`Period: ${summary.from_date} to ${summary.to_date} (Asia/Colombo)`, margin, y);
  y += 14;
  doc.text(`Generated: ${formatColomboDateTime(new Date())}`, margin, y);
  doc.setTextColor(20, 20, 20);
  y += 20;

  // 1. Revenue & Profit Summary
  autoTable(doc, {
    startY: y,
    head: [['Profit & Loss Summary', 'Amount']],
    body: [
      ['Total Cash Sales', formatLkr(summary.revenue.cash_sales)],
      ['Total Card Sales', formatLkr(summary.revenue.card_sales)],
      ['Total POS Revenue', formatLkr(summary.profit.total_pos_revenue)],
      ['Less: Total Vendor Payments', formatLkr(summary.profit.total_vendor_payments)],
      ['Gross Profit Before Expenses', formatLkr(summary.profit.gross_profit_before_expenses)],
      ['Less: Total Other Expenses', formatLkr(summary.profit.total_other_expenses)],
      ['Net Profit After Expenses', formatLkr(summary.profit.net_profit_after_expenses)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: { 1: { halign: 'right' } },
    margin: { left: margin, right: margin },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 22;

  // 2. Vendor Payments
  autoTable(doc, {
    startY: y,
    head: [['Vendor', 'Total Sales', 'Commission %', 'Amount Payable']],
    body:
      summary.vendor_payments.vendors.length > 0
        ? [
            ...summary.vendor_payments.vendors.map((v) => [
              v.vendor_name + (v.has_missing_rate ? ' *' : ''),
              formatLkr(v.total_sales),
              v.effective_commission_label,
              formatLkr(v.commission_payable),
            ]),
            ['Total Vendor Payments', '', '', formatLkr(summary.vendor_payments.total_vendor_payments)],
          ]
        : [['No vendors found', '-', '-', formatLkr(0)]],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
    margin: { left: margin, right: margin },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 22;

  // 3. Other Expenses
  autoTable(doc, {
    startY: y,
    head: [['Date', 'Category', 'Expense', 'Description', 'Amount']],
    body:
      summary.expenses.items.length > 0
        ? [
            ...summary.expenses.items.map((e) => [
              e.expense_date,
              e.expense_category,
              e.expense_name,
              e.description ?? '',
              formatLkr(e.amount),
            ]),
            ['Total Other Expenses', '', '', '', formatLkr(summary.expenses.total_other_expenses)],
          ]
        : [['No expenses recorded for this period', '', '', '', formatLkr(0)]],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: { 4: { halign: 'right' } },
    margin: { left: margin, right: margin },
  });

  return doc.output('arraybuffer');
}

export async function GET(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:export:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format')?.toLowerCase();
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    if (format !== 'xlsx' && format !== 'pdf') {
      throw new ValidationError('Invalid export format. Expected xlsx or pdf.');
    }

    const summary = await computeProfitLossSummary(from, to);

    if (format === 'xlsx') {
      const buffer = buildProfitLossExcel(summary);
      const filename = buildReportFilename(`profit-loss-${summary.from_date}-to-${summary.to_date}`, 'xlsx');
      return new Response(buffer, {
        status: HTTP_STATUS.OK,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const pdfBuffer = buildProfitLossPdf(summary);
    const filename = buildReportFilename(`profit-loss-${summary.from_date}-to-${summary.to_date}`, 'pdf');
    return new Response(pdfBuffer, {
      status: HTTP_STATUS.OK,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}
````

#### `app/api/profit-loss/summary/route.ts`

<!-- file: app/api/profit-loss/summary/route.ts -->
````ts
import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import { computeProfitLossSummary } from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:summary:${adminUserId ?? 'session'}`,
      RATE_LIMITS.READ_OPERATIONS.attempts,
      RATE_LIMITS.READ_OPERATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const { searchParams } = new URL(request.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const summary = await computeProfitLossSummary(from, to);

    return NextResponse.json({ data: summary }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code, details: apiError.details },
      { status: apiError.statusCode }
    );
  }
}
````

#### `app/api/profit-loss/vendors/route.ts`

<!-- file: app/api/profit-loss/vendors/route.ts -->
````ts
import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import {
  listVendorsWithRates,
  setVendorCommissionRate,
  VendorCommissionUpdateSchema,
} from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:vendors:read:${adminUserId ?? 'session'}`,
      RATE_LIMITS.READ_OPERATIONS.attempts,
      RATE_LIMITS.READ_OPERATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const vendors = await listVendorsWithRates();
    return NextResponse.json({ data: vendors }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}

export async function POST(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:vendors:write:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const body = await request.json().catch(() => null);
    const validation = validateInput(VendorCommissionUpdateSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? 'Invalid vendor commission payload',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const saved = await setVendorCommissionRate({
      vendorId: validation.data.vendor_id,
      commissionPercentage: validation.data.commission_percentage,
      effectiveFromDate: validation.data.effective_from,
      notes: validation.data.notes,
      createdBy: adminUserId,
    });

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'VENDOR_COMMISSION_UPDATED',
        entity_type: 'vendor_commission_rates',
        entity_id: saved.id,
        metadata: {
          vendor_id: saved.vendor_id,
          commission_percentage: saved.commission_percentage,
          effective_from: saved.effective_from,
        },
      } as never);
    } catch {
      // Non-fatal
    }

    return NextResponse.json({ data: saved }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code, details: apiError.details },
      { status: apiError.statusCode }
    );
  }
}
````

### Pages

#### `app/profit-loss/(carnival)/carnival/page.tsx`

<!-- file: app/profit-loss/(carnival)/carnival/page.tsx -->
````tsx
import { monthRange, isIsoDate } from '@/lib/carnival-pl';
import { formatColomboDate } from '@/lib/dateUtils';
import StatementView from '@/components/profit-loss/StatementView';

export default async function CarnivalStatementPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { from, to } = await searchParams;
  const today = formatColomboDate(new Date(), 'yyyy-MM-dd');
  const initialPeriod =
    isIsoDate(from) && isIsoDate(to) && from <= to
      ? { from, to }
      : { from: monthRange(today.slice(0, 7)).from, to: today };

  return <StatementView key={`${initialPeriod.from}:${initialPeriod.to}`} initialPeriod={initialPeriod} />;
}
````

#### `app/profit-loss/(carnival)/carnival/snapshots/[id]/page.tsx`

<!-- file: app/profit-loss/(carnival)/carnival/snapshots/[id]/page.tsx -->
````tsx
import SnapshotView from '@/components/profit-loss/SnapshotView';

export default async function CarnivalSnapshotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SnapshotView key={id} id={id} />;
}
````

#### `app/profit-loss/(carnival)/layout.tsx`

<!-- file: app/profit-loss/(carnival)/layout.tsx -->
````tsx
import AccessGate from '@/components/profit-loss/AccessGate';
import SectionNav from '@/components/profit-loss/SectionNav';

/** Same frame as the /profit-loss overview page. */
export default function CarnivalProfitLossLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <AccessGate>
          <SectionNav />
          {children}
        </AccessGate>
      </div>
    </main>
  );
}
````

#### `app/profit-loss/(carnival)/settings/page.tsx`

<!-- file: app/profit-loss/(carnival)/settings/page.tsx -->
````tsx
import SettingsView from '@/components/profit-loss/SettingsView';

export default function CarnivalSettingsPage() {
  return <SettingsView />;
}
````

#### `app/profit-loss/page.tsx`

<!-- file: app/profit-loss/page.tsx -->
````tsx
import { redirect } from 'next/navigation';

// Overview is hidden for now. Its code is kept in components/profit-loss/OverviewPage.tsx.
// To show it again: export that component here, and add its tab back in SectionNav.tsx.
export default function ProfitLossPage() {
  redirect('/profit-loss/carnival');
}
````

### Components

#### `components/profit-loss/AccessGate.tsx`

<!-- file: components/profit-loss/AccessGate.tsx -->
````tsx
'use client';

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';

import { Button } from '@/components/ui/button';

import { inputClass, LOCKED_EVENT, NoticeBox } from './shared';

/** Asks for the same 6-digit access code as the P&L overview page. The API checks it too. */
export default function AccessGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/profit-loss/auth', { cache: 'no-store' })
      .then((res) => res.json())
      .then(
        (data: { authenticated?: boolean }) => active && setState(data.authenticated ? 'open' : 'locked'),
        () => active && setState('locked')
      );
    const lock = () => setState('locked');
    window.addEventListener(LOCKED_EVENT, lock);
    return () => {
      active = false;
      window.removeEventListener(LOCKED_EVENT, lock);
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsVerifying(true);
    try {
      const res = await fetch('/api/profit-loss/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const payload = (await res.json()) as { authenticated?: boolean; error?: string };
      if (!res.ok || !payload.authenticated) {
        setError(payload.error ?? 'Invalid access code');
        return;
      }
      setCode('');
      setState('open');
    } catch {
      setError('Unable to verify access code. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  }

  if (state === 'open') return children;

  if (state === 'checking') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-8 py-6 text-sm text-slate-600 shadow-sm">
        Checking Profit &amp; Loss access session...
      </div>
    );
  }

  return (
    <div className="mx-auto mt-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
        <Lock className="h-6 w-6" />
      </div>
      <h1 className="mt-4 text-center text-xl font-bold text-slate-900">Profit &amp; Loss Access</h1>
      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
        <label className="block">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">6-Digit Access Code</span>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className={`${inputClass} mt-1.5 text-center text-2xl tracking-[0.5em]`}
          />
        </label>
        <NoticeBox notice={error ? { kind: 'error', text: error } : null} />
        <Button type="submit" className="w-full" disabled={isVerifying || code.length !== 6}>
          {isVerifying ? 'Verifying...' : 'Unlock Profit & Loss'}
        </Button>
      </form>
    </div>
  );
}
````

#### `components/profit-loss/ExpenseEntries.tsx`

<!-- file: components/profit-loss/ExpenseEntries.tsx -->
````tsx
'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { monthRange } from '@/lib/carnival-pl';
import type { CarnivalExpenseEntry, CarnivalSettings } from '@/types/carnival-pl';

import type { Period } from './PeriodPicker';
import {
  callApi,
  Card,
  Field,
  formatAmount,
  inputClass,
  type Notice,
  NoticeBox,
  num,
  parseAmount,
  sendJson,
  td,
  th,
  toNotice,
  useCarnivalData,
} from './shared';

const GROUPS = [
  { value: 'direct', label: 'Direct' },
  { value: 'admin', label: 'Administration' },
  { value: 'finance', label: 'Finance' },
] as const;

/** With a category, only that category's amounts are shown and entered. */
export default function ExpenseEntries({
  period,
  category,
  onSaved,
}: {
  period: Period;
  category?: { id: string; name: string };
  onSaved: () => void;
}) {
  const settings = useCarnivalData<CarnivalSettings>('settings');
  const entries = useCarnivalData<CarnivalExpenseEntry[]>(`expenses?from=${period.from}&to=${period.to}`);

  // For one category the dates are those of the statement, so it shows exactly the amount typed.
  const dates = category ? period : monthRange(period.from.slice(0, 7));
  const blank = {
    category_id: category?.id ?? '',
    amount: '',
    period_start: dates.from,
    period_end: dates.to,
    description: '',
  };
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [isBusy, setIsBusy] = useState(false);

  const categories = settings.data?.categories ?? [];
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? category?.name ?? '-';
  const rows = (entries.data ?? []).filter((entry) => !category || entry.category_id === category.id);

  async function run(action: () => Promise<unknown>, message: string) {
    setIsBusy(true);
    setNotice(null);
    try {
      await action();
      setNotice({ kind: 'success', text: message });
      entries.reload();
      onSaved();
      return true;
    } catch (error) {
      setNotice(toNotice(error));
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    // Checked here, not by the browser: Safari can refuse a form without a clear message.
    const fail = (text: string) => setNotice({ kind: 'error', text });
    const amount = parseAmount(form.amount);
    if (!form.category_id) return fail('Choose a category.');
    if (amount === null) return fail('Type the amount as a number, for example 25000 or 25,000.50.');
    if (amount === 0) return fail('The amount cannot be 0. To remove an expense, use Delete.');
    if (!form.period_start || !form.period_end) return fail('Choose both dates.');
    if (form.period_end < form.period_start) return fail('The To date cannot be before the From date.');

    const body = { ...form, amount, description: form.description.trim() || null };
    const saved = await run(
      () => (editingId ? sendJson(`expenses/${editingId}`, 'PUT', body) : sendJson('expenses', 'POST', body)),
      `${nameOf(form.category_id)}: LKR ${formatAmount(body.amount)} saved.`
    );
    if (saved) {
      setEditingId(null);
      // Keep the dates, so a month's bills can be entered one after another.
      setForm({ ...form, category_id: blank.category_id, amount: '', description: '' });
    }
  }

  async function handleDelete(entry: CarnivalExpenseEntry) {
    if (!window.confirm(`Delete ${nameOf(entry.category_id)}, LKR ${formatAmount(entry.amount)}? This cannot be undone.`)) return;
    if (await run(() => callApi(`expenses/${entry.id}`, { method: 'DELETE' }), 'Expense deleted.')) {
      if (editingId === entry.id) {
        setEditingId(null);
        setForm(blank);
      }
    }
  }

  return (
    <>
      <Card
        title={editingId ? 'Edit Expense' : 'Add Expense'}
        description={
          category
            ? 'The amount is spread evenly over these dates. If you choose dates outside the statement, it shows only the part inside.'
            : 'For a monthly bill choose the whole month: it is spread evenly over the days. For a one-day cost use the same date twice.'
        }
      >
        <form noValidate onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className={`grid grid-cols-1 gap-3 ${category ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'}`}>
            {category ? null : (
              <Field label="Category">
                <select
                  required
                  className={inputClass}
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                >
                  <option value="">Choose...</option>
                  {GROUPS.map((group) => (
                    <optgroup key={group.value} label={group.label}>
                      {categories
                        .filter(
                          (c) =>
                            c.expense_group === group.value &&
                            (c.id === form.category_id || !c.disabled_from || c.disabled_from > form.period_start)
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                            {c.calc_method === 'manual' ? '' : ' (automatic; adds to it)'}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Amount (LKR)">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="25,000.00"
                autoFocus={Boolean(category)}
                className={inputClass}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <Field label="From date">
              <input
                type="date"
                required
                className={inputClass}
                value={form.period_start}
                onChange={(e) => setForm({ ...form, period_start: e.target.value })}
              />
            </Field>
            <Field label="To date">
              <input
                type="date"
                required
                min={form.period_start}
                className={inputClass}
                value={form.period_end}
                onChange={(e) => setForm({ ...form, period_end: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Description (optional)">
            <input
              className={inputClass}
              maxLength={300}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <NoticeBox notice={notice ?? (settings.error ? { kind: 'error', text: settings.error } : null)} />
          <div className="flex gap-2">
            <Button type="submit" disabled={isBusy}>
              {isBusy ? 'Saving...' : editingId ? 'Save changes' : 'Add expense'}
            </Button>
            {editingId ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditingId(null);
                  setForm(blank);
                }}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </Card>

      <Card title="Expenses in This Period" description={`Entries that touch ${period.from} to ${period.to}. Amounts are for the full entry.`}>
        {entries.error ? <NoticeBox notice={{ kind: 'error', text: entries.error }} /> : null}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className={th}>Category</th>
                <th className={th}>Dates</th>
                <th className={th}>Description</th>
                <th className={`${th} text-right`}>Amount</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((entry) => (
                <tr key={entry.id}>
                  <td className={`${td} font-medium text-slate-900`}>{nameOf(entry.category_id)}</td>
                  <td className={`${td} whitespace-nowrap text-slate-600`}>
                    {entry.period_start === entry.period_end
                      ? entry.period_start
                      : `${entry.period_start} to ${entry.period_end}`}
                  </td>
                  <td className={`${td} text-slate-600`}>{entry.description ?? '-'}</td>
                  <td className={`${td} ${num}`}>{formatAmount(entry.amount)}</td>
                  <td className="py-2 text-right whitespace-nowrap">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => {
                        setEditingId(entry.id);
                        setNotice(null);
                        setForm({
                          category_id: entry.category_id,
                          amount: String(entry.amount),
                          period_start: entry.period_start,
                          period_end: entry.period_end,
                          description: entry.description ?? '',
                        });
                      }}
                    >
                      Edit
                    </Button>{' '}
                    <Button type="button" size="sm" variant="destructive" disabled={isBusy} onClick={() => void handleDelete(entry)}>
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
              {entries.data && rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No expenses entered for this period.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
````

#### `components/profit-loss/OverviewPage.tsx`

<!-- file: components/profit-loss/OverviewPage.tsx -->
````tsx
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

import SectionNav from '@/components/profit-loss/SectionNav';
import { Button } from '@/components/ui/button';
import { TIMEZONE_COLOMBO } from '@/lib/constants';
import {
  EXPENSE_CATEGORIES,
  type BusinessExpense,
  type ProfitLossSummary,
  type VendorFinancialSummary,
} from '@/types/profit-loss';

function getColomboToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_COLOMBO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatLkr(amount: number): string {
  const formatted = new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  return amount < 0 ? `-LKR ${formatted}` : `LKR ${formatted}`;
}

function formatColomboDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-LK', {
    timeZone: TIMEZONE_COLOMBO,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function parseFilenameFromDisposition(disposition: string | null): string | null {
  if (!disposition) return null;
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return match?.[1] ?? null;
}

export default function ProfitLossPage() {
  const todayStr = useMemo(() => getColomboToday(), []);

  // Auth state
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  // Dashboard filters & data
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [appliedFrom, setAppliedFrom] = useState(todayStr);
  const [appliedTo, setAppliedTo] = useState(todayStr);
  const [summary, setSummary] = useState<ProfitLossSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Change access code modal
  const [showChangeCodeModal, setShowChangeCodeModal] = useState(false);
  const [currentCodeInput, setCurrentCodeInput] = useState('');
  const [newCodeInput, setNewCodeInput] = useState('');
  const [confirmCodeInput, setConfirmCodeInput] = useState('');
  const [changeCodeError, setChangeCodeError] = useState<string | null>(null);
  const [isChangingCode, setIsChangingCode] = useState(false);

  // Vendor commission edit modal
  const [editingVendor, setEditingVendor] = useState<VendorFinancialSummary | null>(null);
  const [vendorPctInput, setVendorPctInput] = useState('');
  const [vendorEffectiveDate, setVendorEffectiveDate] = useState(todayStr);
  const [vendorNotesInput, setVendorNotesInput] = useState('');
  const [vendorModalError, setVendorModalError] = useState<string | null>(null);
  const [isSavingVendor, setIsSavingVendor] = useState(false);

  // Expense form modal & filters
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<BusinessExpense | null>(null);
  const [expenseName, setExpenseName] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayStr);
  const [expenseModalError, setExpenseModalError] = useState<string | null>(null);
  const [isSavingExpense, setIsSavingExpense] = useState(false);

  // Expense table filters & delete confirmation
  const [expenseFilterCategory, setExpenseFilterCategory] = useState<string>('ALL');
  const [expenseFilterDate, setExpenseFilterDate] = useState<string>('');
  const [deletingExpense, setDeletingExpense] = useState<BusinessExpense | null>(null);
  const [isDeletingExpense, setIsDeletingExpense] = useState(false);

  const loadSummary = useCallback(async (from: string, to: string) => {
    setIsLoadingSummary(true);
    setDashboardError(null);

    try {
      const params = new URLSearchParams({ from, to });
      const response = await fetch(`/api/profit-loss/summary?${params.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });

      if (response.status === 401) {
        setIsAuthenticated(false);
        setSummary(null);
        return;
      }

      const payload = (await response.json()) as { data?: ProfitLossSummary; error?: string };
      if (!response.ok || !payload.data) {
        setDashboardError(payload.error ?? 'Failed to load Profit & Loss report');
        return;
      }

      setSummary(payload.data);
    } catch {
      setDashboardError('Unable to load Profit & Loss report. Please try again.');
    } finally {
      setIsLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const res = await fetch('/api/profit-loss/auth', { cache: 'no-store' });
        const data = (await res.json()) as { authenticated?: boolean };
        if (!active) return;
        const authed = Boolean(data.authenticated);
        setIsAuthenticated(authed);
        if (authed) {
          void loadSummary(appliedFrom, appliedTo);
        }
      } catch {
        if (active) setIsAuthenticated(false);
      } finally {
        if (active) setCheckingAuth(false);
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, [appliedFrom, appliedTo, loadSummary]);

  async function handleVerifyAccessCode(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setIsVerifying(true);

    try {
      const res = await fetch('/api/profit-loss/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: accessCode }),
      });

      const payload = (await res.json()) as { authenticated?: boolean; error?: string };
      if (!res.ok || !payload.authenticated) {
        setAuthError(payload.error ?? 'Invalid access code');
        return;
      }

      setAccessCode('');
      setIsAuthenticated(true);
      await loadSummary(appliedFrom, appliedTo);
    } catch {
      setAuthError('Unable to verify access code. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  }

  async function handleLockSession() {
    await fetch('/api/profit-loss/auth', { method: 'DELETE' });
    setIsAuthenticated(false);
    setSummary(null);
    setSuccessMessage(null);
  }

  async function handleGenerateReport(e: React.FormEvent) {
    e.preventDefault();
    setSuccessMessage(null);
    setAppliedFrom(fromDate);
    setAppliedTo(toDate);
    await loadSummary(fromDate, toDate);
  }

  async function handleResetFilters() {
    setSuccessMessage(null);
    setFromDate(todayStr);
    setToDate(todayStr);
    setAppliedFrom(todayStr);
    setAppliedTo(todayStr);
    setExpenseFilterCategory('ALL');
    setExpenseFilterDate('');
    await loadSummary(todayStr, todayStr);
  }

  async function handleChangeAccessCode(e: React.FormEvent) {
    e.preventDefault();
    setChangeCodeError(null);
    setIsChangingCode(true);

    try {
      const res = await fetch('/api/profit-loss/auth/change-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentCode: currentCodeInput,
          newCode: newCodeInput,
          confirmNewCode: confirmCodeInput,
        }),
      });

      const payload = (await res.json()) as { success?: boolean; error?: string; message?: string };
      if (!res.ok || !payload.success) {
        setChangeCodeError(payload.error ?? 'Failed to update access code');
        return;
      }

      setShowChangeCodeModal(false);
      setCurrentCodeInput('');
      setNewCodeInput('');
      setConfirmCodeInput('');
      setSuccessMessage(payload.message ?? 'Access code updated successfully.');
    } catch {
      setChangeCodeError('Unable to update access code.');
    } finally {
      setIsChangingCode(false);
    }
  }

  function openEditVendorModal(vendor: VendorFinancialSummary) {
    setEditingVendor(vendor);
    setVendorPctInput(
      vendor.current_commission_percentage !== null ? String(vendor.current_commission_percentage) : ''
    );
    setVendorEffectiveDate(todayStr);
    setVendorNotesInput('');
    setVendorModalError(null);
  }

  async function handleSaveVendorRate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingVendor) return;

    const pct = Number(vendorPctInput);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setVendorModalError('Enter a valid percentage between 0 and 100.');
      return;
    }

    setIsSavingVendor(true);
    setVendorModalError(null);

    try {
      const res = await fetch('/api/profit-loss/vendors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendor_id: editingVendor.vendor_id,
          commission_percentage: pct,
          effective_from: vendorEffectiveDate,
          notes: vendorNotesInput.trim() || undefined,
        }),
      });

      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setVendorModalError(payload.error ?? 'Failed to save commission percentage');
        return;
      }

      const vendorName = editingVendor.vendor_name;
      setEditingVendor(null);
      setSuccessMessage(`Commission percentage updated for ${vendorName} (${pct}%).`);
      await loadSummary(appliedFrom, appliedTo);
    } catch {
      setVendorModalError('Failed to save commission percentage.');
    } finally {
      setIsSavingVendor(false);
    }
  }

  function openAddExpenseModal() {
    setEditingExpense(null);
    setExpenseName('');
    setExpenseCategory(EXPENSE_CATEGORIES[0]);
    setExpenseDescription('');
    setExpenseAmount('');
    setExpenseDate(appliedTo || todayStr);
    setExpenseModalError(null);
    setShowExpenseModal(true);
  }

  function openEditExpenseModal(expense: BusinessExpense) {
    setEditingExpense(expense);
    setExpenseName(expense.expense_name);
    setExpenseCategory(expense.expense_category);
    setExpenseDescription(expense.description ?? '');
    setExpenseAmount(String(expense.amount));
    setExpenseDate(expense.expense_date);
    setExpenseModalError(null);
    setShowExpenseModal(true);
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(expenseAmount);
    if (!Number.isFinite(amt) || amt < 0) {
      setExpenseModalError('Enter a valid non-negative LKR amount.');
      return;
    }

    setIsSavingExpense(true);
    setExpenseModalError(null);

    try {
      const url = editingExpense
        ? `/api/profit-loss/expenses/${editingExpense.id}`
        : '/api/profit-loss/expenses';
      const method = editingExpense ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expense_name: expenseName.trim(),
          expense_category: expenseCategory,
          description: expenseDescription.trim() || null,
          amount: amt,
          expense_date: expenseDate,
        }),
      });

      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setExpenseModalError(payload.error ?? 'Failed to save expense');
        return;
      }

      setShowExpenseModal(false);
      setSuccessMessage(editingExpense ? 'Expense updated successfully.' : 'Expense added successfully.');
      await loadSummary(appliedFrom, appliedTo);
    } catch {
      setExpenseModalError('Failed to save expense.');
    } finally {
      setIsSavingExpense(false);
    }
  }

  async function handleConfirmDeleteExpense() {
    if (!deletingExpense) return;
    setIsDeletingExpense(true);

    try {
      const res = await fetch(`/api/profit-loss/expenses/${deletingExpense.id}`, {
        method: 'DELETE',
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setDashboardError(payload.error ?? 'Failed to delete expense');
      } else {
        setSuccessMessage(`Deleted expense "${deletingExpense.expense_name}".`);
        await loadSummary(appliedFrom, appliedTo);
      }
    } catch {
      setDashboardError('Failed to delete expense.');
    } finally {
      setIsDeletingExpense(false);
      setDeletingExpense(null);
    }
  }

  async function handleExport(format: 'xlsx' | 'pdf') {
    setIsExporting(true);
    setDashboardError(null);

    try {
      const params = new URLSearchParams({
        from: appliedFrom,
        to: appliedTo,
        format,
      });
      const res = await fetch(`/api/profit-loss/export?${params.toString()}`, {
        method: 'GET',
      });

      if (res.status === 401) {
        setIsAuthenticated(false);
        return;
      }

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setDashboardError(err.error ?? 'Failed to export report');
        return;
      }

      const blob = await res.blob();
      const filename =
        parseFilenameFromDisposition(res.headers.get('content-disposition')) ??
        `profit-loss-${appliedFrom}-to-${appliedTo}.${format}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setDashboardError('Failed to generate export file.');
    } finally {
      setIsExporting(false);
    }
  }

  const filteredExpenses = useMemo(() => {
    const items = summary?.expenses.items ?? [];
    return items.filter((item) => {
      if (expenseFilterCategory !== 'ALL' && item.expense_category !== expenseFilterCategory) {
        return false;
      }
      if (expenseFilterDate && item.expense_date !== expenseFilterDate) {
        return false;
      }
      return true;
    });
  }, [expenseFilterCategory, expenseFilterDate, summary]);

  // Loading state while checking session
  if (checkingAuth) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-8 py-6 text-sm text-slate-600 shadow-sm">
          Checking Profit &amp; Loss access session...
        </div>
      </main>
    );
  }

  // Dedicated 6-Digit Access Code Login Screen
  if (!isAuthenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-center text-xl font-bold text-slate-900">
            Profit &amp; Loss Access
          </h1>
          <p className="mt-1 text-center text-sm text-slate-500">
            Enter the 6-digit access code to view financial reports, vendor commissions, and
            expenses.
          </p>

          <form onSubmit={(e) => void handleVerifyAccessCode(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="pl-access-code"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                6-Digit Access Code
              </label>
              <input
                id="pl-access-code"
                type="password"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoFocus
                required
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            {authError ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            ) : null}

            <Button
              type="submit"
              className="w-full"
              disabled={isVerifying || accessCode.length !== 6}
            >
              {isVerifying ? 'Verifying...' : 'Unlock Profit & Loss'}
            </Button>
          </form>
          <div className="mt-4 text-center">
            <Link href="/admin" className="text-xs font-medium text-slate-500 hover:text-slate-900">
              ← Back to Admin Panel
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const profit = summary?.profit;
  const grossPositive = (profit?.gross_profit_before_expenses ?? 0) >= 0;
  const netPositive = (profit?.net_profit_after_expenses ?? 0) >= 0;

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionNav />

      {/* Header & Top Actions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-600">
              Financial Management
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Profit &amp; Loss Management</h1>
            <p className="mt-1 text-sm text-slate-600">
              Real-time POS revenue, historical vendor commissions, business expenses, and net
              profit in LKR (Asia/Colombo).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleExport('xlsx')}
              disabled={isExporting || isLoadingSummary}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
              Export Excel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleExport('pdf')}
              disabled={isExporting || isLoadingSummary}
            >
              <Download className="mr-2 h-4 w-4 text-red-600" />
              Export PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setChangeCodeError(null);
                setShowChangeCodeModal(true);
              }}
            >
              <KeyRound className="mr-2 h-4 w-4" />
              Change Access Code
            </Button>
            <Button type="button" variant="outline" onClick={() => void handleLockSession()}>
              <Lock className="mr-2 h-4 w-4" />
              Lock
            </Button>
          </div>
        </div>

        {/* Date Filter Bar */}
        <form
          onSubmit={(e) => void handleGenerateReport(e)}
          className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex gap-2 lg:col-span-2">
            <Button type="submit" disabled={isLoadingSummary} className="flex-1 sm:flex-none">
              <RefreshCw className={`mr-2 h-4 w-4 ${isLoadingSummary ? 'animate-spin' : ''}`} />
              {isLoadingSummary ? 'Calculating...' : 'Generate Report'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleResetFilters()}
              disabled={isLoadingSummary}
            >
              Reset Filters
            </Button>
          </div>
        </form>

        {dashboardError ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{dashboardError}</span>
          </div>
        ) : null}

        {successMessage ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        ) : null}
      </section>

      {/* 5 KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total POS Revenue
          </p>
          <p className="mt-2 text-xl font-bold text-slate-900">
            {summary ? formatLkr(summary.profit.total_pos_revenue) : '-'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary ? `${summary.revenue.eligible_transaction_count} eligible tickets` : 'Loading'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Vendor Payments
          </p>
          <p className="mt-2 text-xl font-bold text-amber-700">
            {summary ? formatLkr(summary.profit.total_vendor_payments) : '-'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Calculated vendor commissions</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Other Expenses
          </p>
          <p className="mt-2 text-xl font-bold text-rose-700">
            {summary ? formatLkr(summary.profit.total_other_expenses) : '-'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary ? `${summary.expenses.items.length} expense item(s)` : 'Loading'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Gross Profit Before Expenses
          </p>
          <p
            className={`mt-2 flex items-center gap-1.5 text-xl font-bold ${
              grossPositive ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {grossPositive ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
            <span>{summary ? formatLkr(summary.profit.gross_profit_before_expenses) : '-'}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Revenue − Vendor Payments</p>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-sm ${
            netPositive ? 'border-emerald-200 bg-emerald-50/60' : 'border-red-200 bg-red-50/60'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Net Profit After Expenses
          </p>
          <p
            className={`mt-2 flex items-center gap-1.5 text-xl font-bold ${
              netPositive ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {netPositive ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
            <span>{summary ? formatLkr(summary.profit.net_profit_after_expenses) : '-'}</span>
          </p>
          <p className="mt-1 text-xs text-slate-600">Gross Profit − Other Expenses</p>
        </div>
      </section>

      {/* Vendor Commission Management */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Vendor Commission Management</h2>
            <p className="text-xs text-slate-500">
              Independent per-vendor commission percentages with historical effective-date tracking.
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase text-slate-500">Total Vendor Payable</p>
            <p className="text-base font-bold text-slate-900">
              {summary ? formatLkr(summary.vendor_payments.total_vendor_payments) : '-'}
            </p>
          </div>
        </div>

        {summary?.vendor_payments.has_any_missing_rate ? (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              One or more vendors do not have a configured commission percentage for all or part of
              this period. Configure a percentage below to calculate their payable amount.
            </span>
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2.5 pr-4">Vendor</th>
                <th className="py-2.5 pr-4 text-right">Total Sales</th>
                <th className="py-2.5 pr-4 text-right">Commission %</th>
                <th className="py-2.5 pr-4 text-right">Amount Payable</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(summary?.vendor_payments.vendors ?? []).map((vendor) => (
                <tr key={vendor.vendor_id}>
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-slate-900">{vendor.vendor_name}</p>
                    <p className="text-xs text-slate-500">
                      {vendor.vendor_email} · {vendor.transaction_count} ticket(s)
                    </p>
                    {vendor.has_missing_rate ? (
                      <span className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        <AlertTriangle className="h-3 w-3" />
                        Missing rate
                        {vendor.missing_rate_sales > 0
                          ? ` (${formatLkr(vendor.missing_rate_sales)} unrated)`
                          : ''}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4 text-right font-medium text-slate-800">
                    {formatLkr(vendor.total_sales)}
                  </td>
                  <td className="py-3 pr-4 text-right">
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800">
                      {vendor.effective_commission_label}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-right font-bold text-slate-900">
                    {formatLkr(vendor.commission_payable)}
                  </td>
                  <td className="py-3 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditVendorModal(vendor)}
                    >
                      <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                      Edit Percentage
                    </Button>
                  </td>
                </tr>
              ))}
              {!isLoadingSummary && (summary?.vendor_payments.vendors ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-sm text-slate-500">
                    No vendors found in the system.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Other Expenses Management */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Other Expenses Management</h2>
            <p className="text-xs text-slate-500">
              Record and manage operational expenses separately from vendor commissions.
            </p>
          </div>

          <Button type="button" onClick={openAddExpenseModal}>
            <Plus className="mr-1.5 h-4 w-4" />
            Add Expense
          </Button>
        </div>

        {/* Expense Filters */}
        <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500">
              Filter by Category
            </label>
            <select
              value={expenseFilterCategory}
              onChange={(e) => setExpenseFilterCategory(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500">
              Filter by Date
            </label>
            <input
              type="date"
              value={expenseFilterDate}
              onChange={(e) => setExpenseFilterDate(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
            />
          </div>
          {(expenseFilterCategory !== 'ALL' || expenseFilterDate) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setExpenseFilterCategory('ALL');
                setExpenseFilterDate('');
              }}
            >
              Clear Expense Filters
            </Button>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2.5 pr-4">Date</th>
                <th className="py-2.5 pr-4">Expense Name</th>
                <th className="py-2.5 pr-4">Category</th>
                <th className="py-2.5 pr-4">Description</th>
                <th className="py-2.5 pr-4 text-right">Amount</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.map((expense) => (
                <tr key={expense.id}>
                  <td className="py-2.5 pr-4 text-slate-600">{expense.expense_date}</td>
                  <td className="py-2.5 pr-4 font-medium text-slate-900">{expense.expense_name}</td>
                  <td className="py-2.5 pr-4">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {expense.expense_category}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-slate-600">{expense.description || '-'}</td>
                  <td className="py-2.5 pr-4 text-right font-semibold text-slate-900">
                    {formatLkr(expense.amount)}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEditExpenseModal(expense)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={() => setDeletingExpense(expense)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-sm text-slate-500">
                    No expenses recorded for the selected filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Detailed Financial Report */}
      {summary ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="border-b border-slate-200 pb-3">
            <h2 className="text-lg font-bold text-slate-900">Detailed Financial Report</h2>
            <p className="text-xs text-slate-500">
              Period: {summary.from_date} to {summary.to_date} (Asia/Colombo)
            </p>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Revenue Breakdown */}
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">Revenue</h3>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total Cash Sales</dt>
                  <dd className="font-medium text-slate-900">{formatLkr(summary.revenue.cash_sales)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total Card Sales</dt>
                  <dd className="font-medium text-slate-900">{formatLkr(summary.revenue.card_sales)}</dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
                  <dt className="text-slate-900">Total POS Revenue</dt>
                  <dd className="text-slate-900">{formatLkr(summary.revenue.total_pos_revenue)}</dd>
                </div>
              </dl>
            </div>

            {/* Final Profit Calculation */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                Final Profit Calculation
              </h3>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total POS Revenue</dt>
                  <dd className="font-semibold text-slate-900">
                    {formatLkr(summary.profit.total_pos_revenue)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Less: Vendor Payments</dt>
                  <dd className="font-semibold text-amber-700">
                    - {formatLkr(summary.profit.total_vendor_payments)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <dt className="font-semibold text-slate-800">Gross Profit Before Expenses</dt>
                  <dd className={`font-bold ${grossPositive ? 'text-emerald-700' : 'text-red-700'}`}>
                    {formatLkr(summary.profit.gross_profit_before_expenses)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Less: Other Expenses</dt>
                  <dd className="font-semibold text-rose-700">
                    - {formatLkr(summary.profit.total_other_expenses)}
                  </dd>
                </div>
                <div className="flex justify-between border-t-2 border-slate-300 pt-2 text-base">
                  <dt className="font-bold text-slate-900">Net Profit</dt>
                  <dd className={`font-bold ${netPositive ? 'text-emerald-700' : 'text-red-700'}`}>
                    {formatLkr(summary.profit.net_profit_after_expenses)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      ) : null}

      {/* Modal: Change Access Code */}
      {showChangeCodeModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Change Access Code</h2>
            <p className="mt-1 text-xs text-slate-500">
              Update the 6-digit access code used to unlock the Profit &amp; Loss module.
            </p>

            <form onSubmit={(e) => void handleChangeAccessCode(e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Current Access Code
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={currentCodeInput}
                  onChange={(e) =>
                    setCurrentCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tracking-widest"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  New Access Code (6 digits)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={newCodeInput}
                  onChange={(e) => setNewCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tracking-widest"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Confirm New Access Code
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={confirmCodeInput}
                  onChange={(e) =>
                    setConfirmCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tracking-widest"
                />
              </div>

              {changeCodeError ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {changeCodeError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowChangeCodeModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isChangingCode}>
                  {isChangingCode ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Edit Vendor Commission Percentage */}
      {editingVendor ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Edit Commission — {editingVendor.vendor_name}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Previous percentages are preserved for historical reports. The new percentage applies
              from the effective date onwards.
            </p>

            <form onSubmit={(e) => void handleSaveVendorRate(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Commission Percentage (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    required
                    value={vendorPctInput}
                    onChange={(e) => setVendorPctInput(e.target.value)}
                    placeholder="e.g. 30"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Effective From Date
                  </label>
                  <input
                    type="date"
                    required
                    value={vendorEffectiveDate}
                    onChange={(e) => setVendorEffectiveDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={vendorNotesInput}
                  onChange={(e) => setVendorNotesInput(e.target.value)}
                  placeholder="Reason for rate change"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {editingVendor.rate_history.length > 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">Rate History</p>
                  <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-xs text-slate-700">
                    {editingVendor.rate_history.map((r) => (
                      <li key={r.id} className="flex justify-between">
                        <span className="font-semibold">{r.commission_percentage}%</span>
                        <span>
                          {formatColomboDateTime(r.effective_from)} →{' '}
                          {r.effective_to ? formatColomboDateTime(r.effective_to) : 'Present'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {vendorModalError ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {vendorModalError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingVendor(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingVendor}>
                  {isSavingVendor ? 'Saving...' : 'Save Percentage'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Add / Edit Expense */}
      {showExpenseModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              {editingExpense ? 'Edit Expense' : 'Add Expense'}
            </h2>

            <form onSubmit={(e) => void handleSaveExpense(e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Expense Name</label>
                <input
                  type="text"
                  required
                  value={expenseName}
                  onChange={(e) => setExpenseName(e.target.value)}
                  placeholder="e.g. Monthly Electricity Bill"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Expense Category
                  </label>
                  <select
                    value={expenseCategory}
                    onChange={(e) => setExpenseCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Expense Date</label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Expense Amount (LKR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder="0.00"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={expenseDescription}
                  onChange={(e) => setExpenseDescription(e.target.value)}
                  placeholder="Optional details..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {expenseModalError ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {expenseModalError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowExpenseModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingExpense}>
                  {isSavingExpense ? 'Saving...' : 'Save Expense'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Delete Expense Confirmation */}
      {deletingExpense ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Delete Expense?</h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-slate-900">{deletingExpense.expense_name}</span> (
              {formatLkr(deletingExpense.amount)})? This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDeletingExpense(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-red-600 text-white hover:bg-red-700"
                disabled={isDeletingExpense}
                onClick={() => void handleConfirmDeleteExpense()}
              >
                {isDeletingExpense ? 'Deleting...' : 'Delete Expense'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      </div>
    </main>
  );
}
````

#### `components/profit-loss/PeriodPicker.tsx`

<!-- file: components/profit-loss/PeriodPicker.tsx -->
````tsx
'use client';

import { monthRange } from '@/lib/carnival-pl';

import { colomboToday, Field, inputClass } from './shared';

export type Period = { from: string; to: string };

/** A month, stopping at today for the current month so future costs are not counted. */
export function monthPeriod(month: string): Period {
  const { from, to } = monthRange(month);
  const today = colomboToday();
  return { from, to: from <= today && today < to ? today : to };
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Month and year are lists because Safari has no month picker: it shows a plain text box. */
export default function PeriodPicker({ value, onChange }: { value: Period; onChange: (value: Period) => void }) {
  const month = value.from.slice(0, 7);
  const isMonth = monthPeriod(month).from === value.from && monthPeriod(month).to === value.to;

  const [year, monthNo] = month.split('-');
  const thisYear = Number(colomboToday().slice(0, 4));
  const years = Array.from(new Set([year, ...[1, 0, -1, -2, -3, -4].map((n) => String(thisYear + n))]))
    .sort()
    .reverse();

  // A date input is empty while a date is being typed; keep the last valid date.
  const setFrom = (from: string) => from && onChange({ from, to: value.to < from ? from : value.to });
  const setTo = (to: string) => to && onChange({ from: value.from > to ? to : value.from, to });

  return (
    <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Month">
        <select
          className={inputClass}
          value={isMonth ? monthNo : ''}
          onChange={(e) => e.target.value && onChange(monthPeriod(`${year}-${e.target.value}`))}
        >
          <option value="">Choose...</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={String(i + 1).padStart(2, '0')}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Year">
        <select
          className={inputClass}
          value={year}
          onChange={(e) => onChange(monthPeriod(`${e.target.value}-${monthNo}`))}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </Field>
      <Field label="From date">
        <input type="date" className={inputClass} value={value.from} onChange={(e) => setFrom(e.target.value)} />
      </Field>
      <Field label="To date">
        <input type="date" className={inputClass} value={value.to} onChange={(e) => setTo(e.target.value)} />
      </Field>
    </div>
  );
}
````

#### `components/profit-loss/SectionNav.tsx`

<!-- file: components/profit-loss/SectionNav.tsx -->
````tsx
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

const SECTIONS = [
  // Overview is hidden: { href: '/profit-loss', label: 'Overview' }
  { href: '/profit-loss/carnival', label: 'Profit & Loss' },
  { href: '/profit-loss/settings', label: 'Settings' },
];

/** The sections inside Profit & Loss. The admin sidebar has only one link to them. */
export default function SectionNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Profit & Loss sections"
      className="flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"
    >
      <Link
        href="/admin"
        className="mr-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Admin
      </Link>
      {SECTIONS.map((section) => {
        const isActive =
          pathname === section.href || (section.href !== '/profit-loss' && pathname.startsWith(`${section.href}/`));
        return (
          <Link
            key={section.href}
            href={section.href}
            aria-current={isActive ? 'page' : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
````

#### `components/profit-loss/SettingsForms.tsx`

<!-- file: components/profit-loss/SettingsForms.tsx -->
````tsx
'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { groupByVendor, rateOn } from '@/lib/carnival-pl';
import type { CarnivalExpenseCategory, CarnivalGame, CarnivalSettings } from '@/types/carnival-pl';

import { callApi, colomboToday, Field, inputClass, Modal, type Notice, NoticeBox, sendJson, toNotice } from './shared';

type FormProps = { settings: CarnivalSettings; onClose: () => void; onSaved: (message: string) => void };

const nextOrder = (items: Array<{ display_order: number }>) =>
  Math.max(0, ...items.map((item) => item.display_order)) + 10;

/** The first percentage starts on 1 January, so sales already made this year are covered. */
const firstRateDate = () => `${colomboToday().slice(0, 4)}-01-01`;

function useSave(onSaved: (message: string) => void) {
  const [notice, setNotice] = useState<Notice>(null);
  const [isSaving, setIsSaving] = useState(false);
  async function save(action: () => Promise<unknown>, message: string) {
    setIsSaving(true);
    setNotice(null);
    try {
      await action();
      onSaved(message);
    } catch (error) {
      setNotice(toNotice(error));
    } finally {
      setIsSaving(false);
    }
  }
  return { notice, isSaving, save };
}

export function RateHistory({
  rows,
  onDelete,
}: {
  rows: Array<{ id: string; from: string; label: string }>;
  onDelete: (id: string) => void;
}) {
  if (!rows.length) return null;
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-semibold uppercase text-slate-500">Saved percentages</p>
      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm text-slate-700">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-3">
            <span>
              <strong>{row.label}</strong> from {row.from}
            </span>
            {/* The last one stays, so there is always a rate to use. */}
            {rows.length > 1 ? (
              <button type="button" className="text-xs text-red-700 hover:underline" onClick={() => onDelete(row.id)}>
                Delete
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatusFields({ value, onChange, hint }: { value: string; onChange: (value: string) => void; hint: string }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <input type="checkbox" checked={value === ''} onChange={(e) => onChange(e.target.checked ? '' : colomboToday())} />
        Enabled
      </label>
      {value !== '' ? (
        <div className="mt-2 max-w-xs">
          <Field label="Disabled from">
            <input type="date" required className={inputClass} value={value} onChange={(e) => onChange(e.target.value || value)} />
          </Field>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

function FormButtons({
  isSaving,
  onClose,
  onDelete,
}: {
  isSaving: boolean;
  onClose: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      {onDelete ? (
        <Button type="button" variant="destructive" className="mr-auto" disabled={isSaving} onClick={onDelete}>
          Delete
        </Button>
      ) : null}
      <Button type="button" variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" disabled={isSaving}>
        {isSaving ? 'Saving...' : 'Save'}
      </Button>
    </div>
  );
}

const percentInput = (value: string, onChange: (value: string) => void) => (
  <input
    type="number"
    step="0.01"
    min="0"
    max="100"
    required
    className={inputClass}
    value={value}
    onChange={(e) => onChange(e.target.value)}
  />
);

const RATE_HINT = 'Changing a percentage affects only days from the date you choose. To correct a past percentage, choose its original date.';

/** A game is named after its POS activities; a long list is shortened. */
function nameFromActivities(ids: string[], settings: CarnivalSettings): string {
  const names = settings.activities.filter((a) => ids.includes(a.id)).map((a) => a.name.trim());
  const all = names.join(', ');
  const short = all.length <= 60 ? all : `${names[0]} + ${names.length - 1} more`;
  return (names.length === 1 ? names[0] : short).slice(0, 120);
}

export function GameForm({ game, settings, onClose, onSaved }: FormProps & { game: CarnivalGame | null }) {
  const today = colomboToday();
  const current = game ? rateOn(game.rates, today) : null;
  // Not on the form: new games use their own income and no sponsorship; saved ones keep theirs.
  const basis = game?.share_basis ?? 'game_income';
  const sponsorship = current?.sponsorship_percent ?? 0;
  const [order, setOrder] = useState(String(game?.display_order ?? nextOrder(settings.games)));
  const [disabledFrom, setDisabledFrom] = useState(game?.disabled_from ?? '');
  const [notes, setNotes] = useState(game?.notes ?? '');
  const [activityIds, setActivityIds] = useState(game?.activity_ids ?? []);
  const [share, setShare] = useState(String(current?.revenue_share_percent ?? 0));
  const [effectiveFrom, setEffectiveFrom] = useState(game?.rates.length ? today : firstRateDate);
  const [dateTouched, setDateTouched] = useState(false);
  const [needsActivity, setNeedsActivity] = useState(false);
  const { notice, isSaving, save } = useSave(onSaved);

  // A name typed before the Name field was removed is kept; an automatic one follows the ticks.
  const hasOwnName = game !== null && game.name !== nameFromActivities(game.activity_ids, settings);
  const name = hasOwnName ? game.name : nameFromActivities(activityIds, settings) || (game?.name ?? '');

  // A new rate is stored only when a percentage or its date was changed.
  const rateChanged =
    !current ||
    dateTouched ||
    Number(share) !== current.revenue_share_percent;

  const ownerOf = (activityId: string) =>
    settings.games.find((g) => g.id !== game?.id && g.activity_ids.includes(activityId))?.name;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name) {
      setNeedsActivity(true);
      return;
    }
    const body = {
      name,
      share_basis: basis,
      display_order: Number(order),
      disabled_from: disabledFrom || null,
      notes: notes.trim() || null,
      activity_ids: basis === 'game_income' ? activityIds : [],
      rate: rateChanged
        ? {
            effective_from: effectiveFrom,
            revenue_share_percent: Number(share),
            sponsorship_percent: sponsorship,
          }
        : null,
    };
    void save(
      () => (game ? sendJson(`settings/games/${game.id}`, 'PUT', body) : sendJson('settings/games', 'POST', body)),
      `${body.name} saved.`
    );
  }

  return (
    <Modal title={game ? `Edit ${game.name}` : 'Add Game'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Revenue share %">{percentInput(share, setShare)}</Field>
          <Field label="Percentage from">
            <input
              type="date"
              required
              className={inputClass}
              value={effectiveFrom}
              onChange={(e) => {
                setEffectiveFrom(e.target.value);
                setDateTouched(true);
              }}
            />
          </Field>
          <Field label="Order in the list">
            <input type="number" min="0" step="1" required className={inputClass} value={order} onChange={(e) => setOrder(e.target.value)} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">{RATE_HINT}</p>

        {basis === 'game_income' ? (
          <fieldset className="rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-xs font-semibold uppercase text-slate-500">POS activities in this game</legend>
            <div className="max-h-64 space-y-3 overflow-y-auto">
              {groupByVendor(settings.activities).map((group) => {
                const ids = group.rows.map((a) => a.id);
                const allTicked = ids.every((id) => activityIds.includes(id));
                const others = activityIds.filter((id) => !ids.includes(id));
                return (
                  <div key={group.vendor}>
                    <p className="flex items-center gap-3 text-sm font-semibold text-slate-900">
                      {group.vendor}
                      <button
                        type="button"
                        className="text-xs font-medium text-emerald-700 hover:underline"
                        aria-label={`${allTicked ? 'Untick' : 'Tick'} all of ${group.vendor}`}
                        onClick={() => setActivityIds(allTicked ? others : [...others, ...ids])}
                      >
                        {allTicked ? 'Untick all' : 'Tick all'}
                      </button>
                    </p>
                    <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {group.rows.map((activity) => {
                        const checked = activityIds.includes(activity.id);
                        const owner = ownerOf(activity.id);
                        return (
                          <label key={activity.id} className="flex items-start gap-2 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              className="mt-1"
                              checked={checked}
                              onChange={() =>
                                setActivityIds(checked ? activityIds.filter((id) => id !== activity.id) : [...activityIds, activity.id])
                              }
                            />
                            <span>
                              {activity.name}
                              {activity.is_active ? '' : ' (inactive)'}
                              {owner ? <span className="block text-xs text-slate-500">Now in {owner}; ticking moves it</span> : null}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            {name ? (
              <p className="mt-2 text-sm text-slate-700">
                Shown as: <strong>{name}</strong>
              </p>
            ) : null}
            <p className="mt-2 text-xs text-slate-500">Moving an activity also moves its past sales in live statements.</p>
          </fieldset>
        ) : null}

        <Field label="Notes (optional)">
          <input maxLength={300} className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <StatusFields
          value={disabledFrom}
          onChange={setDisabledFrom}
          hint={
            basis === 'total_income'
              ? 'When disabled, this charge stops from that date. Earlier days keep it.'
              : 'When disabled, the game is no longer offered for entry. Past income, and any POS sales it still has, keep counting.'
          }
        />
        {game ? (
          <RateHistory
            rows={game.rates.map((r) => ({
              id: r.id,
              from: r.effective_from,
              label: r.sponsorship_percent
                ? `${r.revenue_share_percent}% + ${r.sponsorship_percent}%`
                : `${r.revenue_share_percent}%`,
            }))}
            onDelete={(id) => {
              if (!window.confirm('Delete this percentage? Statements for those days will change.')) return;
              void save(() => callApi(`settings/rates?kind=game&id=${id}`, { method: 'DELETE' }), 'Percentage deleted.');
            }}
          />
        ) : null}
        <NoticeBox
          notice={needsActivity && !name ? { kind: 'error', text: 'Tick at least one POS activity for this game.' } : notice}
        />
        <FormButtons
          isSaving={isSaving}
          onClose={onClose}
          onDelete={
            game
              ? () => {
                  if (!window.confirm(`Delete ${game.name}? Its percentages are removed and its POS sales become unassigned, for past days too. This cannot be undone.`)) return;
                  void save(() => callApi(`settings/games/${game.id}`, { method: 'DELETE' }), `${game.name} deleted.`);
                }
              : undefined
          }
        />
      </form>
    </Modal>
  );
}

export function CategoryForm({
  category,
  settings,
  onClose,
  onSaved,
}: FormProps & { category: CarnivalExpenseCategory | null }) {
  const today = colomboToday();
  const current = category ? rateOn(category.rates, today) : null;
  const [name, setName] = useState(category?.name ?? '');
  const [group, setGroup] = useState(category?.expense_group ?? 'admin');
  const [method, setMethod] = useState(category?.calc_method ?? 'manual');
  const [order, setOrder] = useState(String(category?.display_order ?? nextOrder(settings.categories)));
  const [disabledFrom, setDisabledFrom] = useState(category?.disabled_from ?? '');
  const [percent, setPercent] = useState(String(current?.percent ?? 0));
  const [effectiveFrom, setEffectiveFrom] = useState(category?.rates.length ? today : firstRateDate);
  const [dateTouched, setDateTouched] = useState(false);
  const { notice, isSaving, save } = useSave(onSaved);

  const rateChanged = method !== 'manual' && (!current || dateTouched || Number(percent) !== current.percent);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      name: name.trim(),
      expense_group: group,
      calc_method: method,
      display_order: Number(order),
      disabled_from: disabledFrom || null,
      rate: rateChanged ? { effective_from: effectiveFrom, percent: Number(percent) } : null,
    };
    void save(
      () =>
        category
          ? sendJson(`settings/categories/${category.id}`, 'PUT', body)
          : sendJson('settings/categories', 'POST', body),
      `${body.name} saved.`
    );
  }

  return (
    <Modal title={category ? `Edit ${category.name}` : 'Add Expense Category'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Field label="Name">
              <input required maxLength={120} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </div>
          <Field label="Order in the list">
            <input type="number" min="0" step="1" required className={inputClass} value={order} onChange={(e) => setOrder(e.target.value)} />
          </Field>
          <Field label="Group">
            <select className={inputClass} value={group} onChange={(e) => setGroup(e.target.value as typeof group)}>
              <option value="direct">Direct / variable</option>
              <option value="admin">Administration / fixed</option>
              <option value="finance">Finance</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Calculation">
              <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="manual">Amounts entered by hand</option>
                <option value="percent_card">Automatic: % of card sales</option>
                <option value="percent_income">Automatic: % of total income</option>
              </select>
            </Field>
          </div>
        </div>
        {method !== 'manual' ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Rate %">{percentInput(percent, setPercent)}</Field>
              <Field label="Rate from">
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={effectiveFrom}
                  onChange={(e) => {
                    setEffectiveFrom(e.target.value);
                    setDateTouched(true);
                  }}
                />
              </Field>
            </div>
            <p className="text-xs text-slate-500">{RATE_HINT}</p>
          </>
        ) : (
          <p className="text-xs text-slate-500">
            After saving, enter the amount on the Profit &amp; Loss tab with the button beside this expense.
          </p>
        )}
        <StatusFields
          value={disabledFrom}
          onChange={setDisabledFrom}
          hint="When disabled, it is not offered for new expenses from that date, and an automatic rate stops. Amounts already entered keep counting."
        />
        {category ? (
          <RateHistory
            rows={category.rates.map((r) => ({ id: r.id, from: r.effective_from, label: `${r.percent}%` }))}
            onDelete={(id) => {
              if (!window.confirm('Delete this rate? Statements for those days will change.')) return;
              void save(() => callApi(`settings/rates?kind=category&id=${id}`, { method: 'DELETE' }), 'Rate deleted.');
            }}
          />
        ) : null}
        <NoticeBox notice={notice} />
        <FormButtons
          isSaving={isSaving}
          onClose={onClose}
          onDelete={
            category
              ? () => {
                  if (!window.confirm(`Delete ${category.name}? Its percentages are removed, for past days too. This cannot be undone.`)) return;
                  void save(() => callApi(`settings/categories/${category.id}`, { method: 'DELETE' }), `${category.name} deleted.`);
                }
              : undefined
          }
        />
      </form>
    </Modal>
  );
}

export function TaxForm({ onSaved }: { onSaved: (message: string) => void }) {
  const [percent, setPercent] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(`${colomboToday().slice(0, 7)}-01`);
  const { notice, isSaving, save } = useSave(onSaved);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save(
          () => sendJson('settings/rates', 'POST', { effective_from: effectiveFrom, percent: Number(percent) }),
          `Income tax set to ${Number(percent)}% from ${effectiveFrom}.`
        );
      }}
    >
      <div className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
        <Field label="New rate %">{percentInput(percent, setPercent)}</Field>
        <Field label="From">
          <input type="date" required className={inputClass} value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" disabled={isSaving}>
          {isSaving ? 'Saving...' : 'Save rate'}
        </Button>
      </div>
      <NoticeBox notice={notice} />
    </form>
  );
}
````

#### `components/profit-loss/SettingsView.tsx`

<!-- file: components/profit-loss/SettingsView.tsx -->
````tsx
'use client';

import { Fragment, useState } from 'react';

import { Button } from '@/components/ui/button';
import { DEFAULT_TAX_PERCENT, groupByVendor, rateOn } from '@/lib/carnival-pl';
import type { CarnivalExpenseCategory, CarnivalGame, CarnivalSettings } from '@/types/carnival-pl';

import { CategoryForm, GameForm, RateHistory, TaxForm } from './SettingsForms';
import {
  callApi,
  Card,
  colomboToday,
  type Notice,
  NoticeBox,
  num,
  PageHeader,
  Tabs,
  td,
  th,
  toNotice,
  useCarnivalData,
} from './shared';

const GROUP_LABELS = { direct: 'Direct / variable', admin: 'Administration / fixed', finance: 'Finance' } as const;
const METHOD_LABELS = {
  manual: 'Amounts entered',
  percent_card: '% of card sales',
  percent_income: '% of total income',
} as const;

function Status({ disabledFrom, today }: { disabledFrom: string | null; today: string }) {
  const off = disabledFrom !== null && disabledFrom <= today;
  return (
    <span
      className={`rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
        off ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-800'
      }`}
    >
      {off ? `Disabled from ${disabledFrom}` : disabledFrom ? `Enabled until ${disabledFrom}` : 'Enabled'}
    </span>
  );
}

export default function SettingsView() {
  const today = colomboToday();
  const [tab, setTab] = useState<'games' | 'expenses' | 'tax'>('games');
  const [game, setGame] = useState<CarnivalGame | 'new' | null>(null);
  const [category, setCategory] = useState<CarnivalExpenseCategory | 'new' | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const { data, error, reload } = useCarnivalData<CarnivalSettings>('settings');

  function handleSaved(text: string) {
    setGame(null);
    setCategory(null);
    setNotice({ kind: 'success', text });
    reload();
  }

  async function deleteTaxRate(id: string) {
    if (!window.confirm('Delete this tax rate? Statements for those days will change.')) return;
    try {
      await callApi(`settings/rates?kind=tax&id=${id}`, { method: 'DELETE' });
      handleSaved('Tax rate deleted.');
    } catch (err) {
      setNotice(toNotice(err));
    }
  }

  const linked = new Set(data?.games.flatMap((g) => g.activity_ids));
  const unlinked = (data?.activities ?? []).filter((a) => a.is_active && !linked.has(a.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profit & Loss Settings"
        description="Games and shares, expense categories and income tax. A new percentage applies from its own date, so earlier days keep the old one."
      />
      <Tabs
        value={tab}
        onChange={(value) => {
          setTab(value);
          setNotice(null);
        }}
        tabs={[
          { value: 'games', label: 'Games' },
          { value: 'expenses', label: 'Expenses' },
          { value: 'tax', label: 'Income tax' },
        ]}
      />
      <NoticeBox notice={notice ?? (error ? { kind: 'error', text: error } : null)} />
      {!data && !error ? <p className="text-sm text-slate-500">Loading...</p> : null}

      {data && tab === 'games' ? (
        <Card
          title="Games by Vendor"
          description="A game's vendor comes from its POS activities. Change an activity's vendor in Admin > Activities."
          actions={
            <Button type="button" onClick={() => setGame('new')}>
              Add game
            </Button>
          }
        >
          {data.games.length === 0 ? (
            <p className="mb-3 text-sm text-slate-600">
              No games yet. Choose Add game to set a share % and tick its POS activities.
            </p>
          ) : null}
          {unlinked.length ? (
            <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Active POS activities without a game: {unlinked.map((a) => a.name).join(', ')}. Their sales count as income with
              no partner share.
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className={th}>Game</th>
                  <th className={th}>Applies to</th>
                  <th className={`${th} text-right`}>Revenue share</th>
                  <th className={`${th} text-right`}>Sponsorship</th>
                  <th className={th}>POS activities</th>
                  <th className={th}>Status</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupByVendor(data.games).map((group) => (
                  <Fragment key={group.vendor}>
                    <tr className="bg-emerald-50/60">
                      <td colSpan={7} className={`${td} pl-2 font-semibold text-slate-900`}>
                        {group.vendor}
                      </td>
                    </tr>
                    {group.rows.map((g) => {
                      const rate = rateOn(g.rates, today);
                      return (
                        <tr key={g.id}>
                          <td className={`${td} pl-6 font-medium text-slate-900`}>{g.name}</td>
                          <td className={`${td} text-slate-600`}>
                            {g.share_basis === 'total_income' ? 'Total Carnival income' : 'Its own income'}
                          </td>
                          <td className={`${td} ${num}`}>{rate ? `${rate.revenue_share_percent}%` : 'Not set'}</td>
                          <td className={`${td} ${num}`}>{rate ? `${rate.sponsorship_percent}%` : '-'}</td>
                          <td className={`${td} text-xs text-slate-600`}>
                            {g.activity_ids
                              .map((id) => data.activities.find((a) => a.id === id)?.name)
                              .filter(Boolean)
                              .join(', ') || '-'}
                          </td>
                          <td className={td}>
                            <Status disabledFrom={g.disabled_from} today={today} />
                          </td>
                          <td className="text-right">
                            <Button type="button" size="sm" variant="outline" onClick={() => setGame(g)}>
                              Edit
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {data && tab === 'expenses' ? (
        <Card
          title="Expense Categories"
          description="Enter hand-entered amounts on the Profit & Loss tab, with the button beside each expense."
          actions={
            <Button type="button" onClick={() => setCategory('new')}>
              Add category
            </Button>
          }
        >
          {data.categories.length === 0 ? (
            <p className="mb-3 text-sm text-slate-600">
              No categories yet. Choose Add category, for example Salaries &amp; Allowances, Electricity or Card Commission.
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className={th}>Category</th>
                  <th className={th}>Group</th>
                  <th className={th}>Calculation</th>
                  <th className={`${th} text-right`}>Rate</th>
                  <th className={th}>Status</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(['direct', 'admin', 'finance'] as const).flatMap((group) =>
                  data.categories
                    .filter((c) => c.expense_group === group)
                    .map((c) => {
                      const rate = c.calc_method === 'manual' ? null : rateOn(c.rates, today);
                      return (
                        <tr key={c.id}>
                          <td className={`${td} font-medium text-slate-900`}>{c.name}</td>
                          <td className={`${td} text-slate-600`}>{GROUP_LABELS[group]}</td>
                          <td className={`${td} text-slate-600`}>{METHOD_LABELS[c.calc_method]}</td>
                          <td className={`${td} ${num}`}>
                            {rate ? `${rate.percent}%` : c.calc_method === 'manual' ? '-' : 'Not set'}
                          </td>
                          <td className={td}>
                            <Status disabledFrom={c.disabled_from} today={today} />
                          </td>
                          <td className="text-right">
                            <Button type="button" size="sm" variant="outline" onClick={() => setCategory(c)}>
                              Edit
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {data && tab === 'tax' ? (
        <Card
          title="Provision for Income Tax"
          description="Each month uses the rate in force on its last day. A month with a loss has no tax."
        >
          <p className="mb-4 text-3xl font-bold text-slate-900">{rateOn(data.tax_rates, today)?.percent ?? DEFAULT_TAX_PERCENT}%</p>
          {data.tax_rates.length === 0 ? (
            <p className="mb-4 text-sm text-slate-500">
              This is the default until you save a rate. A saved rate applies from its own date.
            </p>
          ) : null}
          <TaxForm onSaved={handleSaved} />
          <RateHistory
            rows={data.tax_rates.map((r) => ({ id: r.id, from: r.effective_from, label: `${r.percent}%` }))}
            onDelete={(id) => void deleteTaxRate(id)}
          />
        </Card>
      ) : null}

      {data && game ? (
        <GameForm
          key={game === 'new' ? 'new' : game.id}
          game={game === 'new' ? null : game}
          settings={data}
          onClose={() => setGame(null)}
          onSaved={handleSaved}
        />
      ) : null}
      {data && category ? (
        <CategoryForm
          key={category === 'new' ? 'new' : category.id}
          category={category === 'new' ? null : category}
          settings={data}
          onClose={() => setCategory(null)}
          onSaved={handleSaved}
        />
      ) : null}
    </div>
  );
}
````

#### `components/profit-loss/SnapshotEditor.tsx`

<!-- file: components/profit-loss/SnapshotEditor.tsx -->
````tsx
'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { amendStatement, type StatementEdits } from '@/lib/carnival-pl';
import type { CarnivalSnapshot } from '@/types/carnival-pl';

import { amountColor, Card, Field, formatAmount, inputClass, type Notice, NoticeBox, sendJson, toNotice } from './shared';

type Values = Record<string, string>;

/** The typed amounts that differ from the saved ones. An empty box keeps the saved amount. */
function changes(values: Values, saved: Array<[string, number]>): Record<string, number> {
  return Object.fromEntries(
    saved
      .filter(([key, amount]) => values[key] !== undefined && values[key] !== '' && Number(values[key]) !== amount)
      .map(([key]) => [key, Number(values[key])])
  );
}

export default function SnapshotEditor({
  snapshot,
  onCancel,
  onSaved,
}: {
  snapshot: CarnivalSnapshot;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const s = snapshot.statement;
  const [note, setNote] = useState(snapshot.note ?? '');
  const [incomes, setIncomes] = useState<Values>({});
  const [lines, setLines] = useState<Values>({});
  const [tax, setTax] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [isSaving, setIsSaving] = useState(false);

  const allLines = [...s.direct_lines, ...s.admin_lines, ...s.finance_lines];
  const edits: StatementEdits = {
    incomes: changes(incomes, s.games.map((g) => [g.game_id ?? 'unassigned', g.income])),
    lines: changes(lines, allLines.map((l) => [l.key, l.amount])),
    tax: tax === '' ? null : Number(tax),
  };
  const hasEdits = Object.keys(edits.incomes).length > 0 || Object.keys(edits.lines).length > 0 || edits.tax !== null;
  const preview = hasEdits ? amendStatement(s, edits) : s;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setNotice(null);
    try {
      await sendJson(`snapshots/${snapshot.id}`, 'PUT', { note: note.trim() || null, edits: hasEdits ? edits : null });
      onSaved();
    } catch (error) {
      setNotice(toNotice(error));
      setIsSaving(false);
    }
  }

  const amountField = (
    key: string,
    label: string,
    saved: number,
    values: Values,
    setValues: (values: Values) => void,
    min?: number
  ) => (
    <Field key={key} label={label}>
      <input
        type="number"
        step="0.01"
        min={min}
        required
        className={`${inputClass} text-right tabular-nums`}
        value={values[key] ?? String(saved)}
        onChange={(e) => setValues({ ...values, [key]: e.target.value })}
      />
    </Field>
  );
  const grid = 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3';
  const groups = [
    { title: 'Direct Expenses / Revenue Share', items: s.direct_lines },
    { title: 'Administration Expenses', items: s.admin_lines },
    { title: 'Finance Expenses', items: s.finance_lines },
  ];
  const totals: Array<[string, number]> = [
    ['Total income', preview.total_income],
    ['Gross profit', preview.gross_profit],
    ['Net before tax', preview.net_before_tax],
    ['Tax', preview.tax],
    ['Net after tax', preview.net_after_tax],
  ];

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      <Card
        title="Edit Snapshot"
        description="This changes only the saved copy, not your sales or expenses. Totals update by themselves, but partner shares do not follow a changed income: correct those too. If you already corrected the real data, use Recalculate instead."
      >
        <Field label="Note">
          <input className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Card>
      <Card title="Income by Game">
        <div className={grid}>
          {s.games.map((g) => amountField(g.game_id ?? 'unassigned', g.name, g.income, incomes, setIncomes, 0))}
        </div>
      </Card>
      {groups.map((group) =>
        group.items.length ? (
          <Card key={group.title} title={group.title}>
            <div className={grid}>{group.items.map((l) => amountField(l.key, l.label, l.amount, lines, setLines))}</div>
          </Card>
        ) : null
      )}
      <Card title="Tax">
        <div className="max-w-xs">
          <Field label="Provision for income tax">
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Empty = calculated"
              className={`${inputClass} text-right tabular-nums`}
              value={tax}
              onChange={(e) => setTax(e.target.value)}
            />
          </Field>
        </div>
      </Card>
      <div className="sticky bottom-4 space-y-3 rounded-2xl border border-slate-300 bg-white p-4 shadow-lg">
        <NoticeBox notice={notice} />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {totals.map(([label, amount]) => (
              <div key={label}>
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className={`font-semibold tabular-nums ${amountColor(amount)}`}>{formatAmount(amount)}</dd>
              </div>
            ))}
          </dl>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save changes'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
````

#### `components/profit-loss/SnapshotView.tsx`

<!-- file: components/profit-loss/SnapshotView.tsx -->
````tsx
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Download, FileText, Pencil, RefreshCw, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatColomboDateTime } from '@/lib/dateUtils';
import type { CarnivalSnapshot } from '@/types/carnival-pl';

import { callApi, linkButton, type Notice, NoticeBox, PageHeader, sendJson, toNotice, useCarnivalData, Warnings } from './shared';
import SnapshotEditor from './SnapshotEditor';
import StatementTables from './StatementTables';

export default function SnapshotView({ id }: { id: string }) {
  const router = useRouter();
  const { data: snapshot, error, reload } = useCarnivalData<CarnivalSnapshot>(`snapshots/${id}`);
  const [isEditing, setIsEditing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [isBusy, setIsBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setIsBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setNotice(toNotice(err));
    } finally {
      setIsBusy(false);
    }
  }

  const recalculate = () => {
    if (!snapshot) return;
    if (!window.confirm('Replace all figures in this snapshot with the current sales, expenses and percentages? The old figures cannot be brought back.')) return;
    void run(async () => {
      await sendJson(`snapshots/${id}`, 'PUT', { note: snapshot.note, recalculate: true });
      setNotice({ kind: 'success', text: 'Snapshot recalculated from the current data.' });
      reload();
    });
  };

  const remove = () => {
    if (!window.confirm('Delete this snapshot? This cannot be undone. Sales and expenses are not affected.')) return;
    void run(async () => {
      await callApi(`snapshots/${id}`, { method: 'DELETE' });
      router.push('/profit-loss/carnival');
    });
  };

  const changed = snapshot?.statement.changed;
  const exportUrl = `/api/profit-loss/carnival/snapshots/${id}/export?format=`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={snapshot ? `Snapshot: ${snapshot.from_date} to ${snapshot.to_date}` : 'Snapshot'}
        description={
          snapshot
            ? `Saved ${formatColomboDateTime(new Date(snapshot.created_at))}${snapshot.note ? ` - ${snapshot.note}` : ''}`
            : 'A saved copy of the statement.'
        }
      >
        {changed ? (
          <p className="mt-1 text-sm font-medium text-amber-700">
            Figures {changed.how === 'edited' ? 'edited by hand' : 'recalculated'} on {formatColomboDateTime(new Date(changed.at))}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <Link href="/profit-loss/carnival" className={linkButton}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          {snapshot && !isEditing ? (
            <>
              <a href={`${exportUrl}pdf`} target="_blank" rel="noopener" className={linkButton}>
                <FileText className="h-4 w-4" /> View PDF
              </a>
              <a href={`${exportUrl}xlsx`} className={linkButton}>
                <Download className="h-4 w-4" /> Excel
              </a>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  setNotice(null);
                  setIsEditing(true);
                }}
              >
                <Pencil className="mr-1 h-4 w-4" /> Edit
              </Button>
              <Button type="button" variant="outline" disabled={isBusy} onClick={recalculate}>
                <RefreshCw className="mr-1 h-4 w-4" /> Recalculate
              </Button>
              <Button type="button" variant="destructive" disabled={isBusy} onClick={remove}>
                <Trash2 className="mr-1 h-4 w-4" /> Delete
              </Button>
            </>
          ) : null}
        </div>
      </PageHeader>

      <NoticeBox notice={notice ?? (error ? { kind: 'error', text: error } : null)} />
      {!snapshot && !error ? <p className="text-sm text-slate-500">Loading...</p> : null}
      {snapshot && isEditing ? (
        <SnapshotEditor
          snapshot={snapshot}
          onCancel={() => setIsEditing(false)}
          onSaved={() => {
            setIsEditing(false);
            setNotice({ kind: 'success', text: 'Snapshot saved.' });
            reload();
          }}
        />
      ) : snapshot ? (
        <>
          <Warnings items={snapshot.statement.warnings} />
          <StatementTables statement={snapshot.statement} />
        </>
      ) : null}
    </div>
  );
}
````

#### `components/profit-loss/StatementTables.tsx`

<!-- file: components/profit-loss/StatementTables.tsx -->
````tsx
import { Fragment } from 'react';

import { Button } from '@/components/ui/button';
import { groupByVendor } from '@/lib/carnival-pl';
import type { CarnivalCostLine, CarnivalGameLine, CarnivalStatement } from '@/types/carnival-pl';

import { amountColor, Card, formatAmount, formatPercent, num, td, th } from './shared';

function Row({
  label,
  percent,
  amount,
  strong = false,
  action,
}: {
  label: string;
  percent?: string | null;
  amount: number;
  strong?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <tr className={strong ? 'bg-slate-50 font-bold' : undefined}>
      <td className={`${td} pl-2 text-slate-800`}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {label}
          {action}
        </span>
      </td>
      <td className={`${td} ${num} text-slate-600`}>{percent ?? ''}</td>
      <td className={`${td} ${num} ${amountColor(amount)}`}>{formatAmount(amount)}</td>
    </tr>
  );
}

function AmountTable({ percentHeader, children }: { percentHeader: string; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className={`${th} pl-2`}>Description</th>
            <th className={`${th} text-right`}>{percentHeader}</th>
            <th className={`${th} text-right`}>Amount (LKR)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export type EnterAmount = (category: { id: string; name: string }) => void;

/** Hand-entered lines get a button; a saved snapshot passes no onEnter, so it stays read-only. */
const lines = (items: CarnivalCostLine[], onEnter?: EnterAmount) =>
  items.map((line) => {
    const id = line.manual_category_id;
    return (
      <Row
        key={line.key}
        label={line.label}
        percent={line.percent_label}
        amount={line.amount}
        action={
          id && onEnter ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={`Enter amount for ${line.label}`}
              onClick={() => onEnter({ id, name: line.label })}
            >
              {line.amount === 0 ? 'Enter amount' : 'Add / edit amount'}
            </Button>
          ) : undefined
        }
      />
    );
  });

function GameRow({ game, nested }: { game: CarnivalGameLine; nested: boolean }) {
  return (
    <tr>
      <td className={`${td} ${nested ? 'pl-6' : 'pl-2'} font-medium text-slate-900`}>{game.name}</td>
      <td className={`${td} ${num}`}>{formatAmount(game.income)}</td>
      <td className={`${td} ${num} text-slate-600`}>{game.percent_label}</td>
      <td className={`${td} ${num}`}>{formatAmount(game.direct_cost)}</td>
      <td className={`${td} ${num} ${amountColor(game.gross_profit)}`}>{formatAmount(game.gross_profit)}</td>
      <td className={`${td} ${num} text-slate-600`}>{formatPercent(game.gross_margin)}</td>
    </tr>
  );
}

/** The vendor's name and totals, above its games. */
function VendorRow({ vendor, games }: { vendor: string; games: CarnivalGameLine[] }) {
  const sum = (key: 'income' | 'direct_cost' | 'gross_profit') => games.reduce((total, g) => total + g[key], 0);
  const income = sum('income');
  const gross = sum('gross_profit');
  return (
    <tr className="bg-emerald-50/60 font-semibold text-slate-900">
      <td className={`${td} pl-2`}>{vendor}</td>
      <td className={`${td} ${num}`}>{formatAmount(income)}</td>
      <td />
      <td className={`${td} ${num}`}>{formatAmount(sum('direct_cost'))}</td>
      <td className={`${td} ${num} ${amountColor(gross)}`}>{formatAmount(gross)}</td>
      <td className={`${td} ${num}`}>{formatPercent(income > 0 ? gross / income : null)}</td>
    </tr>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => (
  <tr>
    <td colSpan={3} className="pt-4 pb-1.5 pl-2 text-xs font-bold uppercase tracking-wide text-slate-500">
      {children}
    </td>
  </tr>
);

export default function StatementTables({
  statement: s,
  onEnterAmount,
}: {
  statement: CarnivalStatement;
  onEnterAmount?: EnterAmount;
}) {
  const assigned = s.games.filter((g) => g.game_id !== null);
  const unassigned = s.games.filter((g) => g.game_id === null);
  // Snapshots saved before vendors were added have no vendor names: list those games plainly.
  const hasVendors = assigned.some((g) => g.vendor_name !== undefined);
  return (
    <>
      <Card title="Summary" description={`${s.from_date} to ${s.to_date} (Asia/Colombo)`}>
        <AmountTable percentHeader="% of income">
          <Row label="Total Income" amount={s.total_income} strong />
          <Row label="Less: Direct Expenses" amount={s.total_direct} />
          <Row label="Gross Profit" percent={formatPercent(s.gross_margin)} amount={s.gross_profit} strong />
          <Row label="Less: Administration Expenses" amount={s.total_admin} />
          <Row label="Less: Finance Expenses" amount={s.total_finance} />
          <Row
            label="Net Profit Before Tax"
            percent={formatPercent(s.net_before_tax_margin)}
            amount={s.net_before_tax}
            strong
          />
          <Row label="Less: Provision for Income Tax" amount={s.tax} />
          <Row
            label="Net Profit After Tax"
            percent={formatPercent(s.net_after_tax_margin)}
            amount={s.net_after_tax}
            strong
          />
        </AmountTable>
      </Card>

      <Card title="Income by Vendor and Game" description="Gross profit here is before venue charges and shared direct costs.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className={`${th} pl-2`}>{hasVendors ? 'Vendor / game' : 'Game'}</th>
                <th className={`${th} text-right`}>Income</th>
                <th className={`${th} text-right`}>Share %</th>
                <th className={`${th} text-right`}>Direct cost</th>
                <th className={`${th} text-right`}>Gross profit</th>
                <th className={`${th} text-right`}>Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {hasVendors
                ? groupByVendor(assigned).map((group) => (
                    <Fragment key={group.vendor}>
                      <VendorRow vendor={group.vendor} games={group.rows} />
                      {group.rows.map((game) => (
                        <GameRow key={game.game_id} game={game} nested />
                      ))}
                    </Fragment>
                  ))
                : assigned.map((game) => <GameRow key={game.game_id} game={game} nested={false} />)}
              {unassigned.map((game) => (
                <GameRow key="unassigned" game={game} nested={false} />
              ))}
              <tr className="bg-slate-50 font-bold">
                <td className={`${td} pl-2`}>Total Income</td>
                <td className={`${td} ${num}`}>{formatAmount(s.total_income)}</td>
                <td colSpan={4} />
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Direct Expenses / Revenue Share">
        <AmountTable percentHeader="Rate">
          {lines(s.direct_lines, onEnterAmount)}
          <Row label="Total Direct Expenses" amount={s.total_direct} strong />
          <Row label="Gross Profit" percent={formatPercent(s.gross_margin)} amount={s.gross_profit} strong />
        </AmountTable>
      </Card>

      <Card title="Administration & Finance Expenses">
        <AmountTable percentHeader="Rate">
          <Heading>Administration expenses</Heading>
          {lines(s.admin_lines, onEnterAmount)}
          <Row label="Total Administration Expenses" amount={s.total_admin} strong />
          <Heading>Finance expenses</Heading>
          {lines(s.finance_lines, onEnterAmount)}
          <Row label="Total Finance Expenses" amount={s.total_finance} strong />
        </AmountTable>
      </Card>

      <Card
        title="Tax & Net Profit"
        description="Tax is worked out for each calendar month. A month with a loss has no tax."
      >
        <AmountTable percentHeader="%">
          <Row
            label="Net Profit Before Tax"
            percent={formatPercent(s.net_before_tax_margin)}
            amount={s.net_before_tax}
            strong
          />
          <Row label="Provision for Income Tax" percent={s.tax_percent_label} amount={s.tax} />
          <Row
            label="Net Profit After Tax"
            percent={formatPercent(s.net_after_tax_margin)}
            amount={s.net_after_tax}
            strong
          />
        </AmountTable>
      </Card>
    </>
  );
}
````

#### `components/profit-loss/StatementView.tsx`

<!-- file: components/profit-loss/StatementView.tsx -->
````tsx
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Save } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatColomboDateTime } from '@/lib/dateUtils';
import type { CarnivalReport, CarnivalSnapshotSummary } from '@/types/carnival-pl';

import ExpenseEntries from './ExpenseEntries';
import PeriodPicker, { type Period } from './PeriodPicker';
import {
  Card,
  formatAmount,
  inputClass,
  linkButton,
  Modal,
  type Notice,
  NoticeBox,
  num,
  PageHeader,
  sendJson,
  td,
  th,
  toNotice,
  useCarnivalData,
  Warnings,
} from './shared';
import StatementTables from './StatementTables';

export default function StatementView({ initialPeriod }: { initialPeriod: Period }) {
  const [period, setPeriod] = useState(initialPeriod);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [category, setCategory] = useState<{ id: string; name: string } | null>(null);

  const report = useCarnivalData<CarnivalReport>(`statement?from=${period.from}&to=${period.to}`);
  const snapshots = useCarnivalData<CarnivalSnapshotSummary[]>('snapshots');

  async function run(action: () => Promise<void>) {
    setIsBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (error) {
      setNotice(toNotice(error));
    } finally {
      setIsBusy(false);
    }
  }

  const saveSnapshot = () =>
    run(async () => {
      await sendJson('snapshots', 'POST', { ...period, note: note.trim() || null });
      setNote('');
      setNotice({ kind: 'success', text: `Snapshot saved for ${period.from} to ${period.to}.` });
      snapshots.reload();
    });

  const statement = report.data?.statement;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Carnival Profit & Loss"
        description="Income comes from POS sales unless an amount was entered for that game and day."
      >
        <PeriodPicker value={period} onChange={setPeriod} />
      </PageHeader>

      <NoticeBox notice={notice ?? (report.error ? { kind: 'error', text: report.error } : null)} />
      {statement ? (
        <>
          <Warnings items={statement.warnings} />
          <StatementTables statement={statement} onEnterAmount={setCategory} />
        </>
      ) : report.isLoading ? (
        <p className="text-sm text-slate-500">Calculating...</p>
      ) : null}

      <Card
        title="Saved Snapshots"
        description="A snapshot keeps the statement as it is now, even if sales, expenses or percentages change later. Open one to view, edit, print or download it."
      >
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input
            className={`${inputClass} max-w-xs`}
            placeholder="Note (optional)"
            aria-label="Snapshot note"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button type="button" onClick={() => void saveSnapshot()} disabled={isBusy || !report.data || report.isLoading}>
            <Save className="mr-1 h-4 w-4" />
            Save {period.from} to {period.to}
          </Button>
        </div>
        {snapshots.error ? <NoticeBox notice={{ kind: 'error', text: snapshots.error }} /> : null}
        {snapshots.data?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className={th}>Period</th>
                  <th className={th}>Saved</th>
                  <th className={th}>Note</th>
                  <th className={`${th} text-right`}>Income</th>
                  <th className={`${th} text-right`}>Net after tax</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {snapshots.data.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>
                      {s.from_date} to {s.to_date}
                    </td>
                    <td className={td}>{formatColomboDateTime(new Date(s.created_at))}</td>
                    <td className={`${td} text-slate-600`}>{s.note ?? '-'}</td>
                    <td className={`${td} ${num}`}>{formatAmount(Number(s.total_income))}</td>
                    <td className={`${td} ${num}`}>{formatAmount(Number(s.net_profit_after_tax))}</td>
                    <td className="text-right">
                      <Link href={`/profit-loss/carnival/snapshots/${s.id}`} className={linkButton}>
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : snapshots.data ? (
          <p className="text-sm text-slate-500">No snapshots saved yet.</p>
        ) : null}
      </Card>

      {category ? (
        <Modal title={category.name}>
          <div className="space-y-4">
            <ExpenseEntries period={period} category={category} onSaved={report.reload} />
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={() => setCategory(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
````

#### `components/profit-loss/shared.tsx`

<!-- file: components/profit-loss/shared.tsx -->
````tsx
'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

import { TIMEZONE_COLOMBO } from '@/lib/constants';

export const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none';
export const labelClass = 'block text-xs font-semibold uppercase tracking-wide text-slate-500';

/** Sent when the server says the access-code session has ended; the gate listens for it. */
export const LOCKED_EVENT = 'profit-loss-locked';

export function colomboToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_COLOMBO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatAmount = (value: number) => money.format(value);
export const formatPercent = (value: number | null) => (value === null ? '-' : `${(value * 100).toFixed(2)}%`);
export const amountColor = (value: number) => (value < 0 ? 'text-red-700' : 'text-slate-900');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly details: string[] = []
  ) {
    super(message);
  }
}

/** Reads a typed amount; commas and spaces are allowed ("25,000.50"). Null when it is not a number. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[,\s]/g, '');
  return /^-?(\d+\.?\d{0,2}|\.\d{1,2})$/.test(clean) ? Number(clean) : null;
}

const TIMEOUT_MS = 60_000;

export async function callApi<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  // Without a limit, a request that never answers would leave the page silent.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    response = await fetch(`/api/profit-loss/carnival/${path}`, {
      cache: 'no-store',
      signal: controller.signal,
      ...init,
    });
  } catch {
    if (!controller.signal.aborted) throw new ApiError('Unable to reach the server. Please try again.');
    throw new ApiError(
      init?.method
        ? 'The server did not answer in time. It may still have been saved: reload the page and check before trying again.'
        : 'The server did not answer in time. Please try again.'
    );
  } finally {
    clearTimeout(timer);
  }
  const payload = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: string;
    details?: string[];
    more?: number;
  };
  if (response.status === 401) window.dispatchEvent(new Event(LOCKED_EVENT));
  if (!response.ok) {
    const details = Array.isArray(payload.details) ? payload.details : [];
    if (payload.more) details.push(`...and ${payload.more} more.`);
    throw new ApiError(payload.error ?? 'Something went wrong. Please try again.', details);
  }
  return payload.data as T;
}

export const sendJson = <T,>(path: string, method: 'POST' | 'PUT', body: unknown) =>
  callApi<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Loads data for a path and reloads when the path changes. */
export function useCarnivalData<T>(path: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T | null; error: string | null } | null>(null);
  const key = `${path}#${version}`;

  useEffect(() => {
    let active = true;
    callApi<T>(path).then(
      (data) => active && setResult({ key, data, error: null }),
      (error: Error) => active && setResult({ key, data: null, error: error.message })
    );
    return () => {
      active = false;
    };
  }, [path, key]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const samePath = result?.key.startsWith(`${path}#`) ?? false;
  return {
    // Old figures are kept during a reload, but never shown for another period.
    data: samePath ? (result?.data ?? null) : null,
    error: result?.key === key ? result.error : null,
    isLoading: result?.key !== key,
    reload,
  };
}

export function Card({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          {description ? <p className="mt-0.5 text-xs text-slate-500">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function PageHeader({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-600">Profit &amp; Loss</p>
      <h1 className="mt-1 text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
      {children}
    </section>
  );
}

export type Notice = { kind: 'success' | 'error'; text: string; details?: string[] } | null;

export const toNotice = (error: unknown): Notice => ({
  kind: 'error',
  text: error instanceof Error ? error.message : 'Something went wrong.',
  details: error instanceof ApiError ? error.details : undefined,
});

export function NoticeBox({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const ok = notice.kind === 'success';
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return (
    <div
      role={ok ? 'status' : 'alert'}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
        ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'
      }`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p>{notice.text}</p>
        {notice.details?.length ? (
          <ul className="mt-1 list-disc pl-4 text-xs">
            {notice.details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

export function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={tab.value === value}
          onClick={() => onChange(tab.value)}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab.value === value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

export function Modal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <h2 className="mb-4 text-lg font-bold text-slate-900">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** A link that looks like an outline button. */
export const linkButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-100';

/** Column header and cell classes shared by the P&L tables. */
export const th = 'py-2.5 pr-4 text-xs uppercase text-slate-500';
export const td = 'py-2.5 pr-4';
export const num = 'text-right tabular-nums whitespace-nowrap';
````

### Tests

#### `tests/carnival-pl.test.ts`

<!-- file: tests/carnival-pl.test.ts -->
````ts
/**
 * Carnival P&L calculation tests. Run with: npm test
 *
 * The November case uses POS sales per activity (2026-12-20 backup) and the expense
 * figures of the "November P&L" workbook.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { amendStatement, buildCarnivalReport, isIsoDate, listDays, monthRange, rateOn } from '../lib/carnival-pl';
import type {
  CarnivalDailyEntry,
  CarnivalExpenseCategory,
  CarnivalExpenseEntry,
  CarnivalGame,
  CarnivalPosSale,
} from '../types/carnival-pl';

const START = '2026-09-01';

function game(
  name: string,
  share: number,
  activities: string[] = [],
  extra: Partial<CarnivalGame> & { sponsorship?: number } = {}
): CarnivalGame {
  const { sponsorship = 0, ...rest } = extra;
  return {
    id: name,
    name,
    share_basis: 'game_income',
    display_order: 10,
    disabled_from: null,
    notes: null,
    activity_ids: activities,
    vendor_name: null,
    rates: [
      { id: `${name}-r`, effective_from: START, revenue_share_percent: share, sponsorship_percent: sponsorship },
    ],
    ...rest,
  };
}

function category(
  name: string,
  group: CarnivalExpenseCategory['expense_group'],
  percent?: number
): CarnivalExpenseCategory {
  return {
    id: name,
    name,
    expense_group: group,
    calc_method: percent === undefined ? 'manual' : 'percent_card',
    display_order: 10,
    disabled_from: null,
    rates: percent === undefined ? [] : [{ id: `${name}-r`, effective_from: START, percent }],
  };
}

const sale = (date: string, activity_id: string, amount: number, card_amount = 0): CarnivalPosSale => ({
  date,
  activity_id,
  amount,
  card_amount,
  tickets: 1,
});

const expense = (category_id: string, amount: number, start: string, end = start): CarnivalExpenseEntry => ({
  id: `${category_id}-${start}`,
  category_id,
  amount,
  period_start: start,
  period_end: end,
  description: null,
});

const entry = (game_id: string, entry_date: string, values: Partial<CarnivalDailyEntry>): CarnivalDailyEntry => ({
  game_id,
  entry_date,
  income: null,
  card_income: null,
  expense_adjustment: 0,
  note: null,
  source: 'manual',
  ...values,
});

const VENUE = game('Port City', 8, [], { share_basis: 'total_income', sponsorship: 8 });
const TAX = [{ id: 't', effective_from: START, percent: 15 }];
const base = { categories: [], taxRates: TAX, entries: [], expenses: [] };

// ---------------------------------------------------------------------------
// November 2026
// ---------------------------------------------------------------------------
const NOV = monthRange('2026-11');

function november(dcEventsShare: number, facePaintingShare: number) {
  const income: Array<[string, number]> = [
    ['Emerging Media', 1086500],
    ['AVR', 569500],
    ['AVR - Cricket', 19000],
    ['Train', 399000],
    ['DC Events', 409500],
    ['Ammar', 253500],
    ['Red and Pink', 337500],
    ['RC Car', 115000],
    ['Face Painting', 111500],
    ['Own Games', 2108000],
  ];
  const shares: Record<string, number> = {
    'Emerging Media': 30,
    AVR: 35,
    'AVR - Cricket': 40,
    Train: 60,
    'DC Events': dcEventsShare,
    Ammar: 50,
    'Red and Pink': 50,
    'RC Car': 60,
    'Face Painting': facePaintingShare,
    'Own Games': 0,
  };
  // Spread each game over two days so the month is really added up from days.
  const sales = income.flatMap(([name, amount]) => [
    sale('2026-11-07', name, amount * 0.25),
    sale('2026-11-21', name, amount * 0.75),
  ]);

  return buildCarnivalReport({
    ...NOV,
    games: [VENUE, ...income.map(([name]) => game(name, shares[name], [name]))],
    categories: [
      category('Salaries', 'admin'),
      category('Card Commission', 'admin'),
      category('Electricity', 'admin'),
      category('Repair', 'admin'),
      category('Security', 'admin'),
      category('Telecom', 'admin'),
      category('Bank Charges', 'finance'),
    ],
    taxRates: TAX,
    sales,
    entries: [],
    expenses: [
      expense('Salaries', 1524456.98, NOV.from, NOV.to),
      expense('Card Commission', 34905.25, NOV.from, NOV.to),
      expense('Electricity', 182984.16, NOV.from, NOV.to),
      expense('Repair', 275600, NOV.from, NOV.to),
      expense('Security', 183000, NOV.from, NOV.to),
      expense('Telecom', 1598, NOV.from, NOV.to),
      expense('Bank Charges', 675, NOV.from, NOV.to),
    ],
  });
}

test('November: matches the workbook with the percentages it really used', () => {
  // The workbook amount for DC Events is 60% of its sales (the label says 70%),
  // and it has no amount for Face Painting.
  const { statement: s, months } = november(60, 0);
  const line = (label: string) => s.direct_lines.find((l) => l.label === label)?.amount;

  assert.equal(s.total_income, 5409000);
  assert.equal(line('Port City - Revenue Share'), 432720);
  assert.equal(line('Port City - Sponsorship'), 432720);
  assert.equal(line('Emerging Media - Revenue Share'), 325950);
  assert.equal(line('AVR - Revenue Share'), 199325);
  assert.equal(line('AVR - Cricket - Revenue Share'), 7600);
  assert.equal(line('Train - Revenue Share'), 239400);
  assert.equal(line('DC Events - Revenue Share'), 245700);
  assert.equal(line('Ammar - Revenue Share'), 126750);
  assert.equal(line('Red and Pink - Revenue Share'), 168750);
  assert.equal(line('RC Car - Revenue Share'), 69000);
  assert.equal(s.gross_profit, 3161085);
  assert.equal(s.total_admin, 2202544.39);
  assert.equal(s.total_finance, 675);
  assert.equal(s.net_before_tax, 957865.61);
  assert.equal(s.tax, 143679.84);
  assert.equal(s.net_after_tax, 814185.77);
  assert.equal(s.net_before_tax_margin?.toFixed(6), '0.177087');
  assert.equal(s.net_after_tax_margin?.toFixed(6), '0.150524');
  assert.equal(months.length, 1);
  assert.equal(months[0].net_after_tax, s.net_after_tax);
});

test('November: DC Events at 70% and Face Painting at 50% cost 96,700 more', () => {
  const { statement: s } = november(70, 50);
  assert.equal(s.gross_profit, 3161085 - 40950 - 55750);
  assert.equal(s.net_before_tax, 861165.61);
  assert.equal(s.tax, 129174.84);
});

test('November: the daily rows add up to the month', () => {
  const { statement: s, days } = november(60, 0);
  assert.equal(days.length, 30);
  const sum = (key: 'total_income' | 'gross_profit' | 'net_before_tax' | 'tax' | 'net_after_tax') =>
    days.reduce((total, d) => total + d[key], 0);
  assert.equal(sum('total_income'), s.total_income);
  // Each day is rounded to cents, so allow one cent per line per day.
  for (const key of ['gross_profit', 'net_before_tax', 'tax', 'net_after_tax'] as const) {
    assert.ok(Math.abs(sum(key) - s[key]) < 1, `${key}: ${sum(key)} vs ${s[key]}`);
  }
});

// ---------------------------------------------------------------------------
// One sample day, worked out by hand
// ---------------------------------------------------------------------------
test('sample day: every step', () => {
  const { statement: s, days } = buildCarnivalReport({
    from: '2026-11-14',
    to: '2026-11-14',
    games: [VENUE, game('AVR', 35, ['bouncer']), game('Own', 0, ['disco'])],
    categories: [category('Card Commission', 'admin', 2.15), category('Security', 'admin'), category('Bank', 'finance')],
    taxRates: TAX,
    sales: [sale('2026-11-14', 'bouncer', 40000, 10000), sale('2026-11-14', 'disco', 60000, 30000)],
    entries: [entry('AVR', '2026-11-14', { expense_adjustment: 500 })],
    // 30,000 over November = 1,000 a day
    expenses: [expense('Security', 30000, '2026-11-01', '2026-11-30'), expense('Bank', 25, '2026-11-14')],
  });

  assert.equal(s.total_income, 100000);
  assert.equal(s.total_direct, 8000 + 8000 + 14000 + 500);
  assert.equal(s.gross_profit, 69500);
  assert.equal(s.gross_margin, 0.695);
  assert.equal(s.total_admin, 860 + 1000);
  assert.equal(s.total_finance, 25);
  assert.equal(s.net_before_tax, 67615);
  assert.equal(s.tax, 10142.25);
  assert.equal(s.net_after_tax, 57472.75);
  assert.equal(days[0].net_after_tax, 57472.75);

  const avr = s.games.find((g) => g.name === 'AVR');
  assert.equal(avr?.direct_cost, 14500);
  assert.equal(avr?.gross_profit, 25500);
});

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
test('an entered income replaces POS sales, zero included; without one POS is used', () => {
  const run = (entries: CarnivalDailyEntry[]) =>
    buildCarnivalReport({
      ...base,
      from: '2026-11-14',
      to: '2026-11-14',
      games: [game('A', 50, ['a'])],
      sales: [sale('2026-11-14', 'a', 1000, 400)],
      entries,
    }).statement;

  assert.equal(run([]).total_income, 1000);
  assert.equal(run([entry('A', '2026-11-14', { income: 1500, card_income: 700 })]).total_income, 1500);
  assert.equal(run([entry('A', '2026-11-14', { income: 1500, card_income: 700 })]).card_income, 700);
  assert.equal(run([entry('A', '2026-11-14', { income: 0 })]).total_income, 0);
  assert.equal(run([entry('A', '2026-11-14', { income: 0 })]).card_income, 0);
  assert.equal(run([entry('A', '2026-11-14', { expense_adjustment: 10 })]).total_income, 1000);
});

test('a new percentage does not change earlier days', () => {
  const g = game('A', 30, ['a']);
  g.rates.push({ id: 'r2', effective_from: '2026-11-15', revenue_share_percent: 40, sponsorship_percent: 0 });
  const { days, statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-14',
    to: '2026-11-15',
    games: [g],
    sales: [sale('2026-11-14', 'a', 1000), sale('2026-11-15', 'a', 1000)],
  });
  assert.deepEqual(days.map((d) => d.total_direct), [300, 400]);
  assert.equal(statement.games[0].percent_label, '30% / 40%');
});

test('tax is per month: a losing month pays none and does not reduce another month', () => {
  const { statement: s, months, days } = buildCarnivalReport({
    ...base,
    from: '2026-10-01',
    to: '2026-11-30',
    games: [game('A', 0, ['a'])],
    categories: [category('Repair', 'admin')],
    sales: [sale('2026-10-10', 'a', 1000), sale('2026-11-10', 'a', 1000)],
    expenses: [expense('Repair', 5000, '2026-10-12'), expense('Repair', 200, '2026-11-12')],
  });
  assert.deepEqual(months.map((m) => m.tax), [0, 120]);
  assert.equal(s.tax, 120);
  assert.equal(s.net_before_tax, -3200);
  assert.equal(s.net_after_tax, -3320);
  // The losing day in November offsets the winning one: 150 - 30 = 120.
  assert.equal(days.reduce((t, d) => t + d.tax, 0), 120);
});

test('unassigned POS sales are counted as income and reported', () => {
  const { statement: s } = buildCarnivalReport({
    ...base,
    from: '2026-11-14',
    to: '2026-11-14',
    games: [VENUE],
    sales: [sale('2026-11-14', 'unknown', 1000)],
  });
  assert.equal(s.total_income, 1000);
  assert.equal(s.total_direct, 160);
  assert.equal(s.games.at(-1)?.name, 'Not assigned to a game');
  assert.match(s.warnings[0], /not assigned/);
});

test('a disabled venue charge stops from its date; a disabled game keeps its share', () => {
  const { days, statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-14',
    to: '2026-11-15',
    games: [{ ...VENUE, disabled_from: '2026-11-15' }, game('A', 50, ['a'], { disabled_from: '2026-11-15' })],
    sales: [sale('2026-11-14', 'a', 1000), sale('2026-11-15', 'a', 1000)],
  });
  assert.deepEqual(days.map((d) => d.total_direct), [660, 500]);
  assert.ok(statement.warnings.some((w) => /disabled/.test(w)));
});

test('an expense is spread over its period, and only the days in range count', () => {
  const { statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-01',
    to: '2026-11-10',
    games: [],
    categories: [category('Salaries', 'admin')],
    sales: [],
    expenses: [expense('Salaries', 300, '2026-11-01', '2026-11-30')],
  });
  assert.equal(statement.total_admin, 100);
  assert.equal(statement.gross_margin, null);
  assert.equal(statement.tax, 0);
});

test('tax is 15% until a rate is saved, then the saved rate applies from its date', () => {
  const run = (taxRates: typeof TAX) =>
    buildCarnivalReport({
      ...base,
      taxRates,
      from: '2026-10-01',
      to: '2026-11-30',
      games: [game('A', 0, ['a'])],
      sales: [sale('2026-10-10', 'a', 1000), sale('2026-11-10', 'a', 1000)],
    }).months.map((m) => m.tax);
  assert.deepEqual(run([]), [150, 150]);
  assert.deepEqual(run([{ id: 'n', effective_from: '2026-11-01', percent: 30 }]), [150, 300]);
});

test('game lines carry their vendor, and only hand-entered categories can be entered', () => {
  const { statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-01',
    to: '2026-11-28',
    games: [game('A', 0, ['a'], { vendor_name: 'Vendor 1' })],
    categories: [category('Salaries', 'admin'), category('Commission', 'admin', 2)],
    sales: [sale('2026-11-10', 'a', 1000), sale('2026-11-10', 'other', 500)],
    // Entered for exactly the statement's dates: shown exactly as typed.
    expenses: [
      { id: 'e', category_id: 'Salaries', period_start: '2026-11-01', period_end: '2026-11-28', amount: 100000.01, description: null },
    ],
  });
  assert.deepEqual(statement.games.map((g) => [g.name, g.vendor_name]), [
    ['A', 'Vendor 1'],
    ['Not assigned to a game', null],
  ]);
  const line = (label: string) => statement.admin_lines.find((l) => l.label === label);
  assert.equal(line('Salaries')?.manual_category_id, 'Salaries');
  assert.equal(line('Salaries')?.amount, 100000.01);
  assert.equal(line('Commission')?.manual_category_id, undefined);
});

test('editing a snapshot works out every total again', () => {
  const { statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-01',
    to: '2026-11-30',
    games: [game('A', 30, ['a'])],
    categories: [category('Salaries', 'admin')],
    sales: [sale('2026-11-10', 'a', 100000)],
  });
  const none = { incomes: {}, lines: {}, tax: null };
  assert.deepEqual(amendStatement(statement, none), statement);

  const edited = amendStatement(statement, { ...none, incomes: { A: 200000 }, lines: { 'share:A': 60000, 'category:Salaries': 40000 } });
  assert.equal(edited.gross_profit, 140000);
  assert.equal(edited.games[0].direct_cost, 60000);
  assert.equal(edited.net_before_tax, 100000);
  assert.equal(edited.tax, 15000);
  assert.equal(edited.net_after_tax, 85000);
  assert.equal(amendStatement(statement, { ...none, tax: 1 }).net_after_tax, 69999);
  assert.equal(amendStatement(statement, { ...none, lines: { 'category:Salaries': 90000 } }).tax, 0);
});

test('dates', () => {
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(listDays('2026-12-31', '2027-01-01'), ['2026-12-31', '2027-01-01']);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('2026-13-01'), false);
  assert.equal(isIsoDate('2026-11-30'), true);
  assert.equal(rateOn([{ effective_from: '2026-11-02' }], '2026-11-01'), null);
});
````

---

## 12. Shared code, only if missing

A similar system probably has these already. **Keep its own versions** and check that they export these names:

| File | Names used by the module |
|---|---|
| `lib/constants.ts` | `ERROR_CODES`, `HTTP_STATUS`, `RATE_LIMITS` (`LOGIN`, `READ_OPERATIONS`, `ADMIN_MUTATIONS`), `TIMEZONE_COLOMBO` |
| `lib/errors.ts` | `ApiErrorBase`, `ConflictError`, `NotFoundError`, `RateLimitError`, `UnauthorizedError`, `ValidationError`, `toApiError` |
| `lib/rateLimit.ts` | `rateLimit` |
| `lib/schemas.ts` | `validateInput` |
| `lib/dateUtils.ts` | `formatColomboDate`, `formatColomboDateTime`, `parseColomboDate` |
| `lib/supabase-server.ts` | `supabaseServer` (service role), `createSupabaseServerClient` (logged-in user) |
| `lib/export-helpers.ts` | `buildReportFilename`, `createExcelBufferSheets` |
| `lib/utils.ts` | `cn` |
| `components/ui/button.tsx` | `Button` with `variant` `default`, `outline`, `destructive` and `size` `sm` |

`lib/supabase-server.ts` also imports the `Database` type from `types/database.ts`, which is different in each system.

#### `lib/schemas.ts`

The project's file has many other schemas; only this function is used here.

<!-- file: lib/schemas.ts -->
````ts
import { z } from 'zod';

export function validateInput<T>(
  schema: z.ZodSchema<T>,
  input: unknown
): { valid: true; data: T } | { valid: false; errors: string[] } {
  const result = schema.safeParse(input);

  if (result.success) {
    return { valid: true, data: result.data };
  }

  const errors = result.error.issues.map((issue) => {
    const path = issue.path.join('.');
    return `${path}: ${issue.message}`;
  });

  return { valid: false, errors };
}
````

#### `lib/constants.ts`

<!-- file: lib/constants.ts -->
````ts
/**
 * Application Constants
 * Centralized constants for the carnival POS system
 */

// Activity pricing defaults
export const ACTIVITY_PRICES = {
  LOCAL_DEFAULT: 500.0,
  FOREIGN_DEFAULT: 750.0,
} as const;

// Token generation
export const TOKEN_PREFIX = 'CWPCCMB' as const;
export const TOKEN_MAX_VALUE = 9999;
export const TOKEN_PADDING = 4;

// Price types
export const PRICE_TYPES = ['local', 'foreign'] as const;

// Ticket exchange split templates. A ticket whose amount equals `forAmount`
// may be exchanged for one new ticket per denomination; the server re-derives
// all amounts from the template so total value is conserved by construction.
export const EXCHANGE_SPLIT_TEMPLATES = {
  '3x500': { forAmount: 1500, denominations: [500, 500, 500], label: '3 × LKR 500' },
  '1000+500': { forAmount: 1500, denominations: [1000, 500], label: 'LKR 1,000 + LKR 500' },
  '2x500': { forAmount: 1000, denominations: [500, 500], label: '2 × LKR 500' },
} as const;

export type ExchangeSplitOption = keyof typeof EXCHANGE_SPLIT_TEMPLATES;

// Debouncing
export const DEBOUNCE_TAP_MS = 300;

// Performance targets (milliseconds)
export const POS_LOAD_TARGET_MS = 300;
export const PRINT_TARGET_MS = 2000;

// Timeouts (milliseconds)
export const TIMEOUTS = {
  PRINTER_CONNECTION: 5000,
  PRINT_JOB: 10000,
  API_REQUEST: 30000,
  PRINTER_DISCOVERY: 5000,
  SESSION: 8 * 60 * 60 * 1000, // 8 hours
} as const;

// Rate limits (requests per time window)
export const RATE_LIMITS = {
  LOGIN: { attempts: 5, windowMs: 15 * 60 * 1000 }, // 5 attempts per 15 min
  PRINT: { attempts: 10, windowMs: 60 * 1000 }, // 10 per minute
  REPORT_EXPORT: { attempts: 5, windowMs: 60 * 60 * 1000 }, // 5 per hour
  ADMIN_MUTATIONS: { attempts: 30, windowMs: 60 * 1000 }, // 30 per minute
  READ_OPERATIONS: { attempts: 120, windowMs: 60 * 1000 }, // 120 per minute
} as const;

// Error codes
export const ERROR_CODES = {
  // Auth
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  SESSION_EXPIRED: 'SESSION_EXPIRED',

  // Validation
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_INPUT: 'INVALID_INPUT',
  MISSING_REQUIRED_FIELD: 'MISSING_REQUIRED_FIELD',

  // Resource
  NOT_FOUND: 'NOT_FOUND',
  RESOURCE_CONFLICT: 'RESOURCE_CONFLICT',
  DUPLICATE_ENTRY: 'DUPLICATE_ENTRY',

  // Database
  DATABASE_ERROR: 'DATABASE_ERROR',
  TRANSACTION_FAILED: 'TRANSACTION_FAILED',
  RLS_POLICY_VIOLATION: 'RLS_POLICY_VIOLATION',

  // Printer
  PRINTER_NOT_FOUND: 'PRINTER_NOT_FOUND',
  PRINTER_OFFLINE: 'PRINTER_OFFLINE',
  PRINTER_DISCOVERY_FAILED: 'PRINTER_DISCOVERY_FAILED',
  PRINT_FAILED: 'PRINT_FAILED',
  PRINT_TIMEOUT: 'PRINT_TIMEOUT',

  // Rate limiting
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',

  // Server
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

// HTTP Status Codes
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

// Printer discovery default ports
export const PRINTER_DISCOVERY_PORTS = [9100, 515, 631];

// Date/Time
export const TIMEZONE_COLOMBO = 'Asia/Colombo';
export const DATE_FORMAT = 'dd-MM-yyyy';
export const TIME_FORMAT = 'hh:mm:ss a';
export const DATETIME_FORMAT = 'dd-MM-yyyy hh:mm:ss a';

// UI/UX
export const TOAST_DURATION_MS = 5000;
export const LOADING_SPINNER_SIZE = 'lg';

// Pagination
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 500;

// ESC/POS Printer
export const ESCPOS_CONFIG = {
  WIDTH_CHARS: 32,
  TITLE_SIZE: 2,
  NORMAL_SIZE: 1,
  SMALL_SIZE: 1,
} as const;
````

#### `lib/errors.ts`

<!-- file: lib/errors.ts -->
````ts
/**
 * Custom Error Classes
 * Hierarchy of errors for the carnival POS system
 */

import { HTTP_STATUS, ERROR_CODES } from './constants';

/**
 * Base API Error class
 */
export class ApiErrorBase extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      details: this.details,
      timestamp: new Date().toISOString(),
    };
  }
}

/**
 * 401 Unauthorized - Missing or invalid credentials
 */
export class UnauthorizedError extends ApiErrorBase {
  constructor(message = 'Unauthorized', details?: Record<string, unknown>) {
    super(
      message,
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.UNAUTHORIZED,
      details
    );
  }
}

/**
 * 403 Forbidden - Authenticated but lacks permission
 */
export class ForbiddenError extends ApiErrorBase {
  constructor(message = 'Forbidden', details?: Record<string, unknown>) {
    super(
      message,
      HTTP_STATUS.FORBIDDEN,
      ERROR_CODES.FORBIDDEN,
      details
    );
  }
}

/**
 * 404 Not Found - Resource doesn't exist
 */
export class NotFoundError extends ApiErrorBase {
  constructor(resource: string, id?: string) {
    const message = id ? `${resource} with id ${id} not found` : `${resource} not found`;
    super(
      message,
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.NOT_FOUND,
      { resource, id }
    );
  }
}

/**
 * 400 Validation Error - Invalid input data
 */
export class ValidationError extends ApiErrorBase {
  constructor(
    message = 'Validation failed',
    details?: Record<string, unknown> | string[]
  ) {
    const normalizedDetails = Array.isArray(details)
      ? { errors: details }
      : details;
    super(
      message,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
      normalizedDetails
    );
  }
}

/**
 * 500 Print Error - Printer or print job failure
 */
export class PrintError extends ApiErrorBase {
  constructor(
    message = 'Print failed',
    public readonly transactionId?: string,
    details?: Record<string, unknown>
  ) {
    super(
      message,
      HTTP_STATUS.SERVER_ERROR,
      ERROR_CODES.PRINT_FAILED,
      { transactionId, ...details }
    );
  }
}

/**
 * 500 Database Error - Database operation failure
 */
export class DatabaseError extends ApiErrorBase {
  constructor(
    message = 'Database operation failed',
    details?: Record<string, unknown>
  ) {
    super(
      message,
      HTTP_STATUS.SERVER_ERROR,
      ERROR_CODES.DATABASE_ERROR,
      details
    );
  }
}

/**
 * 500 Printer Discovery Error - Printer not found during discovery
 */
export class PrinterDiscoveryError extends ApiErrorBase {
  constructor(
    message = 'Printer discovery failed',
    public readonly attemptedIPs?: string[],
    details?: Record<string, unknown>
  ) {
    super(
      message,
      HTTP_STATUS.SERVER_ERROR,
      ERROR_CODES.PRINTER_DISCOVERY_FAILED,
      { attemptedIPs, ...details }
    );
  }
}

/**
 * 429 Rate Limit Error - Too many requests
 */
export class RateLimitError extends ApiErrorBase {
  constructor(
    message = 'Too many requests',
    public readonly retryAfterSeconds?: number,
    details?: Record<string, unknown>
  ) {
    super(
      message,
      HTTP_STATUS.RATE_LIMITED,
      ERROR_CODES.RATE_LIMIT_EXCEEDED,
      { retryAfterSeconds, ...details }
    );
  }
}

/**
 * 409 Conflict Error - Resource already exists or state conflict
 */
export class ConflictError extends ApiErrorBase {
  constructor(
    message = 'Resource conflict',
    details?: Record<string, unknown>
  ) {
    super(
      message,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.RESOURCE_CONFLICT,
      details
    );
  }
}

/**
 * Type guard to check if error is ApiErrorBase
 */
export function isApiError(error: unknown): error is ApiErrorBase {
  return error instanceof ApiErrorBase;
}

/**
 * Type guard to check if error is an Error
 */
export function isError(error: unknown): error is Error {
  return error instanceof Error;
}

/**
 * Convert any error to ApiErrorBase for consistent handling
 */
export function toApiError(error: unknown): ApiErrorBase {
  if (error instanceof ApiErrorBase) {
    return error;
  }

  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    const message = typeof record.message === 'string' ? record.message : 'Database operation failed';
    const statusCandidate =
      typeof record.status === 'number'
        ? record.status
        : typeof record.statusCode === 'number'
          ? record.statusCode
          : null;

    const statusCode =
      statusCandidate && statusCandidate >= 400 && statusCandidate <= 599
        ? statusCandidate
        : HTTP_STATUS.SERVER_ERROR;

    const code = typeof record.code === 'string' ? record.code : ERROR_CODES.DATABASE_ERROR;

    return new ApiErrorBase(message, statusCode, code, {
      details: record.details,
      hint: record.hint,
      raw: record,
    });
  }

  if (error instanceof Error) {
    return new ApiErrorBase(
      error.message,
      HTTP_STATUS.SERVER_ERROR,
      ERROR_CODES.INTERNAL_SERVER_ERROR,
      { originalError: error.name }
    );
  }
  return new ApiErrorBase(
    'An unexpected error occurred',
    HTTP_STATUS.SERVER_ERROR,
    ERROR_CODES.INTERNAL_SERVER_ERROR,
    { error: String(error) }
  );
}
````

#### `lib/rateLimit.ts`

<!-- file: lib/rateLimit.ts -->
````ts
type RateLimitRecord = {
  count: number;
  resetAt: number;
};

const store = new Map<string, RateLimitRecord>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || now > existing.resetAt) {
    store.set(key, {
      count: 1,
      resetAt: now + windowMs,
    });
    return true;
  }

  if (existing.count >= limit) {
    return false;
  }

  existing.count += 1;
  return true;
}
````

#### `lib/dateUtils.ts`

<!-- file: lib/dateUtils.ts -->
````ts
/**
 * Date/Time Utilities
 * Handle UTC ↔ Asia/Colombo timezone conversions
 */

import {
  formatInTimeZone,
  toZonedTime,
  fromZonedTime,
} from 'date-fns-tz';
import { format, parse } from 'date-fns';
import { TIMEZONE_COLOMBO, DATE_FORMAT, TIME_FORMAT, DATETIME_FORMAT } from './constants';

/**
 * Get current dates/times in both UTC and Colombo timezone
 */
export function getColomboDates() {
  const utcNow = new Date();
  const colomboNow = toZonedTime(utcNow, TIMEZONE_COLOMBO);

  return {
    utcNow,
    colomboNow,
    colomboDateStr: formatInTimeZone(utcNow, TIMEZONE_COLOMBO, DATE_FORMAT),
    colomboTimeStr: formatInTimeZone(utcNow, TIMEZONE_COLOMBO, TIME_FORMAT),
    colomboDateTimeStr: formatInTimeZone(
      utcNow,
      TIMEZONE_COLOMBO,
      DATETIME_FORMAT
    ),
  };
}

/**
 * Format a date for token generation (YYYYMMDD)
 */
export function formatTokenDate(date: Date = new Date()): string {
  return formatInTimeZone(date, TIMEZONE_COLOMBO, 'yyyyMMdd');
}

/**
 * Format a date in Colombo timezone with custom format
 */
export function formatColomboDate(
  date: Date,
  fmt: string = DATE_FORMAT
): string {
  return formatInTimeZone(date, TIMEZONE_COLOMBO, fmt);
}

/**
 * Format a date/time in Colombo timezone
 */
export function formatColomboDateTime(
  date: Date,
  fmt: string = DATETIME_FORMAT
): string {
  return formatInTimeZone(date, TIMEZONE_COLOMBO, fmt);
}

/**
 * Get the start of the day in Colombo timezone (in UTC)
 */
export function getColomboStartOfDay(date: Date = new Date()): Date {
  const colomboDate = toZonedTime(date, TIMEZONE_COLOMBO);
  colomboDate.setHours(0, 0, 0, 0);
  return fromZonedTime(colomboDate, TIMEZONE_COLOMBO);
}

/**
 * Get the end of the day in Colombo timezone (in UTC)
 */
export function getColomboEndOfDay(date: Date = new Date()): Date {
  const colomboDate = toZonedTime(date, TIMEZONE_COLOMBO);
  colomboDate.setHours(23, 59, 59, 999);
  return fromZonedTime(colomboDate, TIMEZONE_COLOMBO);
}

/**
 * Parse a date string in Colombo timezone to UTC
 */
export function parseColomboDate(
  dateStr: string,
  fmt: string = DATE_FORMAT
): Date {
  const parsed = parse(dateStr, fmt, new Date());
  return fromZonedTime(parsed, TIMEZONE_COLOMBO);
}

/**
 * Compute the UTC instants for a shift window expressed in Colombo time.
 * When endTime <= startTime the window crosses midnight, so the end date is
 * toDate + 1 day (e.g. 16:00 -> 02:00 means "until 02:00 the next morning";
 * equal times mean a full 24h window).
 */
export function computeShiftWindowUtc(
  fromDate: string,
  toDate: string,
  startTime: string,
  endTime: string
): { startUtc: Date; endUtc: Date; endDateLocal: string } {
  const startUtc = parseColomboDate(`${fromDate} ${startTime}`, 'yyyy-MM-dd HH:mm');

  let endDateLocal = toDate;

  if (endTime <= startTime) {
    const parsedToDate = parse(toDate, 'yyyy-MM-dd', new Date());
    parsedToDate.setDate(parsedToDate.getDate() + 1);
    endDateLocal = format(parsedToDate, 'yyyy-MM-dd');
  }

  const endUtc = parseColomboDate(`${endDateLocal} ${endTime}`, 'yyyy-MM-dd HH:mm');

  if (!(endUtc > startUtc)) {
    throw new Error('Invalid shift window: end must be after start');
  }

  return { startUtc, endUtc, endDateLocal };
}

/**
 * Convert UTC date to Colombo timezone (returns Date object in local zone)
 */
export function utcToColombo(date: Date): Date {
  return toZonedTime(date, TIMEZONE_COLOMBO);
}

/**
 * Convert Colombo timezone date to UTC
 */
export function colomboToUtc(date: Date): Date {
  return fromZonedTime(date, TIMEZONE_COLOMBO);
}

/**
 * Get ISO string of current time (UTC)
 */
export function getNowISO(): string {
  return new Date().toISOString();
}

/**
 * Check if a date is today in Colombo timezone
 */
export function isColomboToday(date: Date): boolean {
  const dateInColombo = formatInTimeZone(date, TIMEZONE_COLOMBO, 'yyyyMMdd');
  const todayInColombo = formatInTimeZone(
    new Date(),
    TIMEZONE_COLOMBO,
    'yyyyMMdd'
  );
  return dateInColombo === todayInColombo;
}
````

#### `lib/supabase-server.ts`

<!-- file: lib/supabase-server.ts -->
````ts
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

import type { Database } from '@/types/database';

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceRoleKey) {
    throw new Error(
      'Missing Supabase environment variables: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY'
    );
  }

  return { url, anonKey, serviceRoleKey };
}

export async function createSupabaseServerClient() {
  const { url, anonKey } = getSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // setAll can be called from Server Components where mutating cookies is not available.
        }
      },
    },
  });
}

const { url, serviceRoleKey } = getSupabaseConfig();

export const supabaseServer = createClient<Database>(url, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
  db: {
    schema: 'public',
  },
});
````

#### `lib/export-helpers.ts`

<!-- file: lib/export-helpers.ts -->
````ts
import * as XLSX from 'xlsx';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

import { formatColomboDate, formatColomboDateTime } from './dateUtils';

export type ExportRowValue = string | number | boolean | null | undefined;
export type ExportRow = Record<string, ExportRowValue>;

function normalizeRows(rows: ExportRow[]): Record<string, string | number | boolean>[] {
  return rows.map((row) => {
    const normalized: Record<string, string | number | boolean> = {};

    for (const [key, value] of Object.entries(row)) {
      normalized[key] = value ?? '';
    }

    return normalized;
  });
}

export function buildReportFilename(prefix: string, extension: 'xlsx' | 'pdf'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9-_]/g, '-').toLowerCase();
  const timestamp = formatColomboDate(new Date(), 'yyyy-MM-dd-HH-mm-ss');
  return `${safePrefix}-${timestamp}.${extension}`;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy.buffer;
}

export type ExportSheet = {
  name: string;
  rows: ExportRow[];
};

export function createExcelBufferSheets(sheets: ExportSheet[]): ArrayBuffer {
  const workbook = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const worksheet = XLSX.utils.json_to_sheet(normalizeRows(sheet.rows));
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31));
  }

  const arrayBuffer = XLSX.write(workbook, {
    type: 'array',
    bookType: 'xlsx',
    compression: true,
  });

  return toArrayBuffer(new Uint8Array(arrayBuffer as ArrayBufferLike));
}

export function createExcelBuffer(rows: ExportRow[], sheetName: string): ArrayBuffer {
  return createExcelBufferSheets([{ name: sheetName, rows }]);
}

export async function createPdfBuffer(title: string, rows: ExportRow[]): Promise<ArrayBuffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page = pdf.addPage([842, 595]);
  const margin = 40;
  const lineHeight = 15;
  const baseFontSize = 10;
  let cursorY = page.getHeight() - margin;

  const newPage = () => {
    page = pdf.addPage([842, 595]);
    cursorY = page.getHeight() - margin;
  };

  page.drawText(title, {
    x: margin,
    y: cursorY,
    size: 16,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.1),
  });
  cursorY -= 24;

  page.drawText(`Generated at: ${formatColomboDateTime(new Date())} (Sri Lanka)`, {
    x: margin,
    y: cursorY,
    size: 9,
    font,
    color: rgb(0.35, 0.35, 0.35),
  });
  cursorY -= 20;

  if (rows.length === 0) {
    page.drawText('No data available for selected filters.', {
      x: margin,
      y: cursorY,
      size: baseFontSize,
      font,
      color: rgb(0.2, 0.2, 0.2),
    });
  }

  rows.forEach((row, index) => {
    const entries = Object.entries(row).map(([key, value]) => `${key}: ${value ?? ''}`).join(' | ');
    const line = `${index + 1}. ${entries}`;

    if (cursorY <= margin + lineHeight) {
      newPage();
    }

    page.drawText(line.slice(0, 1500), {
      x: margin,
      y: cursorY,
      size: baseFontSize,
      font,
      color: rgb(0.15, 0.15, 0.15),
      maxWidth: page.getWidth() - margin * 2,
      lineHeight,
    });

    cursorY -= lineHeight;
  });

  const bytes = await pdf.save();
  return toArrayBuffer(bytes);
}
````

#### `lib/utils.ts`

<!-- file: lib/utils.ts -->
````ts
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
````

#### `components/ui/button.tsx`

<!-- file: components/ui/button.tsx -->
````tsx
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
````
