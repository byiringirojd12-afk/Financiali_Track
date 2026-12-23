do $$
begin
  if exists (
    select 1
    from public.transactions t
    left join public.accounts a on a.id = t.account_id
    where t.account_id is not null and a.user_id is distinct from t.user_id
    union all
    select 1
    from public.transactions t
    left join public.accounts a on a.id = t.from_account_id
    where t.from_account_id is not null and a.user_id is distinct from t.user_id
    union all
    select 1
    from public.transactions t
    left join public.accounts a on a.id = t.to_account_id
    where t.to_account_id is not null and a.user_id is distinct from t.user_id
    union all
    select 1
    from public.transactions t
    left join public.categories c on c.id = t.category_id
    where t.category_id is not null and c.user_id is distinct from t.user_id
    union all
    select 1
    from public.transactions t
    left join public.savings_goals g on g.id = t.goal_id
    where t.goal_id is not null and g.user_id is distinct from t.user_id
    union all
    select 1
    from public.bills b
    left join public.accounts a on a.id = b.account_id
    where b.account_id is not null and a.user_id is distinct from b.user_id
    union all
    select 1
    from public.bills b
    left join public.categories c on c.id = b.category_id
    where b.category_id is not null and c.user_id is distinct from b.user_id
    union all
    select 1
    from public.budgets b
    left join public.categories c on c.id = b.category_id
    where c.user_id is distinct from b.user_id
    union all
    select 1
    from public.savings_goals g
    left join public.accounts a on a.id = g.account_id
    where g.account_id is not null and a.user_id is distinct from g.user_id
    union all
    select 1
    from public.goal_contributions gc
    left join public.savings_goals g on g.id = gc.goal_id
    where g.user_id is distinct from gc.user_id
    union all
    select 1
    from public.goal_contributions gc
    left join public.transactions t on t.id = gc.transaction_id
    where t.user_id is distinct from gc.user_id
  ) then
    raise exception 'Owner-scoped foreign keys cannot be installed: existing financial records reference another user or a missing row';
  end if;
end;
$$;

alter table public.accounts
  add constraint accounts_user_id_id_owner_key unique (user_id, id);
alter table public.categories
  add constraint categories_user_id_id_owner_key unique (user_id, id);
alter table public.savings_goals
  add constraint savings_goals_user_id_id_owner_key unique (user_id, id);
alter table public.transactions
  add constraint transactions_user_id_id_owner_key unique (user_id, id);

alter table public.transactions
  drop constraint if exists transactions_account_id_fkey,
  drop constraint if exists transactions_from_account_id_fkey,
  drop constraint if exists transactions_to_account_id_fkey,
  drop constraint if exists transactions_category_id_fkey,
  drop constraint if exists transactions_goal_fk;

alter table public.transactions
  add constraint transactions_account_id_fkey
    foreign key (user_id, account_id) references public.accounts (user_id, id),
  add constraint transactions_from_account_id_fkey
    foreign key (user_id, from_account_id) references public.accounts (user_id, id),
  add constraint transactions_to_account_id_fkey
    foreign key (user_id, to_account_id) references public.accounts (user_id, id),
  add constraint transactions_category_id_fkey
    foreign key (user_id, category_id) references public.categories (user_id, id),
  add constraint transactions_goal_fk
    foreign key (user_id, goal_id) references public.savings_goals (user_id, id)
    on delete restrict;

alter table public.budgets
  drop constraint if exists budgets_category_id_fkey;
alter table public.budgets
  add constraint budgets_category_id_fkey
    foreign key (user_id, category_id) references public.categories (user_id, id)
    on delete cascade;

alter table public.bills
  drop constraint if exists bills_account_id_fkey,
  drop constraint if exists bills_category_id_fkey;
alter table public.bills
  add constraint bills_account_id_fkey
    foreign key (user_id, account_id) references public.accounts (user_id, id),
  add constraint bills_category_id_fkey
    foreign key (user_id, category_id) references public.categories (user_id, id);

alter table public.savings_goals
  drop constraint if exists savings_goals_account_id_fkey;
alter table public.savings_goals
  add constraint savings_goals_account_id_fkey
    foreign key (user_id, account_id) references public.accounts (user_id, id);

alter table public.goal_contributions
  drop constraint if exists goal_contributions_goal_id_fkey,
  drop constraint if exists goal_contributions_transaction_id_fkey;
alter table public.goal_contributions
  add constraint goal_contributions_goal_id_fkey
    foreign key (user_id, goal_id) references public.savings_goals (user_id, id)
    on delete restrict,
  add constraint goal_contributions_transaction_id_fkey
    foreign key (user_id, transaction_id) references public.transactions (user_id, id)
    on delete restrict;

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
        is_completed = (balance + old.amount >= target_amount),
        updated_at = now()
    where id = old.goal_id;
  end if;
end;
$$;
