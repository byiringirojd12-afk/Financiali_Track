do $$
begin
  if current_setting('server_version_num')::integer < 150000 then
    raise exception 'FINTRACK financial ledger migration requires PostgreSQL 15 or newer';
  end if;

  if to_regclass('public.transactions') is null
    or to_regclass('public.accounts') is null
    or to_regclass('public.savings_goals') is null
    or to_regclass('public.goal_contributions') is null then
    raise exception 'FINTRACK financial ledger migration requires the existing core financial tables';
  end if;

  if to_regclass('public.goal_contributions_legacy') is not null then
    raise exception 'public.goal_contributions_legacy already exists; inspect the schema before retrying';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_class
    where oid = 'public.goal_contributions'::regclass
      and relkind = 'r'
  ) then
    raise exception 'public.goal_contributions must be the existing table before it can be preserved and replaced by a view';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.transactions'::regclass
      and conname = 'transactions_user_id_id_owner_key'
      and contype = 'u'
  ) then
    raise exception 'Expected owner-scoped transaction key is missing; apply the owner-scoped financial foreign-key migration first';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.transactions'::regclass
      and conname = 'transactions_type_check'
      and contype = 'c'
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.transactions'::regclass
      and conname = 'transactions_check'
      and contype = 'c'
  ) then
    raise exception 'Expected hardened transaction type and shape constraints are missing';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.accounts'::regclass
      and conname = 'accounts_user_id_id_owner_key'
      and contype = 'u'
  ) or not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.savings_goals'::regclass
      and conname = 'savings_goals_user_id_id_owner_key'
      and contype = 'u'
  ) then
    raise exception 'Expected owner-scoped account and goal keys are missing';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_trigger
    where tgrelid = 'public.transactions'::regclass
      and tgname = 'transactions_balance_trigger'
      and not tgisinternal
  ) then
    raise exception 'Expected transactions_balance_trigger is missing; inspect the applied schema before continuing';
  end if;

  if not (
    select relrowsecurity
    from pg_catalog.pg_class
    where oid = 'public.transactions'::regclass
  ) then
    raise exception 'Row-level security must be enabled on transactions';
  end if;

  if not (
    select relrowsecurity
    from pg_catalog.pg_class
    where oid = 'public.accounts'::regclass
  ) or not (
    select relrowsecurity
    from pg_catalog.pg_class
    where oid = 'public.savings_goals'::regclass
  ) then
    raise exception 'Row-level security must be enabled on accounts and savings_goals';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_attribute
    where attrelid = 'public.transactions'::regclass
      and attname in ('voided_at', 'replaces_transaction_id')
      and not attisdropped
  ) then
    raise exception 'Transaction history columns already exist; inspect the schema before retrying';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_trigger
    where tgrelid = 'public.savings_goals'::regclass
      and tgname = 'savings_goal_completion_sync'
      and not tgisinternal
  ) or exists (
    select 1
    from pg_catalog.pg_trigger
    where tgrelid = 'public.transactions'::regclass
      and tgname = 'transactions_history_guard'
      and not tgisinternal
  ) then
    raise exception 'A financial integrity trigger already exists; inspect the schema before applying this migration';
  end if;
end;
$$;

alter table public.transactions
  add column voided_at timestamptz,
  add column replaces_transaction_id uuid,
  add constraint transactions_replacement_not_self
    check (replaces_transaction_id is null or replaces_transaction_id <> id),
  add constraint transactions_replacement_owner_fkey
    foreign key (user_id, replaces_transaction_id)
    references public.transactions (user_id, id)
    on delete cascade;

create unique index transactions_replacement_once_idx
  on public.transactions (replaces_transaction_id)
  where replaces_transaction_id is not null;

alter table public.goal_contributions rename to goal_contributions_legacy;
comment on table public.goal_contributions_legacy is
  'Preserved pre-ledger contribution rows. New contribution history is derived from public.transactions; this table is read-only for authenticated users.';

create view public.goal_contributions
with (security_invoker = true)
as
select
  t.id,
  t.user_id,
  t.goal_id,
  t.id as transaction_id,
  t.amount,
  t.created_at,
  t.voided_at
from public.transactions t
where t.type = 'savings';

comment on view public.goal_contributions is
  'Read-only contribution history derived from canonical savings transactions, including reversed rows.';

create or replace function public.guard_transaction_history()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.voided_at is not null then
      raise exception 'New transactions cannot be inserted as reversed';
    end if;

    if new.replaces_transaction_id is not null
      and not exists (
        select 1
        from public.transactions previous
        where previous.id = new.replaces_transaction_id
          and previous.user_id = new.user_id
          and previous.voided_at is not null
      ) then
      raise exception 'Replacement must reference a reversed transaction owned by the same user';
    end if;

    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.voided_at is not null then
      raise exception 'Reversed transactions are immutable';
    end if;

    if new.voided_at is null then
      raise exception 'Transactions are immutable; use replace_transaction';
    end if;

    if (pg_catalog.to_jsonb(new) - 'voided_at' - 'updated_at')
      is distinct from
      (pg_catalog.to_jsonb(old) - 'voided_at' - 'updated_at') then
      raise exception 'Reversal cannot change transaction history';
    end if;

    return new;
  end if;

  return old;
