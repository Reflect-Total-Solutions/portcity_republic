# Port City Republic: Project Reference

> **Read this file before changing anything in this project.** After a change, update the section it affects.
>
> Written 2026-12-24 from branch `test` (last commit `5a22d58`) plus the uncommitted work listed in section 2.
> Updated 2026-12-24: Carnival P&L module added (migration 027).
> No passwords, keys or access codes are written here. **This file lists security weaknesses, so do not make it public.**

**How sure is each statement?**

| Mark | Meaning |
|---|---|
| **[DATA]** | Confirmed with totals from the local backup taken 2026-12-20 20:01 |
| **[CODE]** | Found by reading the code. Not tested in the running app |
| **[CHECK]** | Depends on live Supabase settings that could not be seen |

The app was not run and the live database was not queried.

## Contents

1. [What the system does](#1-what-the-system-does)
2. [Current state of the repository](#2-current-state-of-the-repository)
3. [Technology and commands](#3-technology-and-commands)
4. [Settings (.env)](#4-settings-env)
5. [Folder map](#5-folder-map)
6. [Roles and access](#6-roles-and-access)
7. [Database](#7-database)
8. [Main flows](#8-main-flows)
9. [API routes](#9-api-routes)
10. [Pages and components](#10-pages-and-components)
11. [Known problems](#11-known-problems)
12. [Unused code and old documents](#12-unused-code-and-old-documents)
13. [Where to change what](#13-where-to-change-what)
14. [Rules for making changes](#14-rules-for-making-changes)

---

## 1. What the system does

A ticket point-of-sale (POS) for a carnival. A cashier picks activities, chooses local or foreign price, takes cash or card, and one ticket is issued per person per activity.

- **One ticket = one `transactions` row + one `tokens` row.** The token holds the printed number.
- Tickets sold together share one `transaction_groups` row and are numbered "1 of 8", "2 of 8" and so on.
- Token number: `CWPCCMB-YYYYMMDD-NNNN`. Transaction reference: `TXN-...-S` (sale) or `-E` (exchange).
- Currency is LKR. Business time is `Asia/Colombo`. The default shift is **16:00 to 02:00 the next day**.
- Admins manage users, activities, prices, reports, refunds, audit log and backups. Vendors see sales of their own activities. A separate Profit & Loss page uses a 6-digit code.

**Size of the data [DATA]** (2026-09-30 to 2026-12-20)

| Item | Count |
|---|---|
| Users / categories / activities | 24 / 6 / 56 |
| Sales groups | 19,843 |
| Transactions | 41,243 (38,743 live, 2,500 cancelled or exchanged) |
| True cancellations (not exchanges) | 32 |
| Tickets created by an exchange | 2,503 |
| Tokens | 39,219 |
| Audit rows | 22,529 |
| Busiest day | 2,563 live tickets |
| Busiest cashier in one day | 1,732 live tickets |

---

## 2. Current state of the repository

- Branch `test`; main branch is `main`. Remote: GitHub `Reflect-Total-Solutions/portcity_republic`.
- **The Profit & Loss module, the Carnival P&L module and the SQL backup work are not committed.** They exist only on this computer.

| State | Files |
|---|---|
| Modified | backup page, `app/api/admin/backup/route.ts`, `lib/backup.ts`, `next.config.ts`, `types/database.ts`, `package.json` |
| Untracked | `app/profit-loss/`, `app/api/profit-loss/`, `lib/profit-loss.ts`, `lib/profit-loss-auth.ts`, `types/profit-loss.ts`, migration `026`, Carnival P&L (`components/profit-loss/`, `lib/carnival-*.ts`, `types/carnival-pl.ts`, `tests/`, migration `027`), `portcity_republic_codebase.md`, this file |
| Untracked | `PROFIT_LOSS_MODULE.md`: guide and full copy of the Profit & Loss code (2026-12-29) for installing it in another system. It is a copy: later code changes are not in it |
| Untracked, **do not commit** | `supabase/migrations/portcity-backup-2026-12-20-20-01-39.sql` (127 MB of real data, see S2) |

**Checks run on 2026-12-24:** type check passes. Lint reports 43 problems (19 errors, 24 warnings), mostly `any` types and unused imports. `npm test` covers only the Carnival P&L calculation and import (18 tests). `next build` passes.

---

## 3. Technology and commands

| Area | Used |
|---|---|
| Framework | Next.js 16.2.3 (App Router, React Compiler on), React 19.2.4, TypeScript 5 strict |
| Styling | Tailwind CSS v4, configured in `app/globals.css`; Base UI button; lucide icons |
| Data | Supabase (Postgres, Auth, Storage) |
| State / validation | Zustand v5, Zod v4 |
| Dates | date-fns v4, date-fns-tz v3 |
| Printing | node-thermal-printer (ESC/POS) |
| Exports | xlsx (local file `vendor/xlsx-0.20.3.tgz`), pdf-lib, jspdf + autotable (P&L PDF) |

```
npm run dev      # development
npm run build    # production build
npm run start    # run the build
npm run lint     # lint
npm test         # Carnival P&L calculation and import tests
npm run seed     # scripts/seed-admin.ts (read S1 first)
```

**Next.js 16 differs from older versions.** `proxy.ts` replaces `middleware.ts`, and `params`, `searchParams` and `cookies()` must be awaited. `AGENTS.md` requires reading the matching guide in `node_modules/next/dist/docs/` before writing code.

---

## 4. Settings (.env)

`.env*` is ignored by git. Names only:

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project address |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public keys (visible in the browser) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secret.** Skips all database access rules. Also signs the P&L session cookie |
| `CANCEL_CODE` | Code needed to cancel a transaction (currently 4 characters) |
| `APP_ENV`, `NODE_ENV`, `PORT`, `NEXT_PUBLIC_APP_NAME` | General |

Optional, read by the code but not set: `PRINTER_IP` (192.168.1.100), `PRINTER_PORT` (9100), `PRINTER_INTERFACE`, `PRINTER_DISCOVERY_ENABLED`, `_TIMEOUT_MS` (5000), `_PORTS` (9100,515,631), `_MAX_HOSTS` (254), `_CONCURRENCY` (30), `MAX_REPRINT_COUNT` (1).

**Three different Supabase projects appear in this folder.** Check which one you are on before running any script or migration.

| Where | Project ref |
|---|---|
| `.env` (what the app uses) | `mytqrugfedfqzdroszbu` |
| `.mcp.json`, `.vscode/mcp.json` (AI tools) | `iyocvyagshnrjkksajmu` |
| `scripts/create-admin.js` | `lkegomvftatwuknsrbfg` |

---

## 5. Folder map

```
proxy.ts                 Login and role check that runs before pages and APIs
app/
  page.tsx               Redirects to /login
  (auth)/                login, logout
  (pos)/dashboard/       The whole cashier screen
  (admin)/admin/         Admin and vendor pages
  profit-loss/           P&L pages (outside the admin login check). page.tsx only redirects to carnival/
  profit-loss/(carnival)/  Carnival P&L, snapshots and Settings
  api/                   Server routes (section 9)
components/admin|auth|pos|ui|profit-loss
hooks/                   Browser data loading (useTransactions, useReports, ...)
stores/                  Zustand stores
lib/
  request-user.ts        requireRequestUser / requireAdminRequestUser / requireAdminOrVendorRequestUser
  supabase-server.ts     The two server database clients (section 6)
  schemas.ts             Zod input rules
  constants.ts           Rate limits, error codes, split templates
  report-data.ts         All report queries
  transactions.ts        "N of M" renumbering, group totals
  dateUtils.ts           Colombo time helpers, shift window
  backup.ts              Backup tables, SQL writer and parser
  profit-loss.ts         P&L calculation
  profit-loss-auth.ts    P&L cookie
  carnival-pl.ts         Carnival P&L calculation (no database; tested)
  carnival-pl-server.ts  Carnival P&L input rules, loading, saving, carnivalRoute()
  carnival-import.ts     Reads the daily income file
  carnival-export.ts     Snapshot PDF and Excel
  printer.ts, printer-discovery.ts, export-helpers.ts, errors.ts, rateLimit.ts, config.ts
types/                   TypeScript types; database.ts is the table types
supabase/migrations/     Database history, 001 to 027
tests/                   npm test
scripts/                 Admin seeding, all-migrations.sql, combine.py
docs/, artefact/         Original requirements, icons, early design notes
```

---

## 6. Roles and access

| Role | Lands on | Can use |
|---|---|---|
| cashier | `/dashboard` | Sell, exchange, own sales |
| admin | `/admin` | Everything, including the POS |
| vendor | `/admin/vendor` | Own activities and their report |
| P&L code holder | `/profit-loss` | P&L only. **No login needed** |

**Two layers of checks**

1. `proxy.ts` protects `/dashboard`, `/admin`, `/api/admin`, `/api/transactions`, `/api/print` and `/api/reports`.
2. Each API route checks the user itself. These paths rely **only** on that: `/api/activities`, `/api/categories`, `/api/transaction-groups`, `/api/vendor`, `/api/profit-loss`.

A new API folder is not protected by `proxy.ts` unless you add it there. Always call a `require...` function in the route.

**Two database clients (`lib/supabase-server.ts`)**

| Client | Access rules (RLS) | Use for |
|---|---|---|
| `createSupabaseServerClient()` | Apply, as the logged-in user | Normal reads |
| `supabaseServer` | **Skipped** | Admin work. The route must check permission first |

**Rate limits** (`lib/constants.ts`, kept in server memory): login 5 per 15 min per IP, print 10/min, export 5/hour, changes 30/min, reads 120/min.

---

## 7. Database

### Tables

| Table | Columns and notes |
|---|---|
| `users` | id (same as Supabase Auth id), email, role, display_name, phone, is_active, failed_login_attempts, locked_until, dates |
| `categories` | id, name, description, is_active, dates |
| `activities` | id, name, description, category_id, vendor_id, image_url, local_price, foreign_price, is_active, display_order, **deleted_at** (soft delete), dates |
| `transaction_groups` | id, cashier_id, started_at, completed_at, notes, payment_method, **idempotency_key** (unique, stops double sales), created_at |
| `transactions` | id, transaction_group_id, cashier_id, activity_id, price_type, amount, payment_method, token_index, token_total, txn_reference (unique), print_status, printed_at, cancelled_at, exchanged_to_transaction_id, exchanged_from_transaction_id, is_exchanged, dates |
| `tokens` | id, transaction_id, token_number (unique), token_index, token_total, printed_at, reprint_count, first/latest_reprinted_at, created_at |
| `audit_log` | id, user_id, action, entity_type, entity_id, metadata, ip_address, created_at |
| `error_logs` | Exists, but nothing writes to it |
| `printer_status_cache` | printer_ip, port, is_online, last_checked_at, error_message |
| `profit_loss_access_settings` | code_hash, failed_attempts, locked_until, updated_by (026) |
| `vendor_commission_rates` | vendor_id, commission_percentage, effective_from, effective_to, notes, created_by (026) |
| `business_expenses` | expense_name, expense_category, description, amount, expense_date, created_by (026) |
| `carnival_games` | P&L lines: name, share_basis (`game_income` or `total_income`), display_order, disabled_from, notes (027) |
| `carnival_game_rates` | game_id, effective_from, revenue_share_percent, sponsorship_percent (027) |
| `carnival_game_activities` | activity_id (primary key), game_id: which POS activities belong to a game (027) |
| `carnival_expense_categories`, `carnival_expense_category_rates` | expense_group (direct, admin, finance), calc_method (manual, percent_card, percent_income); dated % (027) |
| `carnival_tax_rates` | effective_from, percent (027) |
| `carnival_daily_entries` | game_id, entry_date, income (empty = use POS), card_income, expense_adjustment, note, source (027) |
| `carnival_expense_entries` | category_id, period_start, period_end, amount, description (027) |
| `carnival_pl_snapshots` | Saved statements: dates, totals, statement (json), note (027) |

`daily_summary` is a normal view covering the last 2 years, used by the Daily report. Images are in the public storage bucket `activity-images` (5 MB limit).

### How to read a transaction's state

| State | `cancelled_at` | `exchanged_to_transaction_id` |
|---|---|---|
| Live sale | empty | empty |
| Cancelled or refunded | set | empty |
| Exchanged away | set | set |

**Revenue always means `cancelled_at IS NULL`.** The replacement ticket carries the money.

### Functions

| Function | Purpose |
|---|---|
| `bulk_checkout` | Creates group, tickets, tokens and audit row in one database transaction |
| `generate_token_number`, `generate_txn_reference` | Numbers. The token counter runs 1 to 9999 and is **not** reset each day |
| `get_pos_daily_summary` | Totals panel on the POS |
| `get_activity_report_data`, `get_cashier_report_data`, `search_transactions_v2` | Reports and search |
| `is_admin` | Used by the access rules (see S3) |
| `verify_profit_loss_access_code`, `update_profit_loss_access_code` | P&L code, server only |
| `carnival_pos_daily_sales` | POS sales per Colombo day and activity; card sales follow exchanges to the first ticket. Server only |
| `carnival_save_game`, `carnival_save_expense_category`, `carnival_save_daily_entries` | Save related rows together. Server only |

### Migrations

- Numbers 015 and 016 are each used twice. The next number is **028**.
- `022` uses `CREATE INDEX CONCURRENTLY`, which cannot run inside a transaction.
- `scripts/all-migrations.sql` and `combine.py` stop at 025.
- It is not known whether 026 has been applied to the live database **[CHECK]**.
- **027** appears to be applied to the live database: the user was using the Settings page on 2026-12-28 **[CHECK]**. The SQL itself was only reviewed by reading. It needs 026 and earlier. It only creates `carnival_*` tables and functions. It holds **no data**: games, percentages, categories and tax are entered in Profit & Loss > Settings.

---

## 8. Main flows

### Sale
1. Cashier fills the cart and presses Checkout, then Confirm Payment.
2. `POST /api/transactions/bulk` calls `bulk_checkout`. Prices come from the database, not the browser.
3. The browser sends one idempotency key per unchanged cart, so a retry returns the same tickets.
4. The ticket preview opens. **Nothing prints by itself**; the cashier picks "Print Directly" or "Browser Print".

Limits: 20 different activities, 50 tickets each. The screen does not warn before the server refuses.

### Exchange (`app/api/transactions/[id]/exchange/route.ts`)

| Type | Rule | Token number |
|---|---|---|
| Same-price swap | New activity must have exactly the same price | Kept (the token row moves to the new ticket) |
| Split | 1500 → 3×500 or 1000+500; 1000 → 2×500 | New number for each new ticket |

The old ticket is cancelled and linked, and the group is renumbered. This is several separate steps with a hand-written undo, not one database transaction.

### Cancel
`PATCH /api/transactions/[id]` with `CANCEL_CODE`. **The Cancel and Reprint buttons are commented out** in `TransactionHistory.tsx`, so cashiers cannot reach them.

### Refund (admin)
Search by token and date, then refund. The transaction is cancelled and the **token row is permanently deleted**.

### Printing
- **Print Directly** → `/api/print` → the *server* sends to the printer. A COM port such as `\\.\COM3` works only if the server runs on the PC that has the printer.
- **Browser Print** → the browser's print dialog. The server never learns that the ticket was printed.

### Reports

| Report | Day boundary | Source |
|---|---|---|
| Daily | Colombo day | `daily_summary` view |
| Activity, Cashier | Colombo day | Database functions |
| Activity with times | One continuous window from first date + start time to last date + end time, **not** those hours each day | Transactions read in pages |
| Shift | 16:00–02:00 window | Transactions, up to 10,000 rows |
| Transactions | **UTC day** (see M4) | Transactions, paged |

### Profit & Loss (`lib/profit-loss.ts`)
```
Gross profit = live sales − vendor payments
Vendor payment = each sale × the vendor's rate valid at that moment
Net profit   = gross profit − business expenses
```
The rate is the share **paid to the vendor**, although the screen calls it "commission". The session cookie lasts 4 hours.

### Carnival P&L (`lib/carnival-pl.ts`)
Separate from the overview calculation above. It follows the "November P&L" workbook.
```
Total income     = POS sales per game, or the entered amount for that game and day
Direct expenses  = partner shares + venue charges (Port City, on total income) + direct costs
Gross profit     = total income − direct expenses
Net before tax   = gross profit − admin expenses − finance expenses
Tax              = net before tax × tax %, per calendar month, never below zero
```
- Days are Colombo calendar days, like the workbook. November POS sales are exactly the workbook's 5,409,000 **[DATA]**.
- Percentages have a start date. A change does not alter earlier days, unless an earlier date is chosen.
- An expense entry is spread evenly over its days. The current month is shown up to today, so only part of a monthly bill is counted.
- A losing day inside a profitable month has negative tax, so the days add up to the month.
- Each statement line is rounded and then added. Daily rows can differ from the month by a few cents.
- POS sales of an activity without a game count as income with no share, and a warning is shown.
- Disabling a venue charge or an automatic expense stops it from that date. A disabled game keeps its share on any sales it still has.
- A snapshot is a copy. Live statements can still change after refunds or edits; the snapshot does not follow them.
- A snapshot can be edited by hand (`amendStatement()`), recalculated from the current data, or deleted. The page and the exports then say it was changed, and the audit log keeps the old totals. Hand edits do not move partner shares when income changes.
- Games are grouped by vendor. The vendor comes from the linked POS activities (`activities.vendor_id`, current vendor, like M7). A game with activities of two vendors is shown as "A / B".
- The game form has no Name, basis or sponsorship field (removed at the user's request, 2026-12-28). A new game is named after its ticked POS activities, uses its own income and has 0% sponsorship. Older games keep their saved values. For a new charge on total income (such as Port City), use a Direct expense category with "Automatic: % of total income".
- The Daily Profit page (`/profit-loss/daily`) was removed at the user's request on 2026-12-28. Its parts are kept but unused: `DailyView.tsx`, `DayEntryForm.tsx`, `ImportPanel.tsx` and the `entries` API routes. Income already entered by hand still replaces POS sales in the statement, but no page can change it now.
- Hand-entered expenses can be typed on the Profit & Loss tab (button beside the line). It uses the statement's own dates, so it shows exactly the amount typed.
- **Safari:** desktop Safari has no `type="month"` input, so `PeriodPicker` uses Month and Year lists. Do not put `type="month"` back.
- **Enter amount:** the form checks its own fields (`noValidate`, `parseAmount` in `shared.tsx`, commas allowed) so there is always a visible message. On 2026-12-28 to 30 the user reported that it did not save and showed nothing; cause not confirmed **[CHECK]**.
- Overview expenses (`business_expenses`) and vendor rates are **not** used here. A warning appears when overview expenses fall in the period.

- Settings start empty. Until a tax rate is saved, 15% is used (`DEFAULT_TAX_PERCENT`).
- The first percentage of a new game or category starts on 1 January by default; later changes start today.
- A game or category with saved entries cannot be deleted, only disabled.

**Workbook differences to decide when entering the settings [DATA]**
- DC Events is labelled 70%, but its November amount (245,700) is 60% of its sales. Using 70% costs LKR 40,950 more.
- Face Painting had 111,500 in sales but no share in the workbook. Using 50% costs LKR 55,750 more.
- Card commission is 2.15% of POS card sales (34,572.00). The workbook has 34,905.25.
- Whether October used the same percentages as November is unknown.

### Backup and restore
Downloads 9 tables as JSON or SQL. Restore inserts or updates by id and never deletes extra rows. Users without a Supabase Auth account are skipped.

---

## 9. API routes

"User" means any logged-in user. Errors come back as `{ error, code, details }`.

| Route | Methods | Who |
|---|---|---|
| `/api/auth/login`, `logout`, `me` | POST, POST, GET | Public |
| `/api/health` | GET | Public |
| `/api/activities`, `/[id]` | GET, POST / GET, PUT, DELETE | User; changes admin |
| `/api/categories`, `/[id]` | GET, POST / GET, PUT, DELETE | User; changes admin |
| `/api/transactions` | GET, POST | User; cashiers see own only. POST is the old single-ticket sale |
| `/api/transactions/bulk` | POST | User (the real checkout) |
| `/api/transactions/search`, `/summary` | GET | User |
| `/api/transactions/[id]` | GET, PATCH | User; PATCH cancels |
| `/api/transactions/[id]/exchange` | POST | User (see S6) |
| `/api/transactions/[id]/reprint` | POST | Owner or admin; not used by the screen |
| `/api/transaction-groups` | GET, POST, PATCH | User (old flow) |
| `/api/print`, `/print/status` | POST, GET | Owner or admin; logged in |
| `/api/reports/daily` | GET | Admin or vendor (through `proxy.ts`) |
| `/api/reports/activity`, `cashier`, `shift`, `transactions`, `export` | GET | Admin |
| `/api/vendor/reports/activity`, `export` | GET | Vendor or admin |
| `/api/admin/users`, `/[id]` | GET, POST / GET, PUT, DELETE | Admin |
| `/api/admin/refund`, `/backup` | GET, POST | Admin |
| `/api/admin/audit-log`, `/maintenance` | GET | Admin |
| `/api/profit-loss/auth` | GET, POST, DELETE | Public (checks the code) |
| `/api/profit-loss/auth/change-code`, `summary`, `vendors`, `expenses`, `expenses/[id]`, `export` | various | P&L cookie |
| `/api/profit-loss/carnival/statement`, `settings` | GET | P&L cookie |
| `/api/profit-loss/carnival/snapshots/[id]` | GET, PUT (note, edits or recalculate), DELETE | P&L cookie |
| `/api/profit-loss/carnival/snapshots/[id]/export?format=pdf\|xlsx` | GET | P&L cookie |
| `/api/profit-loss/carnival/entries` | GET, PUT | P&L cookie |
| `/api/profit-loss/carnival/entries/import` | GET (template), POST | P&L cookie |
| `/api/profit-loss/carnival/expenses`, `/[id]` | GET, POST / PUT, DELETE | P&L cookie |
| `/api/profit-loss/carnival/settings/games`, `categories`, `/[id]` | POST / PUT, DELETE | P&L cookie |
| `/api/profit-loss/carnival/settings/rates` | POST (tax), DELETE (any rate) | P&L cookie |
| `/api/profit-loss/carnival/snapshots` | GET, POST | P&L cookie |

List limits: activities, categories and users return at most **100** rows, even where a page asks for 500. Audit log 200, transactions report 500, transactions list 10,000 (but see F3).

---

## 10. Pages and components

| Page | Notes |
|---|---|
| `/login`, `/logout` | `LoginForm`, `LogoutButton` |
| `/dashboard` | Cart, checkout, history, exchange. About 985 lines in one file |
| `/admin` | Sales charts and system cards |
| `/admin/users`, `activities`, `categories`, `pricing` | Lists and forms |
| `/admin/reports/...` | daily, activity, cashier, transactions, shift |
| `/admin/refund`, `audit-log`, `maintenance`, `backup` | Admin tools |
| `/admin/vendor`, `/admin/vendor/reports` | Vendor pages |
| `/profit-loss` | Redirects to `/profit-loss/carnival`. **Overview (KPIs, vendor rates, expenses, change access code, lock) is hidden, not deleted:** its code is `components/profit-loss/OverviewPage.tsx`, its API still works. To show it, export it from `app/profit-loss/page.tsx` and restore its line in `SectionNav.tsx`. The section is opened by its own link; **deliberately not in the admin sidebar**. The other sections are tabs (`SectionNav.tsx`) |
| `/profit-loss/carnival` | Carnival statement tables and snapshots. Accepts `?from=&to=` |
| `/profit-loss/carnival/snapshots/[id]` | One saved snapshot: view, edit, recalculate, delete, PDF, Excel |
| `/profit-loss/settings` | Games and shares, expense categories, income tax |

| POS component | Purpose |
|---|---|
| `ActivityGrid`, `ActivityButton`, `PricingToggle` | Choosing activities and price type |
| `PaymentConfirmation` | Cash or card confirmation |
| `TicketPreview` | Ticket layout for screen and browser print. The server ticket is laid out separately in `lib/printer.ts` |
| `TodayTicketsModal` | Tickets available for exchange (today ± 2 days) |
| `TransactionHistory`, `DailySummary` | Today's list and totals |

The browser remembers the printer name in `localStorage` under `carnival-printer-interface`.

---

## 11. Known problems

Nothing here has been fixed. IDs are for reference, for example "fix M1".

### Fix first

| ID | Problem |
|---|---|
| **S1** | A Supabase secret key and admin passwords are saved in GitHub |
| **S2** | A backup with real data sits in the migrations folder and could be committed |
| **S3** | A user may be able to make themselves admin in the database |
| **S4** | Profit & Loss needs no login, only a 6-digit code |
| **M1** | Exchanged card sales are counted as cash: LKR 377,000 so far |
| **F1** | The Maintenance page crashes |
| **F2** | "Print Directly" fails for more than 10 tickets |

### Security

**S1. Secrets in git. [CODE]** `scripts/create-admin.js` contains a Supabase secret key and an admin password, and is on `origin/main` and `origin/test`. `seed-admin.ts`, `seed-admin.sql` and `seed-admin2.sql` also contain passwords. The key belongs to a different project from the one in `.env`. *Fix:* replace the key in Supabase, change any password still in use, then read them from `.env`. Deleting the lines is not enough, because git keeps history.

**S2. Real data in the repository folder. [DATA]** The 127 MB dump in `supabase/migrations/` includes user emails and all sales, and git does not ignore it. GitHub rejects files over 100 MB, so committing it would also block the push. Migration tools may try to run it. *Fix:* move it out of the project and add an ignore rule.

**S3. Self-made admin. [CODE] [CHECK]** `is_admin()` (025) trusts `user_metadata.role` when `app_metadata.role` is missing, and users can edit their own `user_metadata`. The image upload rules (013) trust it always. `proxy.ts` and `lib/auth.ts` also fall back to it. Public sign-up is on in the local `config.toml`; the live setting is unknown. *Fix:* use only `app_metadata` or the `users` table, and turn sign-up off.

**S4. P&L protection is weak. [CODE]**
- `/profit-loss` is outside the login check, so anyone who can open the site can try codes.
- The first code is written in plain text in migration 026. Change it if it was never changed.
- The "change code" form does not count wrong attempts.
- The lock is shared by everyone, so a stranger can lock the owner out. After it ends, one wrong try locks it again.
- Changing the code does not end sessions already open.
- The Carnival P&L pages use the same code, so they have the same weakness.

**S5. Report functions may be open. [CODE] [CHECK]** `search_transactions_v2`, `get_activity_report_data`, `get_cashier_report_data` and `get_pos_daily_summary` run with full rights, do not check the caller, and were never revoked from the public. Anyone with the public key may be able to read sales data.

**S6. Exchange has no owner check or rate limit. [CODE]** Any cashier who has a transaction id can exchange another cashier's ticket. In the backup, no live exchange was made by a different cashier **[DATA]**.

**S7. Cashiers can write directly to the database. [CODE]** The access rules let a cashier insert and update their own transactions and insert tokens using the public key. That goes around `CANCEL_CODE` and the server's prices.

**S8. Deactivated users stay logged in. [CODE]** `is_active` is checked only at login. `failed_login_attempts` and `locked_until` are never used.

**S9. Print target comes from the browser. [CODE]** `/api/print` accepts any IP or interface, so a logged-in user can make the server connect to other addresses.

**S10. Login limits. [CODE]** Limits count successful logins too and are per IP, so more than 5 cashiers on one connection in 15 minutes can be blocked. Limits reset on restart, are not shared between servers, and trust a header the caller can set.

**S11. Login redirect is not checked. [CODE]** `/login?next=...` is used as given, so a crafted link may send a user to another site after login.

### Money and reports

**M1. Exchanged card sales become cash. [DATA]** The exchange code does not copy `payment_method`, so the new ticket uses the default, cash.
- **750 live tickets worth LKR 377,000** were paid by card but are stored as cash.
- The Daily and Cashier reports show this wrong split. Total revenue is still correct.
- The POS totals and P&L look back one step, so they are wrong only for tickets exchanged more than once: 38 tickets, LKR 19,000.
- *Fix:* copy `payment_method` in both swap and split, then correct old rows from the first ticket in each chain.

**M2. Exchanged sales move. [DATA]** The replacement uses the exchange date and the exchanging cashier. 10 live tickets now count on a different day from the original sale.

**M3. Transactions export stops at 500 rows. [CODE]** The export asks for 50,000, but `clampPagination` in `lib/report-data.ts` allows 500. No warning is shown. A normal busy day has over 1,000 tickets.

**M4. Transactions report and audit log use UTC days. [CODE]** A "day" there runs 05:30 to 05:30 Colombo time, so sales after midnight fall under the previous date and totals differ from the Daily report. 780 live tickets were sold after midnight **[DATA]**.

**M5. The POS daily total restarts at midnight. [CODE]** The shift runs to 02:00, so the cashier's totals and history reset during the shift. Use the Shift report for a full shift.

**M6. Missing vendor rate counts as 0%. [CODE]** Profit looks too high until every vendor has a rate for the whole period. The page shows a warning, but the profit figure still includes it.

**M7. P&L uses the current vendor of an activity. [CODE]** Moving an activity to another vendor also moves its past sales.

**M8. Saving a vendor rate can lose history. [CODE]** A rate with an earlier date deletes all rates from that date on. The steps are not one transaction, and errors in the delete and update steps are ignored.

**M9. Paging without a fixed order. [CODE]** The backup and the time-filtered activity report have no sort order. P&L sorts only by `created_at`, which is the same for every ticket in one checkout. Rows can be skipped or repeated. The 2026-12-20 backup had no duplicate ids **[DATA]**. *Fix:* also sort by `id`.

**M10. Row caps. [CODE] [CHECK]** The Daily report is one request; Supabase returns at most 1,000 rows by default, so a wide date range could be cut. The Shift report stops at 10,000 rows but does warn.

### Not working as expected

**F1. Maintenance page crashes. [CODE]** `/admin/maintenance` reads `data.printer.online`, but the API does not send `printer`. The page fails once data loads.

**F2. Direct printing over 10 tickets. [CODE]** Each ticket is one print request and the limit is 10 per minute, so the 11th fails. Pressing the button again stops at the first ticket, which is already marked printed. The rest must be printed from the browser.

**F3. Exchange window may miss tickets. [CODE] [CHECK]** It asks for 1,000 tickets across 5 days and searches only those. One cashier had 2,226 live tickets in 3 days **[DATA]**, so older ones would not appear. The search box in Transaction History is another way to find them.

**F4. Failed exchange prints look successful. [CODE]** Auto-print after an exchange does not check the reply and always shows "Printed".

**F5. Print status is not meaningful. [DATA]** 41,239 of 41,243 transactions are still "pending", so "Pending prints" and reprint counts are not usable. This fits tickets being printed from the browser, which does not report back.

**F6. Vendor is lost on a new activity. [CODE]** The create form sends the vendor, but `POST /api/activities` does not save it. Set it again by editing the activity. Until then its sales are missing from vendor and P&L payments.

**F7. Deleted activities can still be sold through the API. [CODE]** Delete sets `deleted_at` but leaves `is_active` true. Checkout and exchange check only `is_active`. The screen hides them.

**F8. Vendor report with times is probably empty. [CODE]** With a time filter it reads tables directly, and the vendor access rules still check the wrong field. Without times it works through a function. The printer status admin rule has the same mistake.

**F9. Two exchanges at once. [CODE]** The same-price swap has no guard against two requests for the same ticket. The split does.

**F10. Ticket "N of M" may be wrong after a cancel. [CODE]** `tokens` has no update rule for normal users, and `resequenceGroupTransactions` ignores the error.

**F11. Swapped tickets disappear from history. [CODE]** Their token moved to the new ticket and the list requires a token, although the code comment says they stay visible.

**F12. Users. [CODE]** Deleting a user who has sales should fail because of linked rows; deactivate instead. An admin can still deactivate themselves or change themselves to vendor. The user list has no vendor filter.

**F13. Backup limits. [CODE]**
- P&L tables (026 and all `carnival_*` tables), login accounts, database functions and images are **not** included.
- The upload limit is 100 MB and the current SQL dump is 127 MB, so restoring it through the app will probably fail.
- It is not a single moment in time. Three tickets in the dump belong to groups that are missing from it, because sales continued during the export **[DATA]**. Take backups when the POS is closed.

**F14. Recent errors are always empty. [CODE]** `logger.logToDatabase` does nothing, so "All systems nominal" does not prove there were no errors.

**F15. Smaller items. [CODE]**
- The admin dashboard says tickets auto-print and open the cash drawer at checkout. Checkout does not call the printer.
- "7 Days" and "30 Days" cover 8 and 31 dates.
- The vendor page shows foreign prices with `$`, though they are LKR.
- The POS "Active Group" box belongs to the old flow and stays at 0.
- The exchange window says the token number stays the same. That is not true for splits.
- Reprints do not show the EXCHANGED mark.
- `/api/print` uses up a token number on every call.
- Cashiers can open `/admin/reports` pages, but the data is refused.
- The Cashier report table is missing a React key.

---

## 12. Unused code and old documents

**Not used anywhere (searched):** `lib/auth.ts`, `utils/supabase/server.ts`, `stores/printerStatus.ts`, `stores/webPrinter.ts`, the `lodash` package, and the database function `exchange_transaction`.

**Still present but not reachable from the screen:** single-ticket sale (`createTransaction`, `startGroup`, `POST /api/transactions`), `/api/transaction-groups`, reprint, and cancel.

**`tailwind.config.ts` appears unused.** Tailwind v4 needs an `@config` line in the CSS, and `globals.css` has none. Change colours in `app/globals.css`.

**`types/database.ts` is incomplete.** It has no `carnival_*` tables (their types are in `types/carnival-pl.ts`). Its `transactions` table lacks `payment_method` and `is_exchanged`, and `transaction_groups` lacks `payment_method` and `idempotency_key`. That is why the code uses `as never` and `any`, and why the type check did not catch M1.

| Document | Status |
|---|---|
| `ARCHITECTURE.md`, `TODO.md` | April 2026 plan. Out of date (says Next.js 14, for example) |
| `artefact/*.md` | Early design rules, not all followed |
| `portcity_republic_codebase.md` | Overview from 2026-12-20. Does not list the problems above |
| `README.md` | Default Next.js text |

---

## 13. Where to change what

| To change | Edit | Also check |
|---|---|---|
| Ticket design | `components/pos/TicketPreview.tsx` **and** `lib/printer.ts` | Print CSS in `app/globals.css` |
| Exchange rules | `EXCHANGE_SPLIT_TEMPLATES` in `lib/constants.ts`, exchange route | `ExchangeSplitSchema`, exchange window in the dashboard |
| Checkout rules | New migration replacing `bulk_checkout` | `BulkTransactionSchema`, bulk route |
| Ticket limits | `BulkTransactionSchema` | The function also stops at 1,000 |
| POS totals | New migration for `get_pos_daily_summary` | `usePosSummary`, `DailySummary` |
| A report | `lib/report-data.ts` | Report route, page, `useReports`, **and** the export route |
| Shift hours | Defaults in `lib/report-data.ts` | Shift and Activity report pages |
| P&L formula | `lib/profit-loss.ts` | P&L export route, `types/profit-loss.ts` |
| Expense categories (overview page) | `EXPENSE_CATEGORIES` in `types/profit-loss.ts` | |
| Carnival shares, categories, tax | The Settings page, not code | |
| Carnival P&L formula | `lib/carnival-pl.ts` | `tests/carnival-pl.test.ts` (November must still match) |
| Carnival tables on screen | `components/profit-loss/` | `types/carnival-pl.ts`, `lib/carnival-export.ts`; old snapshots use the same tables |
| Who can open a page | `proxy.ts` | The API route's own check |
| Admin menu | `components/admin/AdminSidebar.tsx` | |
| Input rules | `lib/schemas.ts` | |
| Rate limits | `RATE_LIMITS` in `lib/constants.ts` | |
| Include a table in backups | `BACKUP_TABLES` in `lib/backup.ts` | SQL writer and parser, backup page labels |
| Database structure | New migration, next number 028 | `types/database.ts`, backup, `all-migrations.sql` |

---

## 14. Rules for making changes

1. Read this file, then the actual files involved. The code is right if the two disagree.
2. Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code.
3. Never edit an old migration. Add a new one, and confirm the Supabase project first (section 4).
4. Never put keys, passwords or codes in code, scripts, migrations or this file.
5. Count revenue only where `cancelled_at IS NULL`. For cash or card, follow an exchange back to the **first** ticket.
6. Use the Colombo helpers in `lib/dateUtils.ts`. Do not build dates with `Z`.
7. Read large lists in pages with a fixed order that ends in `id`. Supabase may return only 1,000 rows at a time.
8. Steps that must succeed together belong in one database function, like `bulk_checkout`.
9. When using `supabaseServer`, check the user's role and ownership first.
10. Run `npx tsc --noEmit`, `npm run lint` and `npm test` afterwards. Test sales, exchanges and refunds on a test project, not on live data.
11. Update this file.
