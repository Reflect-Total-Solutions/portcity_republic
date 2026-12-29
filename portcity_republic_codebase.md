# Port City Republic — Full Codebase Documentation

> Generated: 2026-12-20 | Workspace: `d:\Reflective\portcity_republic`

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Tech Stack & Dependencies](#2-tech-stack--dependencies)
3. [Directory Structure](#3-directory-structure)
4. [Environment Variables](#4-environment-variables)
5. [Database Schema](#5-database-schema)
6. [Database Functions & Sequences](#6-database-functions--sequences)
7. [API Routes](#7-api-routes)
8. [Pages & Layouts](#8-pages--layouts)
9. [Components](#9-components)
10. [Hooks](#10-hooks)
11. [Zustand Stores](#11-zustand-stores)
12. [Library Utilities](#12-library-utilities)
13. [TypeScript Types](#13-typescript-types)
14. [Key Business Logic](#14-key-business-logic)
15. [Migration History](#15-migration-history)

---

## 1. Project Overview

**Port City Republic** is a carnival Point-of-Sale (POS) system built for managing activity tickets. It supports:

- **Ticket sales** — cashiers select activities, quantities, and price type (local/foreign), then print thermal tickets.
- **Ticket exchange** — a sold ticket can be swapped for a different activity of the same price, any number of times. The original token number is **preserved** across all exchanges.
- **Split exchange** — a single high-denomination ticket (e.g. LKR 1,500) can be split into multiple lower-denomination tickets (e.g. 3 × LKR 500).
- **Refunds** — admin can refund a ticket by token number.
- **Reporting** — daily, activity, cashier, shift, and transaction reports with XLSX/PDF export.
- **Multi-role auth** — `admin`, `cashier`, `vendor` roles with RLS enforcement.
- **Thermal printing** — via ESC/POS over TCP (`node-thermal-printer`) or Web Serial API.
- **Database Backup & Restore** — manual export of all tables to `.json` and self-contained `.sql` dumps, plus `.json` upload & restore back into Supabase.

---

## 2. Tech Stack & Dependencies

| Layer | Technology |
|---|---|
| Framework | Next.js **16.2.3** (App Router) |
| React | 19.2.4 |
| Language | TypeScript 5 |
| Styling | Tailwind CSS v4 + `tw-animate-css` |
| Database | Supabase (Postgres) with RLS |
| Auth | `@supabase/ssr` — cookie-based SSR auth |
| Validation | Zod v4 |
| State Management | Zustand v5 |
| Date Handling | `date-fns` v4 + `date-fns-tz` v3 (Asia/Colombo) |
| UI Icons | `lucide-react` |
| UI Primitives | `@base-ui/react`, `shadcn` |
| PDF Export | `pdf-lib` + `jspdf` + `jspdf-autotable` |
| Excel Export | `xlsx` (vendored at `vendor/xlsx-0.20.3.tgz`) |
| Thermal Printing (server) | `node-thermal-printer` |
| Thermal Printing (browser) | Web Serial API (Zustand store) |
| Rate Limiting | In-memory sliding window (`lib/rateLimit.ts`) |

**Key scripts:**
```json
"dev":   "next dev"
"build": "next build"
"start": "next start"
"lint":  "eslint"
"seed":  "tsx scripts/seed-admin.ts"
```

> [!IMPORTANT]
> This is **Next.js 16.2.3** — APIs and conventions may differ from your training data. Always read `node_modules/next/dist/docs/` before modifying Next.js-specific code (layouts, routes, middleware).

---

## 3. Directory Structure

```
portcity_republic/
├── app/
│   ├── layout.tsx                    # Root HTML layout (Geist font, metadata)
│   ├── page.tsx                      # Root redirect → /dashboard or /login
│   ├── globals.css                   # Tailwind CSS v4 root styles
│   ├── error.tsx                     # Global error boundary
│   ├── (admin)/                      # Admin route group
│   │   ├── layout.tsx                # Admin shell with sidebar
│   │   └── admin/
│   │       ├── page.tsx              # Admin dashboard overview
│   │       ├── activities/           # Activity CRUD
│   │       ├── categories/           # Category CRUD
│   │       ├── users/                # User management
│   │       ├── pricing/              # Pricing table management
│   │       ├── reports/              # Reports hub + sub-reports
│   │       │   ├── layout.tsx
│   │       │   ├── page.tsx          # Reports landing
│   │       │   ├── activity/         # Activity report (with time range filter)
│   │       │   ├── cashier/          # Cashier report
│   │       │   ├── daily/            # Daily summary report
│   │       │   ├── shift/            # Shift report
│   │       │   └── transactions/     # Transaction log report
│   │       ├── refund/               # Refund by token number
│   │       ├── audit-log/            # Audit log viewer
│   │       ├── backup/               # Manual DB backup (.json/.sql) & restore
│   │       ├── maintenance/          # DB maintenance tools
│   │       └── vendor/
│   │           ├── page.tsx          # Vendor dashboard
│   │           └── reports/page.tsx  # Vendor activity report (time range filter)
│   ├── (auth)/                       # Auth route group
│   │   ├── layout.tsx
│   │   ├── login/page.tsx            # Login form
│   │   └── logout/page.tsx           # Logout page
│   ├── (pos)/                        # POS route group
│   │   └── dashboard/page.tsx        # Main cashier POS (985 lines)
│   └── api/
│       ├── activities/               # GET list / POST create / [id] GET+PUT+DELETE
│       ├── categories/               # GET list / POST create / [id] GET+PUT+DELETE
│       ├── transactions/             # GET list / POST create / search / summary / bulk / [id]
│       │   ├── [id]/exchange/        # POST exchange (simple or split)
│       │   └── [id]/reprint/         # POST reprint ticket
│       ├── transaction-groups/       # POST start / PATCH close
│       ├── reports/                  # activity / cashier / daily / shift / transactions / export
│       ├── vendor/reports/           # activity / export (vendor-scoped)
│       ├── admin/                    # users / audit-log / backup / maintenance / refund
│       ├── auth/                     # login / logout / me
│       ├── print/                    # POST print / GET status
│       └── health/                   # GET health check (printer + DB)
├── components/
│   ├── admin/
│   │   ├── AdminSidebar.tsx
│   │   ├── AuditLog.tsx
│   │   ├── ImageUpload.tsx
│   │   ├── PricingTable.tsx
│   │   └── UserForm.tsx
│   ├── auth/
│   │   ├── LoginForm.tsx
│   │   └── LogoutButton.tsx
│   ├── pos/
│   │   ├── ActivityButton.tsx
│   │   ├── ActivityGrid.tsx
│   │   ├── DailySummary.tsx
│   │   ├── PaymentConfirmation.tsx
│   │   ├── PricingToggle.tsx
│   │   ├── TicketPreview.tsx
│   │   ├── TodayTicketsModal.tsx     # Exchange ticket picker (±2 day window)
│   │   └── TransactionHistory.tsx
│   └── ui/
│       └── button.tsx
├── hooks/
│   ├── useActivities.ts              # Activities + Categories CRUD hook
│   ├── useAuth.ts                    # Current user session hook
│   ├── usePosSummary.ts              # POS daily totals hook
│   ├── useReports.ts                 # All admin reports hook
│   ├── useTransactions.ts            # Transactions CRUD + search hook
│   └── useVendorReports.ts           # Vendor-scoped report hook
├── stores/
│   ├── notifications.ts              # Toast notification store
│   ├── priceMode.ts                  # local/foreign price toggle store
│   ├── printerStatus.ts              # Network printer status store
│   ├── transactionGroup.ts           # Active transaction group store
│   └── webPrinter.ts                 # Web Serial API printer store
├── lib/
│   ├── auth.ts                       # requireAuth / requireAdminOrVendorAuth
│   ├── authUser.ts                   # SSR session helpers
│   ├── backup.ts                     # Backup schemas, table order, SQL dump generator
│   ├── config.ts                     # App config (printer IP, etc.)
│   ├── constants.ts                  # All app constants
│   ├── dateUtils.ts                  # Colombo timezone utilities
│   ├── errors.ts                     # Custom error classes
│   ├── export-helpers.ts             # XLSX + PDF generation
│   ├── logger.ts                     # Server-side logger
│   ├── printer.ts                    # node-thermal-printer integration
│   ├── printer-discovery.ts          # Network printer discovery
│   ├── rateLimit.ts                  # In-memory rate limiter
│   ├── report-data.ts                # Report query logic (server-side)
│   ├── request-user.ts               # Route-level auth helper
│   ├── schemas.ts                    # Zod validation schemas
│   ├── supabase-client.ts            # Browser Supabase client
│   ├── supabase-server.ts            # Server Supabase clients (anon + service-role)
│   ├── transactions.ts               # Transaction group helpers
│   └── utils.ts                      # General utilities (cn, etc.)
├── types/
│   ├── activity.ts
│   ├── api.ts
│   ├── category.ts
│   ├── database.ts                   # Full Supabase generated types
│   ├── printer.ts
│   ├── report.ts
│   ├── token.ts
│   ├── transaction.ts
│   └── user.ts
├── supabase/
│   └── migrations/                   # 001–025 SQL migrations
├── scripts/
│   ├── seed-admin.ts
│   ├── all-migrations.sql
│   └── check-db.ts
└── vendor/
    └── xlsx-0.20.3.tgz               # Vendored xlsx package
```

---

## 4. Environment Variables

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anon key (browser client) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Supabase service-role key (bypasses RLS) |

> [!CAUTION]
> `SUPABASE_SERVICE_ROLE_KEY` bypasses all Row Level Security. It is used **only** in server-side API routes via `supabaseServer`. Never expose it to the browser.

---

## 5. Database Schema

### `users`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | Supabase auth UID |
| `email` | text | Unique |
| `role` | enum | `cashier` \| `admin` \| `vendor` |
| `display_name` | text | |
| `phone` | text? | |
| `is_active` | bool | Default true |
| `failed_login_attempts` | int | Account lockout counter |
| `locked_until` | timestamptz? | |
| `created_at` / `updated_at` | timestamptz | |

### `categories`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `name` | text | |
| `description` | text? | |
| `is_active` | bool | |

### `activities`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `name` | text | |
| `description` | text? | |
| `category_id` | uuid? FK → categories | |
| `vendor_id` | uuid? FK → users | Vendor-owned activity |
| `image_url` | text? | |
| `local_price` | numeric | LKR local price |
| `foreign_price` | numeric | LKR foreign price |
| `is_active` | bool | Soft-active flag |
| `display_order` | int | POS grid ordering |
| `deleted_at` | timestamptz? | Soft delete |

### `transaction_groups`
One group = one customer checkout session. Created on first item, closed at payment.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `cashier_id` | uuid FK → users | |
| `started_at` | timestamptz | |
| `completed_at` | timestamptz? | Null = still open |
| `notes` | text? | |

### `transactions`
One row = one ticket (one activity purchase).

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `transaction_group_id` | uuid FK → transaction_groups | |
| `cashier_id` | uuid FK → users | |
| `activity_id` | uuid FK → activities | |
| `price_type` | enum | `local` \| `foreign` |
| `amount` | numeric | Ticket price at time of sale |
| `token_index` | int? | Position within group (1-based) |
| `token_total` | int? | Total active tickets in group |
| `txn_reference` | text | Unique human-readable reference (e.g. `TXN-20261125...`) |
| `print_status` | enum | `pending` \| `printed` \| `failed` |
| `printed_at` | timestamptz? | |
| `cancelled_at` | timestamptz? | Null = active |
| `exchanged_to_transaction_id` | uuid? | Points to replacement transaction |
| `exchanged_from_transaction_id` | uuid? | Points to parent (original) transaction |
| `is_exchanged` | bool | True if this is a replacement ticket |
| `payment_method` | enum | `cash` \| `card` (added migration 014) |

### `tokens`
One row per issued token (physical ticket number). Survives across exchanges.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `transaction_id` | uuid FK → transactions | Reassigned on exchange |
| `token_number` | text | e.g. `CWPCCMB-20261125-0042` — **immutable across exchanges** |
| `token_index` | int | |
| `token_total` | int | |
| `printed_at` | timestamptz | |
| `reprint_count` | int | |
| `first_reprinted_at` / `latest_reprinted_at` | timestamptz? | |

### `audit_log`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid? FK → users | |
| `action` | text | e.g. `EXCHANGE`, `REFUND`, `LOGIN` |
| `entity_type` | text? | e.g. `transaction` |
| `entity_id` | uuid? | |
| `metadata` | jsonb? | Action-specific detail |
| `ip_address` | text? | |

### `error_logs`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid? | |
| `message` | text | |
| `stack` | text? | |
| `context` | jsonb? | |

### `printer_status_cache`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `printer_ip` | text | |
| `port` | int | Default 9100 |
| `is_online` | bool | |
| `last_checked_at` | timestamptz | |
| `error_message` | text? | |

### Views

**`daily_summary`** (materialized / view) — per cashier, per date, per activity, per price_type: `count` + `total_amount`.

---

## 6. Database Functions & Sequences

### `daily_token_seq` (sequence)
- Cycles 1–9999, resets daily via `reset_daily_token_sequence()`.

### `generate_token_number()` → text
```sql
'CWPCCMB-' || YYYYMMDD_colombo || '-' || LPAD(seq, 4, '0')
-- Example: CWPCCMB-20261125-0042
```

### `generate_txn_reference(suffix text = 'S')` → text
```sql
'TXN-' || YYYYMMDDHHMISSms_colombo || '-' || suffix
-- Example: TXN-20261125143022123-S
-- Exchange uses suffix 'E'
```

### `reset_daily_token_sequence()` → void
Restarts `daily_token_seq` to 1. Called by maintenance route.

### `search_transactions_v2(...)` → table
Full-text + date/cashier/activity search with pagination. Returns all transaction columns plus `token_number`, `payment_method`, `is_exchanged`, `full_count`.

### Activity / Cashier RPCs (migrations 018–019)
- `get_activity_report(...)` — aggregated per-activity sales stats.
- `get_cashier_report(...)` — aggregated per-cashier stats.
- `get_pos_daily_summary(...)` — daily POS totals (migration 023).

---

## 7. API Routes

### Auth

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/login` | None | Email+password login, sets cookie |
| POST | `/api/auth/logout` | Any | Clears session cookie |
| GET | `/api/auth/me` | Any | Returns current user profile |

### Activities

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/activities` | Any | Paginated list; `?include_inactive=true` for admin |
| POST | `/api/activities` | Admin | Create activity |
| GET | `/api/activities/[id]` | Any | Single activity |
| PUT | `/api/activities/[id]` | Admin | Update activity |
| DELETE | `/api/activities/[id]` | Admin | Soft-delete activity |

### Categories

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/categories` | Any | Paginated list |
| POST | `/api/categories` | Admin | Create category |
| GET | `/api/categories/[id]` | Any | Single category |
| PUT | `/api/categories/[id]` | Admin | Update category |
| DELETE | `/api/categories/[id]` | Admin | Delete category |

### Transactions

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/transactions` | Any | Paginated list; supports `?start_date`, `?end_date`, `?transaction_group_id`, `?include_cancelled` |
| POST | `/api/transactions` | Cashier+ | Create single transaction |
| GET | `/api/transactions/search` | Any | Full-text search via `search_transactions_v2` RPC |
| GET | `/api/transactions/summary` | Any | Aggregate summary for date range |
| POST | `/api/transactions/bulk` | Cashier+ | Atomic bulk checkout (see §14) |
| GET/PATCH | `/api/transactions/[id]` | Cashier+ | Get or cancel a transaction |
| POST | `/api/transactions/[id]/exchange` | Cashier+ | Exchange or split a ticket (see §14) |
| POST | `/api/transactions/[id]/reprint` | Cashier+ | Reprint ticket; increments `reprint_count` |

### Transaction Groups

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/transaction-groups` | Cashier+ | Start new group |
| PATCH | `/api/transaction-groups` | Cashier+ | Close group (`{ group_id }`) |

### Reports

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/reports/daily` | Admin | Daily breakdown by cashier+activity |
| GET | `/api/reports/activity` | Admin | Activity totals; supports `?start_time` / `?end_time` |
| GET | `/api/reports/cashier` | Admin | Per-cashier totals |
| GET | `/api/reports/shift` | Admin | Transactions within a shift window |
| GET | `/api/reports/transactions` | Admin | Paginated transaction log |
| GET | `/api/reports/export` | Admin | XLSX/PDF export for any report type |

### Vendor Reports

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/vendor/reports/activity` | Admin/Vendor | Vendor-scoped activity report |
| GET | `/api/vendor/reports/export` | Admin/Vendor | XLSX/PDF export |

### Admin

| Method | Route | Auth | Description |
|---|---|---|---|
| GET/POST | `/api/admin/users` | Admin | List / create users |
| GET/PUT/DELETE | `/api/admin/users/[id]` | Admin | Manage user |
| GET | `/api/admin/audit-log` | Admin | Paginated audit log |
| GET | `/api/admin/backup` | Admin | `?mode=summary` for counts; `?format=json\|sql` for full DB download |
| POST | `/api/admin/backup` | Admin | Upload & restore `.json` backup into Supabase |
| POST | `/api/admin/maintenance` | Admin | Trigger maintenance (e.g. reset token sequence) |
| POST | `/api/admin/refund` | Admin | Refund by token number + date |

### Print

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/print` | Cashier+ | Print ticket to network thermal printer |
| GET | `/api/print/status` | Any | Check printer connectivity |

### Health

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | Any | Returns printer online status + DB health |

---

## 8. Pages & Layouts

### Root (`app/`)
- **`layout.tsx`** — `<html>` + `<body>` with Tailwind base classes. `metadata.title` template: `"Port City Republic"`.
- **`page.tsx`** — Server component; redirects authenticated users to `/dashboard`, others to `/login`.
- **`error.tsx`** — Global error boundary component.

### Auth Group (`app/(auth)/`)
- **`login/page.tsx`** — Renders `<LoginForm>`. Redirects to `/dashboard` on success.
- **`logout/page.tsx`** — Calls `/api/auth/logout`, redirects to `/login`.

### POS Group (`app/(pos)/`)
- **`dashboard/page.tsx`** — Main 985-line POS client component. Features:
  - Activity grid + pricing toggle (local/foreign)
  - Cart (CartItem[] with quantity)
  - Payment confirmation modal (cash/card)
  - Ticket preview after checkout
  - Transaction history (today's sessions)
  - **Exchange flow**: "Exchange" button → `TodayTicketsModal` → select ticket → pick new activity → `POST /api/transactions/[id]/exchange`
  - **Split exchange**: Exchange high-value ticket into multiple lower-denomination tickets
  - Daily summary panel
  - Web Serial / network printer integration

### Admin Group (`app/(admin)/`)
- **`layout.tsx`** — Wraps all admin pages with `<AdminSidebar>`.
- **`admin/page.tsx`** — Dashboard overview with KPI cards.
- **`admin/activities/page.tsx`** — Activity list + search + inline edit.
- **`admin/activities/new/page.tsx`** — New activity form.
- **`admin/activities/[id]/page.tsx`** — Edit activity form.
- **`admin/categories/page.tsx`** — Category management.
- **`admin/users/page.tsx`** — User list + status.
- **`admin/users/new/page.tsx`** / **`[id]/page.tsx`** — `<UserForm>`.
- **`admin/pricing/page.tsx`** — `<PricingTable>` for local/foreign price management.
- **`admin/refund/page.tsx`** — Refund by token number lookup.
- **`admin/audit-log/page.tsx`** — `<AuditLog>` component.
- **`admin/backup/page.tsx`** — Manual database backup (`.json`, `.sql`, or both) & `.json` restore UI.
- **`admin/maintenance/page.tsx`** — DB maintenance tools.
- **`admin/reports/`** — Report sub-pages (see Reports section below).
- **`admin/vendor/page.tsx`** — Vendor overview.
- **`admin/vendor/reports/page.tsx`** — Vendor activity report with Start/End time filters.

### Report Pages

All report pages follow the same pattern:
1. Render filter controls (date range, cashier/activity selectors, start/end time).
2. User clicks **Generate** → `appliedFilters` state updates → hook fetches data.
3. Table renders with totals footer.
4. Export buttons trigger XLSX/PDF download.

| Page | Report Type | Special Filters |
|---|---|---|
| `reports/activity` | Per-activity sales summary | Start Time, End Time, Activity dropdown |
| `reports/cashier` | Per-cashier summary | Date range, Cashier |
| `reports/daily` | Daily breakdown | Date range |
| `reports/shift` | All transactions in time window | Start Time, End Time (shift preset 16:00–02:00) |
| `reports/transactions` | Paginated transaction log | Date range, Cashier, Activity, include cancelled |

---

## 9. Components

### POS Components (`components/pos/`)

#### `ActivityGrid.tsx`
Grid of `<ActivityButton>` elements. Groups activities by category. Accepts `onSelect` callback.

#### `ActivityButton.tsx`
Single activity tile showing name, price (local/foreign based on mode), optional image. Tap adds to cart. Debounced (300ms) to prevent double-tap.

#### `PricingToggle.tsx`
Local / Foreign toggle. Writes to `usePriceModeStore`.

#### `PaymentConfirmation.tsx`
Modal shown at checkout. Displays cart summary, total, payment method selector (cash/card). On confirm: calls `createBulkTransactions`.

#### `TicketPreview.tsx`
Shows issued tickets after checkout. Provides print buttons (network or Web Serial). `PrintedTicket` type exported.

#### `TransactionHistory.tsx`
Shows current session's transactions. Supports cancel and reprint per-ticket.

#### `DailySummary.tsx`
Shows today's sales totals for the current cashier.

#### `TodayTicketsModal.tsx`
> **Exchange ticket picker** — opened when cashier clicks "Exchange".

- On open: fetches tickets from **today −2 days through today +2 days** (5-day window, Asia/Colombo).
- Real-time token number search (`useMemo` filter over loaded data).
- Excludes already-exchanged tickets (`exchanged_to_transaction_id !== null`).
- Shows date/time stamp for each ticket (month/day format via `formatDateTime`).
- Header badge shows the date range (e.g. "23 Nov – 27 Nov").
- `onSelectTicketToExchange(transactionId, ticket)` callback passes full ticket object.

**Date window logic:**
```ts
// Colombo today as YYYY-MM-DD
const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', ... });
const todayStr = formatter.format(now); // e.g. "2026-11-25"
const [year, month, day] = todayStr.split('-').map(Number);

// −2 days using Date.UTC for leap-year safety
const startMs = Date.UTC(year, month - 1, day - 2);
const endMs   = Date.UTC(year, month - 1, day + 2);
const startISO = `${formatDate(startMs)}T00:00:00+05:30`;
const endISO   = `${formatDate(endMs)}T23:59:59+05:30`;
```

### Admin Components (`components/admin/`)

#### `AdminSidebar.tsx`
Navigation sidebar for all admin pages.

#### `AuditLog.tsx`
Displays paginated audit log with action type, entity, user, timestamp.

#### `ImageUpload.tsx`
Activity image upload widget (Supabase storage).

#### `PricingTable.tsx`
Editable table for local/foreign prices across all activities.

#### `UserForm.tsx`
Create/edit user form with role selector.

### Auth Components (`components/auth/`)

#### `LoginForm.tsx`
Email + password form. Calls `POST /api/auth/login`. Cookie-based session.

#### `LogoutButton.tsx`
Triggers `POST /api/auth/logout` and redirects.

### UI (`components/ui/`)

#### `button.tsx`
CVA-based button with variants: `default`, `outline`, `ghost`, `destructive`, `link`.

---

## 10. Hooks

### `useTransactions(options)`
Full-featured transactions hook.

**Options:** `page`, `limit`, `transactionGroupId`, `includeCancelled`, `autoFetch`, `startDate`, `endDate`, `skipCount`

**Returns:**
- `transactions` — `TransactionWithToken[]`
- `summary` — `{ total, page, limit, totalPages, transactionCount, groupTotalAmount, currentGroupId }`
- `isLoading`, `isMutating`, `isLoadingMore`, `hasMore`, `error`
- `refetch()`, `loadMore()`
- `startGroup(notes?)` — POST to `/api/transaction-groups`
- `endCurrentGroup()` — PATCH to `/api/transaction-groups`
- `createTransaction(input)` — POST to `/api/transactions`
- `createBulkTransactions(items, paymentMethod, idempotencyKey)` — POST to `/api/transactions/bulk`
- `cancelTransaction(id, reason?, cancelCode?)` — PATCH to `/api/transactions/[id]`
- `searchTransactions(input)` — GET from `/api/transactions/search`

### `useActivities(options)`
Activities + categories.

**Returns:** `activities`, `categories`, `categoryMap`, `isLoading`, `isMutating`, `error`, pagination, `refetch()`, `createActivity()`, `updateActivity()`, `deleteActivity()`

### `useAuth()`
Returns current user from `/api/auth/me`. Cached in component state.

### `usePosSummary()`
Returns today's sales totals for the POS dashboard.

### `useReports()`
All admin reports in one hook.

**Methods:** `loadDailyReport()`, `loadActivityReport()`, `loadCashierReport()`, `loadTransactionsReport()`, `loadShiftReport()`, `exportReport(type, format, filters)`

**Filters type (`ReportFilters`):** `date`, `from`, `to`, `startTime`, `endTime`, `cashierId`, `activityId`, `priceType`, `includeCancelled`, `page`, `limit`

### `useVendorReports()`
Vendor-scoped activity report.

**Filters type (`VendorReportFilters`):** `from`, `to`, `startTime`, `endTime`

**Methods:** `loadActivityReport(filters)`, `exportReport(format, filters)`

---

## 11. Zustand Stores

### `transactionGroup` (`stores/transactionGroup.ts`)
Tracks the current open transaction group for the POS session.

| State | Type | Description |
|---|---|---|
| `currentGroupId` | string? | Active group UUID |
| `createdAt` | string? | ISO timestamp |
| `transactionCount` | int | Tickets in current group |
| `totalAmount` | number | Running total |

**Actions:** `startNewGroup(groupId, startedAt?)`, `endGroup()`, `increment(amount)`, `setFromServer({id, transaction_count, total_amount})`, `getItemCount()`

### `printerStatus` (`stores/printerStatus.ts`)
Network printer status (IP: 192.168.1.100, port: 9100 by default).

**Actions:** `setOnline(ip, port, checkedAt?)`, `setOffline(reason)`, `checkStatus()` (hits `/api/health`)

### `webPrinter` (`stores/webPrinter.ts`)
Web Serial API printer (browser-side ESC/POS over serial port).

**Actions:** `connect()`, `disconnect()`, `printReceipts(tickets[])`

The `buildPrintData(ticket)` function generates a 48-char-wide ESC/POS receipt with:
- Header: `PORT CITY REPUBLIC`
- Bold token number
- Activity name, date, time, cashier, token position
- Bold amount, transaction reference
- Footer: "Please surrender this token at the activity point."
- Full paper cut

### `priceMode` (`stores/priceMode.ts`)
Toggle between `local` and `foreign` price type.

### `notifications` (`stores/notifications.ts`)
Toast notification queue.

---

## 12. Library Utilities

### `lib/constants.ts`
Central constants:

| Constant | Value | Description |
|---|---|---|
| `TOKEN_PREFIX` | `'CWPCCMB'` | Token number prefix |
| `TIMEZONE_COLOMBO` | `'Asia/Colombo'` | Canonical timezone |
| `DATE_FORMAT` | `'dd-MM-yyyy'` | Display format |
| `TIME_FORMAT` | `'hh:mm:ss a'` | Display format |
| `DATETIME_FORMAT` | `'dd-MM-yyyy hh:mm:ss a'` | Display format |
| `EXCHANGE_SPLIT_TEMPLATES` | object | 3×500, 1000+500, 2×500 |
| `RATE_LIMITS` | object | Per-endpoint rate limits |
| `TIMEOUTS` | object | Printer/session/API timeouts |
| `ESCPOS_CONFIG` | object | Printer width/size settings |

### `lib/dateUtils.ts`
All timezone-aware date functions. Always uses `date-fns-tz` with `'Asia/Colombo'`.

| Function | Description |
|---|---|
| `getColomboDates()` | Returns `{utcNow, colomboNow, colomboDateStr, ...}` |
| `formatTokenDate(date?)` | `yyyyMMdd` in Colombo TZ |
| `formatColomboDate(date, fmt?)` | Formats date in Colombo TZ |
| `formatColomboDateTime(date, fmt?)` | Formats datetime in Colombo TZ |
| `getColomboStartOfDay(date?)` | Midnight in Colombo as UTC Date |
| `getColomboEndOfDay(date?)` | 23:59:59.999 in Colombo as UTC Date |
| `parseColomboDate(dateStr, fmt?)` | Parse local date string to UTC |
| `computeShiftWindowUtc(fromDate, toDate, startTime, endTime)` | Compute UTC window for a named shift; handles midnight crossover |
| `utcToColombo(date)` | Convert UTC Date → Colombo local Date |
| `colomboToUtc(date)` | Colombo local → UTC |
| `getNowISO()` | Current UTC ISO string |
| `isColomboToday(date)` | True if date is today in Colombo |

### `lib/schemas.ts`
Zod schemas for all API inputs:
- `LoginSchema` — email + password
- `ActivitySchema` / `UpdateActivitySchema`
- `CategorySchema` / `UpdateCategorySchema`
- `TransactionSchema` — single transaction
- `BulkTransactionSchema` — bulk checkout (max 20 activities, 50 each)
- `ExchangeSplitSchema` — split exchange (option + activity_ids[2–3])
- `PrintRequestSchema`
- `CreateUserSchema` / `UpdateUserSchema`
- `RefundTokenSchema`
- `PaginationSchema`
- `validateInput<T>(schema, input)` — returns `{valid, data}` or `{valid, errors[]}`

### `lib/errors.ts`
Error class hierarchy:

```
ApiErrorBase
├── UnauthorizedError   (401)
├── ForbiddenError      (403)
├── NotFoundError       (404)
├── ValidationError     (400)
├── ConflictError       (409)
├── RateLimitError      (429)
├── PrintError          (500)
├── DatabaseError       (500)
└── PrinterDiscoveryError (500)
```

Helpers: `isApiError()`, `isError()`, `toApiError(unknown)` → normalizes any thrown value.

### `lib/supabase-server.ts`
- `createSupabaseServerClient()` — SSR client via `@supabase/ssr` with cookie access. Used for authenticated user operations.
- `supabaseServer` — Service-role client (bypasses RLS). Used for admin operations and exchange logic.

### `lib/supabase-client.ts`
- `createSupabaseBrowserClient()` — Singleton browser client via `@supabase/ssr`.

### `lib/auth.ts`
- `requireAuth(request)` — Extracts Bearer token or cookie, validates with Supabase, returns `User`. Throws `UnauthorizedError`.
- `requireAdminOrVendorAuth(request)` — Calls `requireAuth` then checks role. Throws `ForbiddenError` for cashiers.
- `getServerSessionUser()` — SSR session user via cookie client.

### `lib/transactions.ts`
Group-level transaction helpers:
- `getActiveTransactionsInGroup(supabase, groupId)` — Non-cancelled transactions ordered by `created_at`, `id`.
- `resequenceGroupTransactions(supabase, groupId)` — Re-assigns `token_index` / `token_total` to all active transactions in a group after a cancellation or exchange.
- `getTransactionGroupStats(supabase, groupIds[])` → `Map<groupId, {transaction_count, total_amount}>`.

### `lib/report-data.ts`
Server-side report data fetching. All queries run via service-role client.

Key function: `fetchActivityReportData(filters)` — When `start_time`/`end_time` are provided:
1. Bypasses RPC and queries `transactions` table directly.
2. Computes UTC window using `computeShiftWindowUtc`.
3. Paginates up to 50,000 rows.
4. Resolves activity names via separate `activities` query.
5. Aggregates into `ActivityReportRow[]`.

### `lib/export-helpers.ts`
- `createExcelBufferSheets(sheets[])` → `ArrayBuffer` — Multi-sheet XLSX.
- `buildReportFilename(prefix, extension)` — Timestamped filename.
- PDF generation via `pdf-lib` for tabular reports.

### `lib/printer.ts`
Server-side ESC/POS via `node-thermal-printer`:
- `TicketPayload` type — `tokenNumber`, `activityName`, `amount`, `transactionNumber`, `cashierName`, `tokenIndex`, `tokenTotal`, `transactionCreatedAt`, `isExchanged?`
- `buildTicket(printer, payload)` — Builds 32-char-wide receipt with aligned table rows, bold token number, `** EXCHANGED **` banner if applicable.
- Serialized print queue — concurrent prints are queued.

### `lib/rateLimit.ts`
In-memory sliding window rate limiter. `rateLimit(key, attempts, windowMs)` → `boolean`.

### `lib/request-user.ts`
`requireRequestUser()` — Reads session from Next.js cookies (server action context). Used in route handlers.

### `lib/backup.ts`
- `BACKUP_TABLES` — Topological dependency order for all 9 tables (`users`, `categories`, `activities`, `transaction_groups`, `transactions`, `tokens`, `audit_log`, `error_logs`, `printer_status_cache`).
- `BackupPayloadSchema` — Zod validator for uploaded `.json` backup files.
- `generateSqlBackup(backup)` — Generates a self-contained PostgreSQL `.sql` script with idempotent schema creation (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) and `INSERT ... ON CONFLICT (id) DO UPDATE` statements (including 2-pass exchange link restoration on `transactions`).

---

## 13. TypeScript Types

### `types/transaction.ts`
```ts
type PriceType = 'local' | 'foreign';
type PrintStatus = 'pending' | 'printed' | 'failed';
type PaymentMethod = 'cash' | 'card';

interface Transaction {
  id, transaction_group_id, cashier_id, activity_id,
  price_type, payment_method, amount,
  token_index?, token_total?, txn_reference,
  print_status, printed_at?, cancelled_at?,
  exchanged_to_transaction_id?, exchanged_from_transaction_id?,
  is_exchanged?, created_at, updated_at
}
```

### `types/activity.ts`
```ts
interface Activity {
  id, name, description?, category_id?, vendor_id?, image_url?,
  local_price, foreign_price, is_active, display_order,
  created_at, updated_at
}
```

### `types/report.ts`
- `ActivityReportRow` — per-activity counts + amounts (local/foreign/total)
- `CashierReportRow` — per-cashier summary with per-activity breakdown
- `DailyReportRow` — per-cashier+date with activity breakdown
- `ShiftReportRow` — individual transaction within shift window
- `TransactionReportRow` — full transaction for log view

### `types/database.ts`
Auto-generated Supabase types for all tables, views, and RPC functions.

> [!NOTE]
> Regenerate with: `supabase gen types typescript --local > types/database.ts`

---

## 14. Key Business Logic

### Bulk Checkout Flow
```
Cashier selects activities + quantities → PaymentConfirmation modal
→ createBulkTransactions(items, paymentMethod, idempotencyKey)
→ POST /api/transactions/bulk
→ Supabase RPC `atomic_bulk_checkout` (migration 020)
   - Creates transaction_group
   - Inserts all transactions atomically
   - Generates token numbers via `generate_token_number()`
   - Inserts token rows
   - Marks group completed
→ Returns { transaction_group_id, transactions[], transaction_count, total_amount, replayed }
→ TicketPreview shown with print buttons
```

Idempotency: if the same `idempotency_key` is replayed (network retry), the server returns the previously committed result (`replayed: true`) without double-charging.

### Exchange Flow (Simple — same price)
```
Cashier clicks "Exchange" button
→ TodayTicketsModal opens (5-day window: today −2 to +2)
→ Cashier finds ticket by token number search
→ Selects ticket → Modal closes → Exchange activity picker opens
→ Cashier picks new activity (must have same price)
→ POST /api/transactions/[id]/exchange { activity_id: newId }

Server logic:
1. Fetch original transaction (must be active, not already exchanged)
2. Find existing token_number by traversing exchange chain back to root
3. Validate new activity (active, same price)
4. Generate txn_reference (suffix 'E')
5. Insert new transaction (exchanged_from_transaction_id = original.id)
6. Cancel original (cancelled_at = now, exchanged_to_transaction_id = new.id, is_exchanged = true)
7. Resequence group (re-assign token_index + token_total to all active siblings)
8. Reassign token row to new transaction (token_number unchanged!)
9. Write audit log
→ Returns { original_id, new_transaction: { ...newTxn, token_index, token_total, token_number } }
```

**Token number is preserved** — the existing token row is updated (`UPDATE tokens SET transaction_id = newTxn.id`), keeping the same `token_number` string. The physical ticket the customer holds remains valid.

Exchanges can be chained unlimited times. Chain traversal:
```
exchanged_from_transaction_id → parent → parent → root (has token row)
```

### Split Exchange Flow
```
POST /api/transactions/[id]/exchange { split: { option, activity_ids[] } }

Options (EXCHANGE_SPLIT_TEMPLATES):
  '3x500'    → LKR 1500 ticket → 3 × LKR 500
  '1000+500' → LKR 1500 ticket → LKR 1000 + LKR 500
  '2x500'    → LKR 1000 ticket → 2 × LKR 500

Server logic:
1. Validate split option and original amount match
2. Validate each target activity price matches denomination
3. Generate txn_references + new token_numbers for each slot
4. Insert all new transactions in one batch
5. Cancel original (with optimistic concurrency check)
6. Resequence group
7. Insert new token rows (new token_numbers — not preserved as they are new distinct tickets)
8. Write audit log
```

### Time-Filtered Activity Reports
When `start_time` and `end_time` are provided to the activity report:
1. `computeShiftWindowUtc(fromDate, toDate, startTime, endTime)` converts Colombo HH:MM times to UTC instants.
2. If `endTime <= startTime` (midnight-crossing shift), `endDate` is bumped +1 day.
3. Direct SQL query on `transactions` table with `.gte('created_at', startUtc).lte('created_at', endUtc)`.
4. Up to 50,000 rows paged in batches.

---

## 15. Migration History

| Migration | Purpose |
|---|---|
| `001_create_auth_tables.sql` | `users` table, login attempt tracking |
| `002_create_categories.sql` | `categories` table |
| `003_create_activities.sql` | `activities` table |
| `004_create_transaction_groups.sql` | `transaction_groups` table |
| `005_create_transactions.sql` | `transactions` table |
| `006_create_tokens.sql` | `tokens` table |
| `007_create_audit_log.sql` | `audit_log` table |
| `008_create_error_logs.sql` | `error_logs` table |
| `009_create_printer_status_cache.sql` | `printer_status_cache` table |
| `010_setup_sequences_and_functions.sql` | `daily_token_seq`, `generate_token_number()`, `generate_txn_reference()`, `reset_daily_token_sequence()` |
| `011_create_materialized_view.sql` | `daily_summary` materialized view |
| `012_setup_rls_policies.sql` | Row Level Security for all tables |
| `013_add_activity_images.sql` | `image_url` column on `activities` |
| `014_add_payment_methods.sql` | `payment_method` column (`cash`/`card`) on `transactions` |
| `015_add_exchange_support.sql` | Exchange columns on `transactions` |
| `015_add_vendor_role.sql` | `vendor` role + `vendor_id` on `activities` |
| `016_add_deleted_at_to_activities.sql` | Soft delete for activities |
| `016_create_exchange_transaction_rpc.sql` | Exchange stored procedure (superseded by route handler) |
| `017_add_is_exchanged_flag.sql` | `is_exchanged` bool on `transactions` |
| `018_add_activity_report_rpc.sql` | `get_activity_report()` RPC |
| `019_add_cashier_report_rpc.sql` | `get_cashier_report()` RPC |
| `020_atomic_bulk_checkout.sql` | `atomic_bulk_checkout()` RPC for idempotent bulk sales |
| `021_set_db_timezone_colombo.sql` | Sets DB timezone to `Asia/Colombo` |
| `022_add_pos_transaction_indexes.sql` | Performance indexes for POS queries |
| `023_add_pos_daily_summary_rpc.sql` | `get_pos_daily_summary()` RPC |
| `024_optimize_database_performance.sql` | Additional query optimization indexes |
| `025_fix_rls_admin_policies.sql` | Fixes admin RLS policy gaps |

---

## Appendix: Data Flow Diagrams

```mermaid
flowchart TD
    A["Cashier: Selects Activities"] --> B["Cart (CartItem[])"]
    B --> C["PaymentConfirmation Modal"]
    C --> D["POST /api/transactions/bulk"]
    D --> E["Supabase: atomic_bulk_checkout RPC"]
    E --> F["Tokens Generated (CWPCCMB-YYYYMMDD-NNNN)"]
    F --> G["TicketPreview Component"]
    G --> H1["Network Printer (node-thermal-printer)"]
    G --> H2["Web Serial Printer (ESC/POS)"]
```

```mermaid
flowchart TD
    E1["Exchange Button Clicked"] --> M["TodayTicketsModal"]
    M --> M2["Fetch ±2 day window\n/api/transactions/search"]
    M2 --> M3["Real-time token search"]
    M3 --> M4["Select Ticket"]
    M4 --> A2["Select New Activity\n(same price)"]
    A2 --> X["POST /api/transactions/[id]/exchange"]
    X --> X1["Fetch original + traverse token chain"]
    X1 --> X2["Insert new transaction"]
    X2 --> X3["Cancel original + link"]
    X3 --> X4["Resequence group"]
    X4 --> X5["Reassign token row (same token_number)"]
    X5 --> X6["Audit log"]
    X6 --> DONE["Return new_transaction"]
```

```mermaid
flowchart LR
    Browser["Browser (React)"] -->|"cookie auth"| NextAPI["Next.js API Routes"]
    NextAPI -->|"service-role key"| SB["Supabase Postgres"]
    NextAPI -->|"TCP 9100"| Printer["Thermal Printer"]
    Browser -->|"Web Serial"| SerialPrinter["Serial Printer"]
```
