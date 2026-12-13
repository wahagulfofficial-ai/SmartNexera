-- ===========================================================================
-- AI assistant SaaS: manual Fawran payments (Phase 3, first version)
--
-- The owner collects payment through Fawran (Qatar instant bank transfer).
-- Fawran is not a card checkout, so the flow is:
--   1. A workspace owner/admin sees the amount (seats x price x months) and
--      the Fawran account on the billing page, sends the transfer from their
--      bank app, and submits the transfer reference.
--   2. A SmartNexera platform admin checks the bank account and confirms or
--      rejects the payment. Only a confirmed payment activates paid access.
-- The customer's own report never activates anything. No card data exists.
-- ===========================================================================

alter table public.saas_plans
  add column if not exists payment_method text not null default 'fawran' check (payment_method in ('fawran', 'none')),
  add column if not exists payment_account text check (char_length(payment_account) <= 60),
  add column if not exists payment_account_name text check (char_length(payment_account_name) <= 120),
  add column if not exists payment_instructions text check (char_length(payment_instructions) <= 1000),
  add column if not exists local_currency text not null default 'QAR' check (local_currency ~ '^[A-Z]{3}$'),
  add column if not exists local_rate numeric(12, 4) not null default 3.64 check (local_rate > 0);

-- Account number from the owner. QAR is pegged at 3.64 per USD; editable in /admin/workspaces.
update public.saas_plans
set payment_account = coalesce(payment_account, '+974 5006 3073')
where key = 'assistant_standard';

