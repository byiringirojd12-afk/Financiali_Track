begin;

select no_plan();

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated',
   'fintrack-phase3-user1@tests.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated',
   'fintrack-phase3-user2@tests.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

insert into public.accounts (id, user_id, name, type, currency, opening_balance)
values
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Test cash', 'cash', 'RWF', 1000),
  ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Other cash', 'cash', 'RWF', 500);

insert into public.savings_goals (id, user_id, name, target_amount)
values ('33333333-3333-4333-8333-333333333333',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Test goal', 100);

insert into public.bills (
  id, user_id, name, amount, due_day, frequency, next_due_date
)
values
  ('44444444-4444-4444-8444-444444444444',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Weekly bill', 25000, 27, 'weekly', '2026-12-27'),
  ('55555555-5555-4555-8555-555555555555',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Month-end bill', 12000, 31, 'monthly', '2026-01-31');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

select is(
  (select balance from public.accounts where id = '11111111-1111-4111-8111-111111111111'),
  1000::bigint,
  'account balance starts at opening balance'
);

insert into public.transactions (
  id, user_id, account_id, goal_id, type, amount, description, transaction_date
)
values (
  '66666666-6666-4666-8666-666666666666',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  'savings', 60, 'First contribution', '2026-12-20'
);

select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  60::bigint,
  'creating a contribution increases the goal balance once'
);
select ok(
  not (select is_completed from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  'goal remains incomplete below target'
);
select throws_ok(
  $$update public.transactions
    set amount = 61
    where id = '66666666-6666-4666-8666-666666666666'$$,
  '42501',
  'authenticated users cannot edit ledger rows in place'
);
select throws_ok(
  $$delete from public.transactions
    where id = '66666666-6666-4666-8666-666666666666'$$,
  '42501',
  'authenticated users cannot hard-delete transaction history'
);

insert into public.transactions (
  id, user_id, account_id, goal_id, type, amount, description, transaction_date
)
values (
  '77777777-7777-4777-8777-777777777777',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  'savings', 50, 'Second contribution', '2026-12-21'
);

select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  110::bigint,
  'second contribution adds only its amount'
);
select ok(
  (select is_completed from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  'goal completes when balance reaches target'
);
select is(
  (select balance from public.accounts where id = '11111111-1111-4111-8111-111111111111'),
  890::bigint,
  'contributions debit the account exactly once'
);

select throws_ok(
  $$select public.replace_transaction(
      '77777777-7777-4777-8777-777777777777',
      'savings', 0, 'Invalid replacement', '2026-12-22',
      '11111111-1111-4111-8111-111111111111',
      null, null, null,
      '33333333-3333-4333-8333-333333333333'
    )$$,
  '23514',
  'invalid replacement amount is rejected'
);
select ok(
  (select voided_at is null from public.transactions where id = '77777777-7777-4777-8777-777777777777'),
  'failed replacement leaves the original transaction active'
);
select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  110::bigint,
  'failed replacement leaves the savings balance unchanged'
);
select is(
  (select balance from public.accounts where id = '11111111-1111-4111-8111-111111111111'),
  890::bigint,
  'failed replacement leaves the account balance unchanged'
);

select set_config(
  'fintrack.test.replacement_id',
  public.replace_transaction(
    '77777777-7777-4777-8777-777777777777',
    'savings', 20, 'Edited contribution', '2026-12-22',
    '11111111-1111-4111-8111-111111111111',
    null, null, null,
    '33333333-3333-4333-8333-333333333333'
  )::text,
  true
);

select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  80::bigint,
  'editing reverses the old contribution and applies the replacement'
);
select ok(
  not (select is_completed from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  'editing below target reopens the goal'
);
select is(
  (select balance from public.accounts where id = '11111111-1111-4111-8111-111111111111'),
  920::bigint,
  'editing contribution updates account balance by the net difference'
);
select ok(
  (select voided_at is not null from public.transactions where id = '77777777-7777-4777-8777-777777777777'),
  'edited transaction remains in history as reversed'
);
select is(
  (select replaces_transaction_id
   from public.transactions
   where id = current_setting('fintrack.test.replacement_id')::uuid),
  '77777777-7777-4777-8777-777777777777'::uuid,
  'replacement links to its prior transaction'
);
select is(
  public.replace_transaction(
    '77777777-7777-4777-8777-777777777777',
    'savings', 20, 'Edited contribution', '2026-12-22',
    '11111111-1111-4111-8111-111111111111',
    null, null, null,
    '33333333-3333-4333-8333-333333333333'
  ),
  current_setting('fintrack.test.replacement_id')::uuid,
  'retrying an identical replacement returns the same transaction'
);
select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  80::bigint,
  'replacement retry does not apply the balance effect twice'
);

update public.savings_goals
set target_amount = 80
where id = '33333333-3333-4333-8333-333333333333';
select ok(
  (select is_completed from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  'lowering the target completes an already-funded goal'
);
update public.savings_goals
set target_amount = 100
where id = '33333333-3333-4333-8333-333333333333';
select ok(
  not (select is_completed from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  'raising the target reopens a goal below its new target'
);

select lives_ok(
  $$select public.void_transaction(current_setting('fintrack.test.replacement_id')::uuid)$$,
  'deleting a contribution reverses it without deleting its history'
);
select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  60::bigint,
  'voiding contribution decreases goal balance once'
);
select is(
  (select balance from public.accounts where id = '11111111-1111-4111-8111-111111111111'),
  940::bigint,
  'voiding contribution restores account balance once'
);
select lives_ok(
  $$select public.void_transaction(current_setting('fintrack.test.replacement_id')::uuid)$$,
  'repeated void is idempotent'
);
select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  60::bigint,
  'repeated void does not reverse the balance twice'
);

insert into public.transactions (
  id, user_id, account_id, goal_id, type, amount, description, transaction_date
)
values (
  '88888888-8888-4888-8888-888888888888',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  'savings', 50, 'Final contribution', '2026-12-23'
);

insert into public.transactions (
  id, user_id, account_id, goal_id, type, amount, description, transaction_date
)
values (
  '99999999-9999-4999-8999-999999999999',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  'savings_withdrawal', 20, 'Goal withdrawal', '2026-12-24'
);
select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  90::bigint,
  'withdrawal decreases goal balance'
);
select ok(
  not (select is_completed from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  'withdrawal below target reopens completed goal'
);

select set_config(
  'fintrack.test.withdrawal_replacement_id',
  public.replace_transaction(
    '99999999-9999-4999-8999-999999999999',
    'savings_withdrawal', 10, 'Edited goal withdrawal', '2026-12-24',
    '11111111-1111-4111-8111-111111111111',
    null, null, null,
    '33333333-3333-4333-8333-333333333333'
  )::text,
  true
);
select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  100::bigint,
  'editing a withdrawal reverses its old effect and applies the new effect'
);
select ok(
  (select is_completed from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  'withdrawal edit recalculates completion'
);

select throws_ok(
  $$insert into public.transactions (
      user_id, account_id, goal_id, type, amount, description, transaction_date
    ) values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
      'savings_withdrawal', 101, 'Overdraw goal', '2026-12-25'
    )$$,
  'P0001',
  'Savings withdrawal exceeds goal balance',
  'withdrawal above goal balance is rejected'
);
select throws_ok(
  $$insert into public.transactions (
      user_id, account_id, goal_id, type, amount, description, transaction_date
    ) values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
      'savings', 0, 'Invalid amount', '2026-12-25'
    )$$,
  '23514',
  'rejecting a zero-value transaction'
);
select is(
  (select balance from public.savings_goals where id = '33333333-3333-4333-8333-333333333333'),
  100::bigint,
  'failed contribution leaves goal balance unchanged'
);
select is(
  (select balance from public.accounts where id = '11111111-1111-4111-8111-111111111111'),
  900::bigint,
  'failed contribution leaves account balance unchanged'
);

