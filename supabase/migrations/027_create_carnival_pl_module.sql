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
