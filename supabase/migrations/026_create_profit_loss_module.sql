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

-- Initialize default 6-digit access code ('991113') hashed with bcrypt if no row exists
insert into public.profit_loss_access_settings (code_hash)
select crypt('991113', gen_salt('bf', 10))
where not exists (select 1 from public.profit_loss_access_settings);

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
