-- Owner-confirmed plan settings: an expired company stays read-only for
-- 30 days, and customers see "Fawran 214896" as the Fawran account name.
-- Already set on the live database on 2026-12-13; this keeps new
-- environments in step. Safe to run more than once.
alter table public.saas_plans alter column read_only_days set default 30;

update public.saas_plans
   set read_only_days = 30,
       payment_account_name = 'Fawran 214896'
 where key = 'assistant_standard';