end;
$$;

create trigger transactions_history_guard
before insert or update on public.transactions
for each row execute function public.guard_transaction_history();

create or replace function public.sync_savings_goal_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.is_completed := new.balance >= new.target_amount;
  return new;
end;
$$;

create trigger savings_goal_completion_sync
before insert or update of balance, target_amount on public.savings_goals
for each row execute function public.sync_savings_goal_completion();

create or replace function public.apply_transaction_balance_delete(old public.transactions)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.type = 'income' then
    update public.accounts
    set balance = balance - old.amount, updated_at = pg_catalog.now()
    where id = old.account_id and user_id = old.user_id;
  elsif old.type = 'expense' then
    update public.accounts
    set balance = balance + old.amount, updated_at = pg_catalog.now()
    where id = old.account_id and user_id = old.user_id;
  elsif old.type = 'transfer' then
    update public.accounts
    set balance = balance + old.amount, updated_at = pg_catalog.now()
    where id = old.from_account_id and user_id = old.user_id;

    update public.accounts
    set balance = balance - old.amount, updated_at = pg_catalog.now()
    where id = old.to_account_id and user_id = old.user_id;
  elsif old.type = 'savings' then
    update public.accounts
    set balance = balance + old.amount, updated_at = pg_catalog.now()
    where id = old.account_id and user_id = old.user_id;

    update public.savings_goals
    set balance = balance - old.amount,
        is_completed = (balance - old.amount >= target_amount),
        updated_at = pg_catalog.now()
    where id = old.goal_id
      and user_id = old.user_id
      and balance >= old.amount;

    if not found then
      raise exception 'Cannot reverse savings contribution: resulting goal balance would be negative';
    end if;
  elsif old.type = 'savings_withdrawal' then
    update public.accounts
    set balance = balance - old.amount, updated_at = pg_catalog.now()
    where id = old.account_id and user_id = old.user_id;

    update public.savings_goals
    set balance = balance + old.amount,
        is_completed = (balance + old.amount >= target_amount),
        updated_at = pg_catalog.now()
    where id = old.goal_id and user_id = old.user_id;
  end if;
end;
$$;

