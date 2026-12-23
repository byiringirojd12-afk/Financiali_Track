alter table public.bills
  add column if not exists status text not null default 'unpaid'
  check (status in ('paid','unpaid','overdue')),
  add column if not exists paid_at timestamptz;

alter table public.transactions drop constraint if exists transactions_type_check;
alter table public.transactions
  add constraint transactions_type_check
  check (type in ('income','expense','transfer','savings','savings_withdrawal'));

alter table public.transactions drop constraint if exists transactions_check;
alter table public.transactions
  add constraint transactions_check check (
    (type = 'income' and account_id is not null and from_account_id is null and to_account_id is null and goal_id is null)
    or (type = 'expense' and account_id is not null and from_account_id is null and to_account_id is null and goal_id is null)
    or (type = 'transfer' and account_id is null and from_account_id is not null and to_account_id is not null and from_account_id <> to_account_id and goal_id is null)
    or (type = 'savings' and account_id is not null and goal_id is not null and from_account_id is null and to_account_id is null)
    or (type = 'savings_withdrawal' and account_id is not null and goal_id is not null and from_account_id is null and to_account_id is null)
  );

create or replace function public.apply_transaction_balance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.type = 'income' then
      update public.accounts set balance = balance - old.amount, updated_at = now() where id = old.account_id;
    elsif old.type = 'expense' then
      update public.accounts set balance = balance + old.amount, updated_at = now() where id = old.account_id;
    elsif old.type = 'transfer' then
      update public.accounts set balance = balance + old.amount, updated_at = now() where id = old.from_account_id;
      update public.accounts set balance = balance - old.amount, updated_at = now() where id = old.to_account_id;
    elsif old.type = 'savings' then
      update public.accounts set balance = balance + old.amount, updated_at = now() where id = old.account_id;
      update public.savings_goals set balance = greatest(balance - old.amount, 0), is_completed = false, updated_at = now() where id = old.goal_id;
    elsif old.type = 'savings_withdrawal' then
      update public.accounts set balance = balance - old.amount, updated_at = now() where id = old.account_id;
      update public.savings_goals set balance = balance + old.amount,
        is_completed = (balance + old.amount >= target_amount), updated_at = now() where id = old.goal_id;
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    perform public.apply_transaction_balance_delete(old);
  end if;

  if new.category_id is not null and not exists (
    select 1 from public.categories c where c.id = new.category_id and c.user_id = new.user_id
  ) then raise exception 'Category does not belong to transaction user'; end if;
  if new.account_id is not null and not exists (
    select 1 from public.accounts a where a.id = new.account_id and a.user_id = new.user_id
  ) then raise exception 'Account does not belong to transaction user'; end if;
  if new.from_account_id is not null and not exists (
    select 1 from public.accounts a where a.id = new.from_account_id and a.user_id = new.user_id
  ) then raise exception 'Source account does not belong to transaction user'; end if;
  if new.to_account_id is not null and not exists (
    select 1 from public.accounts a where a.id = new.to_account_id and a.user_id = new.user_id
  ) then raise exception 'Destination account does not belong to transaction user'; end if;
  if new.goal_id is not null and not exists (
    select 1 from public.savings_goals g where g.id = new.goal_id and g.user_id = new.user_id
  ) then raise exception 'Savings goal does not belong to transaction user'; end if;

  if new.type = 'income' then
    update public.accounts set balance = balance + new.amount, updated_at = now() where id = new.account_id;
  elsif new.type = 'expense' then
    update public.accounts set balance = balance - new.amount, updated_at = now() where id = new.account_id;
  elsif new.type = 'transfer' then
    update public.accounts set balance = balance - new.amount, updated_at = now() where id = new.from_account_id;
    update public.accounts set balance = balance + new.amount, updated_at = now() where id = new.to_account_id;
  elsif new.type = 'savings' then
    update public.accounts set balance = balance - new.amount, updated_at = now() where id = new.account_id;
    update public.savings_goals set balance = balance + new.amount,
      is_completed = (balance + new.amount >= target_amount), updated_at = now() where id = new.goal_id;
  elsif new.type = 'savings_withdrawal' then
    if (select balance from public.savings_goals where id = new.goal_id) < new.amount then
      raise exception 'Savings withdrawal exceeds goal balance';
    end if;
    update public.accounts set balance = balance + new.amount, updated_at = now() where id = new.account_id;
    update public.savings_goals set balance = balance - new.amount,
      is_completed = false, updated_at = now() where id = new.goal_id;
  end if;
  return new;
end;
$$;

create or replace function public.mark_bill_paid(p_bill_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  bill_record public.bills%rowtype;
  next_date date;
begin
  select * into bill_record from public.bills where id = p_bill_id and user_id = auth.uid();
  if not found then raise exception 'Bill not found'; end if;

  if bill_record.frequency = 'weekly' then
    next_date := bill_record.next_due_date + 7;
  else
    next_date := bill_record.next_due_date + interval '1 month';
  end if;

  update public.bills
  set status = 'unpaid', paid_at = now(), next_due_date = next_date, last_paid_at = now()
  where id = p_bill_id;
end;
$$;

revoke all on function public.mark_bill_paid(uuid) from public, anon;
grant execute on function public.mark_bill_paid(uuid) to authenticated;