create table if not exists public.workspace_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  submitted_by uuid references auth.users (id) on delete set null,
  method text not null default 'fawran' check (method in ('fawran')),
  months integer not null check (months between 1 and 12),
  seats integer not null check (seats >= 1),
  price_cents integer not null check (price_cents >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount_cents integer not null check (amount_cents >= 0),
  local_currency text not null check (local_currency ~ '^[A-Z]{3}$'),
  local_amount numeric(14, 2) not null check (local_amount >= 0),
  payer_reference text not null check (char_length(payer_reference) between 3 and 120),
  payer_name text check (char_length(payer_name) <= 120),
  note text check (char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 500),
  period_start timestamptz,
  period_end timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists workspace_payments_ws_idx on public.workspace_payments (workspace_id, created_at desc);
create index if not exists workspace_payments_pending_idx on public.workspace_payments (status, created_at) where status = 'pending';
-- The same transfer reference cannot be submitted twice.
create unique index if not exists workspace_payments_reference_uniq on public.workspace_payments (method, lower(payer_reference));

alter table public.workspace_payments enable row level security;
create policy "admins read payments" on public.workspace_payments for select to authenticated
  using (public.ws_is_admin(workspace_id) or coalesce(public.is_admin(), false));

-- Paid period handling: an active subscription whose paid period has ended
-- is past_due for the plan's grace days, then expired. Data is never deleted.
create or replace function public.ws_effective_status(ws uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when w.status = 'suspended' then 'suspended'
    when s.status = 'trialing' and now() >= s.trial_ends_at then 'expired'
    when s.status = 'active' and s.current_period_end is not null and now() >= s.current_period_end then
      case when now() < s.current_period_end + make_interval(days => p.grace_days) then 'past_due' else 'expired' end
    when s.status = 'past_due' and s.grace_until is not null and now() >= s.grace_until then 'expired'
    else s.status
  end
  from public.workspaces w
  join public.workspace_subscriptions s on s.workspace_id = w.id
  join public.saas_plans p on p.key = s.plan_key
  where w.id = ws;
$$;

-- Workspace owner/admin reports a Fawran transfer. Allowed while the trial
-- has expired (so they can reactivate), not while suspended. The amount is
-- computed here from the plan and active seats, never taken from the client.
create or replace function public.submit_payment(ws uuid, p_months integer, p_reference text, p_payer_name text, p_note text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  plan public.saas_plans;
  seats integer;
  amount integer;
  pid uuid;
begin
  if not public.ws_is_admin(ws) then raise exception 'forbidden' using errcode = '42501'; end if;
  if (select status from public.workspaces where id = ws) = 'suspended' then raise exception 'suspended' using errcode = '42501'; end if;
  if p_months not between 1 and 12 then raise exception 'invalid_months'; end if;
  if char_length(trim(coalesce(p_reference, ''))) < 3 then raise exception 'reference_required'; end if;
  if (select count(*) from public.workspace_payments where workspace_id = ws and status = 'pending') >= 3 then
    raise exception 'too_many_pending';
  end if;

  select p.* into plan from public.saas_plans p
  join public.workspace_subscriptions s on s.plan_key = p.key
  where s.workspace_id = ws;
  if plan.key is null or plan.price_cents is null or plan.payment_method <> 'fawran' then
    raise exception 'payments_not_configured';
  end if;

  select count(*) into seats from public.workspace_members where workspace_id = ws and status = 'active';
  seats := case when plan.billing_unit = 'per_workspace' then 1 else greatest(seats, 1) end;
  amount := plan.price_cents * seats * p_months;

  insert into public.workspace_payments (
    workspace_id, submitted_by, months, seats, price_cents, currency, amount_cents,
    local_currency, local_amount, payer_reference, payer_name, note)
  values (
    ws, auth.uid(), p_months, seats, plan.price_cents, plan.currency, amount,
    plan.local_currency, round(amount * plan.local_rate / 100.0, 2),
    trim(p_reference), nullif(trim(p_payer_name), ''), nullif(trim(p_note), ''))
  returning id into pid;

  perform public.ws_audit(ws, 'payment.submit', trim(p_reference),
    jsonb_build_object('months', p_months, 'seats', seats, 'amount_cents', amount, 'currency', plan.currency));
  return pid;
exception when unique_violation then
  raise exception 'duplicate_reference' using errcode = '23505';
end;
$$;

-- Platform admin confirms after seeing the money in the bank account.
-- Extends the paid period from the later of now and the current period end.
create or replace function public.platform_confirm_payment(p_id uuid, p_note text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  pay public.workspace_payments;
  sub public.workspace_subscriptions;
  starts timestamptz;
  ends timestamptz;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into pay from public.workspace_payments where id = p_id for update;
  if pay.id is null then raise exception 'not_found'; end if;
  if pay.status <> 'pending' then raise exception 'already_reviewed'; end if;

  select * into sub from public.workspace_subscriptions where workspace_id = pay.workspace_id for update;
  starts := case
    when sub.status = 'active' and sub.current_period_end is not null and sub.current_period_end > now() then sub.current_period_end
    else now() end;
  ends := starts + make_interval(months => pay.months);

  update public.workspace_payments
  set status = 'confirmed', reviewed_by = auth.uid(), reviewed_at = now(),
      review_note = nullif(trim(p_note), ''), period_start = starts, period_end = ends
  where id = p_id;

  update public.workspace_subscriptions
  set status = 'active', current_period_end = ends, grace_until = null, provider = 'fawran'
  where workspace_id = pay.workspace_id;

  perform public.ws_audit(pay.workspace_id, 'platform.confirm_payment', pay.payer_reference,
    jsonb_build_object('payment_id', p_id, 'months', pay.months, 'amount_cents', pay.amount_cents, 'period_end', ends),
    'platform_admin');
end;
$$;

create or replace function public.platform_reject_payment(p_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public
as $$
declare pay public.workspace_payments;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'reason_required'; end if;
  select * into pay from public.workspace_payments where id = p_id for update;
  if pay.id is null then raise exception 'not_found'; end if;
  if pay.status <> 'pending' then raise exception 'already_reviewed'; end if;
  update public.workspace_payments
  set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = trim(p_reason)
  where id = p_id;
  perform public.ws_audit(pay.workspace_id, 'platform.reject_payment', pay.payer_reference,
    jsonb_build_object('payment_id', p_id, 'reason', trim(p_reason)), 'platform_admin');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.submit_payment(uuid, integer, text, text, text)',
    'public.platform_confirm_payment(uuid, text)',
    'public.platform_reject_payment(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