create or replace function public.apply_transaction_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.voided_at is null then
      perform public.apply_transaction_balance_delete(old);
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.voided_at is null then
    perform public.apply_transaction_balance_delete(old);
  end if;

  if new.voided_at is not null then
    return new;
  end if;

  if new.category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = new.category_id and c.user_id = new.user_id
  ) then
    raise exception 'Category does not belong to transaction user';
  end if;

  if new.account_id is not null and not exists (
    select 1 from public.accounts a
    where a.id = new.account_id and a.user_id = new.user_id
  ) then
    raise exception 'Account does not belong to transaction user';
  end if;

  if new.from_account_id is not null and not exists (
    select 1 from public.accounts a
    where a.id = new.from_account_id and a.user_id = new.user_id
  ) then
    raise exception 'Source account does not belong to transaction user';
  end if;

  if new.to_account_id is not null and not exists (
    select 1 from public.accounts a
    where a.id = new.to_account_id and a.user_id = new.user_id
  ) then
    raise exception 'Destination account does not belong to transaction user';
  end if;

  if new.goal_id is not null and not exists (
    select 1 from public.savings_goals g
    where g.id = new.goal_id and g.user_id = new.user_id
  ) then
    raise exception 'Savings goal does not belong to transaction user';
  end if;

  if new.type = 'income' then
    update public.accounts
    set balance = balance + new.amount, updated_at = pg_catalog.now()
    where id = new.account_id and user_id = new.user_id;
  elsif new.type = 'expense' then
    update public.accounts
    set balance = balance - new.amount, updated_at = pg_catalog.now()
    where id = new.account_id and user_id = new.user_id;
  elsif new.type = 'transfer' then
    update public.accounts
    set balance = balance - new.amount, updated_at = pg_catalog.now()
    where id = new.from_account_id and user_id = new.user_id;

    update public.accounts
    set balance = balance + new.amount, updated_at = pg_catalog.now()
    where id = new.to_account_id and user_id = new.user_id;
  elsif new.type = 'savings' then
    update public.accounts
    set balance = balance - new.amount, updated_at = pg_catalog.now()
    where id = new.account_id and user_id = new.user_id;

    update public.savings_goals
    set balance = balance + new.amount,
        is_completed = (balance + new.amount >= target_amount),
        updated_at = pg_catalog.now()
    where id = new.goal_id and user_id = new.user_id;
  elsif new.type = 'savings_withdrawal' then
    update public.accounts
    set balance = balance + new.amount, updated_at = pg_catalog.now()
    where id = new.account_id and user_id = new.user_id;

    update public.savings_goals
    set balance = balance - new.amount,
        is_completed = (balance - new.amount >= target_amount),
        updated_at = pg_catalog.now()
    where id = new.goal_id
      and user_id = new.user_id
      and balance >= new.amount;

    if not found then
      raise exception 'Savings withdrawal exceeds goal balance';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.void_transaction(p_transaction_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transaction public.transactions%rowtype;
begin
  select * into v_transaction
  from public.transactions
  where id = p_transaction_id and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Transaction not found';
  end if;

  if v_transaction.voided_at is not null then
    return;
  end if;

  update public.transactions
  set voided_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where id = v_transaction.id and user_id = v_transaction.user_id;
end;
$$;

create or replace function public.replace_transaction(
  p_transaction_id uuid,
  p_type text,
  p_amount bigint,
  p_description text,
  p_transaction_date date,
  p_account_id uuid default null,
  p_from_account_id uuid default null,
  p_to_account_id uuid default null,
  p_category_id uuid default null,
  p_goal_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.transactions%rowtype;
  v_replacement public.transactions%rowtype;
  v_replacement_id uuid;
begin
  select * into v_old
  from public.transactions
  where id = p_transaction_id and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Transaction not found';
  end if;

  if v_old.voided_at is not null then
    select * into v_replacement
    from public.transactions
    where replaces_transaction_id = v_old.id
      and user_id = v_old.user_id;

    if found
      and v_replacement.voided_at is null
      and v_replacement.type is not distinct from p_type
      and v_replacement.amount is not distinct from p_amount
      and v_replacement.description is not distinct from p_description
      and v_replacement.transaction_date is not distinct from p_transaction_date
      and v_replacement.account_id is not distinct from p_account_id
      and v_replacement.from_account_id is not distinct from p_from_account_id
      and v_replacement.to_account_id is not distinct from p_to_account_id
      and v_replacement.category_id is not distinct from p_category_id
      and v_replacement.goal_id is not distinct from p_goal_id
      and v_replacement.notes is not distinct from v_old.notes then
      return v_replacement.id;
    end if;

    raise exception 'Transaction was already reversed; refresh before editing again';
  end if;

  update public.transactions
  set voided_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where id = v_old.id and user_id = v_old.user_id;

  insert into public.transactions (
    user_id,
    account_id,
    from_account_id,
    to_account_id,
    category_id,
    goal_id,
    type,
    amount,
    description,
    transaction_date,
    notes,
    replaces_transaction_id
  )
  values (
    v_old.user_id,
    p_account_id,
    p_from_account_id,
    p_to_account_id,
    p_category_id,
    p_goal_id,
    p_type,
    p_amount,
    p_description,
    p_transaction_date,
    v_old.notes,
    v_old.id
  )
  returning id into v_replacement_id;

  return v_replacement_id;
end;
$$;

update public.savings_goals
set is_completed = (balance >= target_amount)
where is_completed is distinct from (balance >= target_amount);

revoke update, delete on table public.transactions from public, anon, authenticated;
revoke insert, update on table public.accounts from public, anon, authenticated;
revoke insert, update on table public.savings_goals from public, anon, authenticated;
revoke insert (balance) on table public.accounts from authenticated;
revoke update (balance, opening_balance) on table public.accounts from authenticated;
revoke insert (balance, is_completed) on table public.savings_goals from authenticated;
revoke update (balance, is_completed) on table public.savings_goals from authenticated;
revoke all on table public.goal_contributions from public, anon, authenticated;
revoke all on table public.goal_contributions_legacy from public, anon, authenticated;

grant insert (user_id, name, type, institution, currency, opening_balance)
  on table public.accounts to authenticated;
grant update (name, type, institution, is_archived)
  on table public.accounts to authenticated;
grant insert (user_id, name, target_amount, target_date, account_id)
  on table public.savings_goals to authenticated;
grant update (name, target_amount, target_date, account_id)
  on table public.savings_goals to authenticated;
grant select on table public.goal_contributions to authenticated;
grant select on table public.goal_contributions_legacy to authenticated;

revoke all on function public.guard_transaction_history() from public, anon, authenticated;
revoke all on function public.sync_savings_goal_completion() from public, anon, authenticated;
revoke all on function public.apply_transaction_balance() from public, anon, authenticated;
revoke all on function public.apply_transaction_balance_delete(public.transactions) from public, anon, authenticated;
revoke all on function public.void_transaction(uuid) from public, anon;
revoke all on function public.replace_transaction(uuid, text, bigint, text, date, uuid, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.void_transaction(uuid) to authenticated;
grant execute on function public.replace_transaction(uuid, text, bigint, text, date, uuid, uuid, uuid, uuid, uuid) to authenticated;
