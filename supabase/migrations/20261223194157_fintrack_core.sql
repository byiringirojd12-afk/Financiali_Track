create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  currency text not null default 'RWF',
  timezone text not null default 'Africa/Kigali',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('cash','bank','mobile_money','credit','investment')),
  institution text,
  currency text not null default 'RWF',
  opening_balance bigint not null default 0,
  balance bigint not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('income','expense')),
  color text not null default '#5B8DEF',
  created_at timestamptz not null default now(),
  unique(user_id, name, kind)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid references public.accounts(id),
  from_account_id uuid references public.accounts(id),
  to_account_id uuid references public.accounts(id),
  category_id uuid references public.categories(id),
  goal_id uuid,
  type text not null check (type in ('income','expense','transfer','savings')),
  amount bigint not null check (amount > 0),
  description text not null,
  transaction_date date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (type = 'income' and account_id is not null and from_account_id is null and to_account_id is null)
    or (type = 'expense' and account_id is not null and from_account_id is null and to_account_id is null)
    or (type = 'transfer' and account_id is null and from_account_id is not null and to_account_id is not null and from_account_id <> to_account_id)
    or (type = 'savings' and account_id is not null and goal_id is not null)
  )
);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  period text not null check (period in ('weekly','monthly')),
  amount_limit bigint not null check (amount_limit > 0),
  start_date date not null,
  end_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  target_amount bigint not null check (target_amount > 0),
  target_date date,
  balance bigint not null default 0 check (balance >= 0),
  account_id uuid references public.accounts(id),
  is_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.transactions
  add constraint transactions_goal_fk foreign key (goal_id) references public.savings_goals(id) on delete restrict;

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references public.savings_goals(id) on delete restrict,
  transaction_id uuid not null references public.transactions(id) on delete restrict,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now()
);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  amount bigint not null check (amount >= 0),
  due_day integer not null check (due_day between 1 and 31),
  frequency text not null check (frequency in ('weekly','monthly')),
  account_id uuid references public.accounts(id),
  category_id uuid references public.categories(id),
  next_due_date date not null,
  is_active boolean not null default true,
  last_paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  entity_type text,
  entity_id uuid,
  is_read boolean not null default false,
  delivery_status text not null default 'pending' check (delivery_status in ('pending','sent','failed','not_requested')),
  scheduled_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique(user_id, kind, entity_type, entity_id, scheduled_at)
);

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bill_reminders boolean not null default true,
  budget_alerts boolean not null default true,
  goal_updates boolean not null default true,
  reminder_days integer not null default 3 check (reminder_days between 0 and 30),
  updated_at timestamptz not null default now()
);

alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.bills enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.profiles enable row level security;

create policy "own_profiles" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy "own_accounts" on public.accounts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_categories" on public.categories for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_transactions" on public.transactions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_budgets" on public.budgets for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_goals" on public.savings_goals for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_contributions" on public.goal_contributions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_bills" on public.bills for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_notifications" on public.notifications for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_notification_preferences" on public.notification_preferences for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  );

  insert into public.notification_preferences (user_id)
  values (new.id);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.apply_transaction_balance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.type = 'income' then
      update public.accounts
      set balance = balance - old.amount, updated_at = now()
      where id = old.account_id;
    elsif old.type = 'expense' then
      update public.accounts
      set balance = balance + old.amount, updated_at = now()
      where id = old.account_id;
    elsif old.type = 'transfer' then
      update public.accounts
      set balance = balance + old.amount, updated_at = now()
      where id = old.from_account_id;

      update public.accounts
      set balance = balance - old.amount, updated_at = now()
      where id = old.to_account_id;
    elsif old.type = 'savings' then
      update public.accounts
      set balance = balance + old.amount, updated_at = now()
      where id = old.account_id;

      update public.savings_goals
      set balance = balance - old.amount,
          is_completed = false,
          updated_at = now()
      where id = old.goal_id;
    end if;

    return old;
  end if;

  if tg_op = 'UPDATE' then
    perform public.apply_transaction_balance_delete(old);
  end if;

  if tg_op in ('INSERT','UPDATE') then
    if new.category_id is not null and not exists (
      select 1
      from public.categories c
      where c.id = new.category_id and c.user_id = new.user_id
    ) then
      raise exception 'Category does not belong to transaction user';
    end if;

    if new.account_id is not null and not exists (
      select 1
      from public.accounts a
      where a.id = new.account_id and a.user_id = new.user_id
    ) then
      raise exception 'Account does not belong to transaction user';
    end if;

    if new.from_account_id is not null and not exists (
      select 1
      from public.accounts a
      where a.id = new.from_account_id and a.user_id = new.user_id
    ) then
      raise exception 'Source account does not belong to transaction user';
    end if;

    if new.to_account_id is not null and not exists (
      select 1
      from public.accounts a
      where a.id = new.to_account_id and a.user_id = new.user_id
    ) then
      raise exception 'Destination account does not belong to transaction user';
    end if;

    if new.goal_id is not null and not exists (
      select 1
      from public.savings_goals g
      where g.id = new.goal_id and g.user_id = new.user_id
    ) then
      raise exception 'Savings goal does not belong to transaction user';
    end if;
  end if;

  if new.type = 'income' then
    update public.accounts
    set balance = balance + new.amount, updated_at = now()
    where id = new.account_id;
  elsif new.type = 'expense' then
    update public.accounts
    set balance = balance - new.amount, updated_at = now()
    where id = new.account_id;
  elsif new.type = 'transfer' then
    update public.accounts
    set balance = balance - new.amount, updated_at = now()
    where id = new.from_account_id;

    update public.accounts
    set balance = balance + new.amount, updated_at = now()
    where id = new.to_account_id;
  elsif new.type = 'savings' then
    update public.accounts
    set balance = balance - new.amount, updated_at = now()
    where id = new.account_id;

    update public.savings_goals
    set balance = balance + new.amount,
        is_completed = (balance + new.amount >= target_amount),
        updated_at = now()
    where id = new.goal_id;
  end if;

  return new;
