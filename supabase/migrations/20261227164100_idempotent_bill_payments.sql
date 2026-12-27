do $$
declare
  v_owner_key_definition text;
begin
  if to_regclass('public.bills') is null then
    raise exception 'FINTRACK bill payment migration requires public.bills';
  end if;

  if not (
    select relrowsecurity
    from pg_catalog.pg_class
    where oid = 'public.bills'::regclass
  ) then
    raise exception 'Row-level security must be enabled on bills';
  end if;

  if to_regprocedure('public.mark_bill_paid(uuid)') is null then
    raise exception 'Expected legacy mark_bill_paid(uuid) function is missing; inspect the applied schema';
  end if;

  if to_regclass('public.bill_payments') is not null then
    raise exception 'public.bill_payments already exists; inspect the schema before retrying';
  end if;

  select pg_catalog.pg_get_constraintdef(oid)
  into v_owner_key_definition
  from pg_catalog.pg_constraint
  where conrelid = 'public.bills'::regclass
    and conname = 'bills_user_id_id_owner_key';

  if v_owner_key_definition is not null
    and v_owner_key_definition not ilike 'UNIQUE (user_id, id)' then
    raise exception 'bills_user_id_id_owner_key exists with an unexpected definition';
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.bills'::regclass
      and conname = 'bills_user_id_id_owner_key'
  ) then
    execute 'alter table public.bills add constraint bills_user_id_id_owner_key unique (user_id, id)';
  end if;
end;
$$;

create table public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  bill_id uuid not null,
  billing_cycle_due_date date not null,
  amount_paid bigint not null check (amount_paid >= 0),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint bill_payments_bill_owner_fkey
    foreign key (user_id, bill_id)
    references public.bills (user_id, id)
    on delete restrict,
  constraint bill_payments_cycle_key
    unique (bill_id, billing_cycle_due_date)
);

comment on table public.bill_payments is
  'One immutable payment record per bill due-date cycle. Marking a bill paid does not debit an account.';

alter table public.bill_payments enable row level security;

create policy "own_bill_payments_read"
  on public.bill_payments
  for select
  using (user_id = auth.uid());

create or replace function public.mark_bill_paid(
  p_bill_id uuid,
  p_expected_due_date date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bill public.bills%rowtype;
  v_payment_id uuid;
  v_next_date date;
begin
  select * into v_bill
  from public.bills
  where id = p_bill_id and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Bill not found';
  end if;

  select id into v_payment_id
  from public.bill_payments
  where bill_id = v_bill.id
    and billing_cycle_due_date = p_expected_due_date;

  if found then
    return v_payment_id;
  end if;

  if not v_bill.is_active then
    raise exception 'Bill is inactive';
  end if;

  if v_bill.next_due_date is distinct from p_expected_due_date then
    raise exception 'Bill due date changed; refresh and retry';
  end if;

  if v_bill.frequency = 'weekly' then
    v_next_date := v_bill.next_due_date + 7;
  else
    v_next_date := (v_bill.next_due_date + interval '1 month')::date;
  end if;

  insert into public.bill_payments (
    user_id,
    bill_id,
    billing_cycle_due_date,
    amount_paid
  )
  values (
    v_bill.user_id,
    v_bill.id,
    p_expected_due_date,
    v_bill.amount
  )
  on conflict (bill_id, billing_cycle_due_date) do nothing
  returning id into v_payment_id;

  if v_payment_id is null then
    select id into v_payment_id
    from public.bill_payments
    where bill_id = v_bill.id
      and billing_cycle_due_date = p_expected_due_date;

    if v_payment_id is null then
      raise exception 'Bill payment could not be recorded';
    end if;

    return v_payment_id;
  end if;

  update public.bills
  set status = 'unpaid',
      paid_at = pg_catalog.now(),
      last_paid_at = pg_catalog.now(),
      next_due_date = v_next_date
  where id = v_bill.id and user_id = v_bill.user_id;

  if not found then
    raise exception 'Bill changed while recording payment';
  end if;

  return v_payment_id;
end;
$$;

drop function public.mark_bill_paid(uuid);

revoke all on table public.bill_payments from public, anon, authenticated;
grant select on table public.bill_payments to authenticated;
revoke delete on table public.bills from public, anon, authenticated;

revoke all on function public.mark_bill_paid(uuid, date) from public, anon;
grant execute on function public.mark_bill_paid(uuid, date) to authenticated;