select is(
  (select count(*) from public.goal_contributions
   where transaction_id = '66666666-6666-4666-8666-666666666666'),
  1::bigint,
  'canonical contribution history has one row per transaction'
);
select throws_ok(
  $$insert into public.goal_contributions (
      id, user_id, goal_id, transaction_id, amount, created_at, voided_at
    ) values (
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '33333333-3333-4333-8333-333333333333',
      '66666666-6666-4666-8666-666666666666',
      60, now(), null
    )$$,
  '42501',
  'duplicate contribution links cannot be inserted into the read-only history view'
);
select ok(
  to_regclass('public.goal_contributions_legacy') is not null,
  'legacy contribution rows remain preserved under the legacy relation'
);

select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select is(
  (select count(*) from public.transactions where id = '66666666-6666-4666-8666-666666666666'),
  0::bigint,
  'second user cannot read first user transaction'
);
select is(
  (select count(*) from public.goal_contributions
   where transaction_id = '66666666-6666-4666-8666-666666666666'),
  0::bigint,
  'second user cannot read first user contribution history'
);
select throws_ok(
  $$select public.void_transaction('66666666-6666-4666-8666-666666666666')$$,
  'P0001',
  'Transaction not found',
  'second user cannot reverse first user transaction'
);
select throws_ok(
  $$select public.replace_transaction(
      '66666666-6666-4666-8666-666666666666',
      'savings', 20, 'Unauthorized replacement', '2026-12-22',
      '11111111-1111-4111-8111-111111111111',
      null, null, null,
      '33333333-3333-4333-8333-333333333333'
    )$$,
  'P0001',
  'Transaction not found',
  'second user cannot replace first user transaction'
);
select throws_ok(
  $$insert into public.transactions (
      user_id, account_id, goal_id, type, amount, description, transaction_date
    ) values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
      'savings', 10, 'Cross-user goal', '2026-12-25'
    )$$,
  'P0001',
  'Savings goal does not belong to transaction user',
  'cross-user savings goal linkage is rejected'
);
select throws_ok(
  $$select public.mark_bill_paid(
      '44444444-4444-4444-8444-444444444444',
      '2026-12-27'
    )$$,
  'P0001',
  'Bill not found',
  'second user cannot record payment for first user bill'
);

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
select ok(
  (select voided_at is null from public.transactions where id = '66666666-6666-4666-8666-666666666666'),
  'rejected cross-user replacement leaves the owner's transaction active'
);
select is(
  (select next_due_date from public.bills where id = '44444444-4444-4444-8444-444444444444'),
  '2026-12-27'::date,
  'rejected cross-user payment does not advance the bill'
);
select is(
  (select count(*) from public.bill_payments
   where bill_id = '44444444-4444-4444-8444-444444444444'),
  0::bigint,
  'rejected cross-user payment creates no payment record'
);
select set_config(
  'fintrack.test.first_payment_id',
  public.mark_bill_paid('44444444-4444-4444-8444-444444444444', '2026-12-27')::text,
  true
);
select is(
  (select next_due_date from public.bills where id = '44444444-4444-4444-8444-444444444444'),
  '2027-01-03'::date,
  'first weekly payment advances due date by seven days'
);
select is(
  public.mark_bill_paid('44444444-4444-4444-8444-444444444444', '2026-12-27'),
  current_setting('fintrack.test.first_payment_id')::uuid,
  'repeated weekly payment returns the original payment identity'
);
select is(
  (select count(*) from public.bill_payments
   where bill_id = '44444444-4444-4444-8444-444444444444'
     and billing_cycle_due_date = '2026-12-27'),
  1::bigint,
  'repeated payment records one row for the cycle'
);
select throws_ok(
  $$select public.mark_bill_paid(
      '44444444-4444-4444-8444-444444444444',
      '2026-12-28'
    )$$,
  'P0001',
  'Bill due date changed; refresh and retry',
  'stale cycle key cannot advance the bill'
);
select set_config(
  'fintrack.test.monthly_payment_id',
  public.mark_bill_paid('55555555-5555-4555-8555-555555555555', '2026-01-31')::text,
  true
);
select is(
  (select next_due_date from public.bills where id = '55555555-5555-4555-8555-555555555555'),
  '2026-02-28'::date,
  'monthly payment applies PostgreSQL month-end date calculation'
);
select lives_ok(
  $$select public.mark_bill_paid('44444444-4444-4444-8444-444444444444', '2027-01-03')$$,
  'next cycle can be paid independently'
);
select is(
  (select count(*) from public.bill_payments
   where bill_id = '44444444-4444-4444-8444-444444444444'),
  2::bigint,
  'payment history preserves separate completed cycles'
);
select is(
  (select amount_paid from public.bill_payments
   where bill_id = '44444444-4444-4444-8444-444444444444'
     and billing_cycle_due_date = '2026-12-27'),
  25000::bigint,
  'payment history stores the bill amount at payment time'
);
update public.bills
set is_active = false
where id = '44444444-4444-4444-8444-444444444444';
select is(
  (select count(*) from public.bill_payments
   where bill_id = '44444444-4444-4444-8444-444444444444'),
  2::bigint,
  'archiving a bill preserves its payment history'
);
select is(
  (select balance from public.accounts where id = '11111111-1111-4111-8111-111111111111'),
  900::bigint,
  'bill payment does not debit an account'
);

reset role;
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.bill_payments'::regclass
      and conname = 'bill_payments_cycle_key'
      and contype = 'u'
  ),
  'bill payment cycle has a database uniqueness constraint'
);
select ok(
  pg_catalog.upper(pg_catalog.pg_get_functiondef('public.mark_bill_paid(uuid,date)'::regprocedure))
    like '%FOR UPDATE%',
  'bill payment function locks the bill row before checking the cycle'
);
select * from finish();
rollback;