end;
$$;

create or replace function public.apply_transaction_balance_delete(old public.transactions)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.type = 'income' then
    update public.accounts
    set balance = balance - old.amount, updated_at = now()
    where id = old.account_id;
  elsif old.type = 'expense' then
    update public.accounts
    set balance = balance + old.amount, updated_at = now()
    where id = old.account_id;
  elsif old.type = 'transfer' then
    update public.accounts
    set balance = balance + old.amount, updated_at = now()
    where id = old.from_account_id;

    update public.accounts
    set balance = balance - old.amount, updated_at = now()
    where id = old.to_account_id;
  elsif old.type = 'savings' then
    update public.accounts
    set balance = balance + old.amount, updated_at = now()
    where id = old.account_id;

    update public.savings_goals
    set balance = balance - old.amount,
        is_completed = false,
        updated_at = now()
    where id = old.goal_id;
  elsif old.type = 'savings_withdrawal' then
    update public.accounts
    set balance = balance - old.amount, updated_at = now()
    where id = old.account_id;

    update public.savings_goals
    set balance = balance + old.amount,
        is_completed = false,
        updated_at = now()
    where id = old.goal_id;
  end if;
end;
$$;

drop trigger if exists transactions_balance_trigger on public.transactions;

create trigger transactions_balance_trigger
after insert or update or delete on public.transactions
for each row execute function public.apply_transaction_balance();

create or replace function public.initialize_account_balance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.balance := new.opening_balance;
  return new;
end;
$$;

drop trigger if exists accounts_initialize_balance on public.accounts;

create trigger accounts_initialize_balance
before insert on public.accounts
for each row execute function public.initialize_account_balance();

create or replace function public.generate_bill_notifications()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_count integer := 0;
begin
  insert into public.notifications (
    user_id,
    kind,
    title,
    body,
    entity_type,
    entity_id,
    scheduled_at
  )
  select
    b.user_id,
    'bill_due',
    b.name || ' is due',
    'Due ' || to_char(b.next_due_date, 'DD Mon YYYY')
      || ' for ' || b.amount::text || ' RWF',
    'bill',
    b.id,
    (b.next_due_date - coalesce(p.reminder_days, 3))::timestamp
      at time zone 'Africa/Kigali'
  from public.bills b
  left join public.notification_preferences p on p.user_id = b.user_id
  where b.is_active
    and coalesce(p.bill_reminders, true)
    and ((b.next_due_date - coalesce(p.reminder_days, 3))::timestamp
      at time zone 'Africa/Kigali') <= now()
    and b.next_due_date >= (now() at time zone 'Africa/Kigali')::date
  on conflict do nothing;

  get diagnostics inserted_count = row_count;

  return inserted_count;
end;
$$;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

create extension if not exists pg_cron;

do $$
declare
  existing_job record;
  cron_timezone text;
begin
  if exists (
    select 1
    from pg_extension
    where extname = 'pg_cron'
  ) then
    if not exists (
      select 1
      from pg_catalog.pg_roles r
      where r.rolname = current_user
        and (r.rolsuper or r.rolbypassrls)
    ) then
      raise exception 'FINTRACK cron setup requires a role that can inspect all pg_cron job owners';
    end if;

    cron_timezone := coalesce(current_setting('cron.timezone', true), 'GMT');
    if cron_timezone not in ('UTC', 'GMT', 'Etc/UTC') then
      raise exception 'FINTRACK requires cron.timezone UTC (or an equivalent GMT setting); current setting is %',
        cron_timezone;
    end if;

    select j.jobid, j.database, j.username, j.schedule, j.command, j.active
    into existing_job
    from cron.job j
    where j.jobname = 'fintrack-daily-notifications'
      and (j.database = current_database() or j.username = current_user)
    order by (j.database = current_database()) desc,
      (j.username = current_user) desc,
      j.jobid
    limit 1;

    if found then
      if existing_job.database <> current_database() then
        raise exception 'FINTRACK notification job name is already used in database % by role %, refusing to modify it',
          existing_job.database, existing_job.username;
      elsif existing_job.username <> current_user then
        raise exception 'FINTRACK notification job already belongs to role %; refusing to alter or duplicate it',
          existing_job.username;
      elsif not existing_job.active
        or existing_job.schedule <> '15 3 * * *'
        or existing_job.command <> 'select public.generate_bill_notifications();'
      then
        perform cron.alter_job(
          existing_job.jobid,
          schedule := '15 3 * * *',
          command := 'select public.generate_bill_notifications();',
          active := true
        );
      end if;
    else
      perform cron.schedule(
        'fintrack-daily-notifications',
        '15 3 * * *',
        'select public.generate_bill_notifications();'
      );
    end if;
  end if;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.apply_transaction_balance() from public, anon, authenticated;
revoke all on function public.apply_transaction_balance_delete(public.transactions) from public, anon, authenticated;
revoke all on function public.initialize_account_balance() from public, anon, authenticated;
revoke all on function public.generate_bill_notifications() from public, anon, authenticated;
grant execute on function public.generate_bill_notifications() to service_role;
