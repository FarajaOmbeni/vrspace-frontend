-- psql -X -v ON_ERROR_STOP=1 -f supabase/tests/overtime_payments.sql
-- Empty, disposable PostgreSQL database only.
BEGIN;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, salary numeric, role text);
CREATE TABLE public.attendance (employee_id uuid, date date, clock_out timestamptz, overtime_hours numeric);
CREATE TABLE public.settings (key text PRIMARY KEY, value jsonb);
CREATE FUNCTION public.eat_today() RETURNS date LANGUAGE sql AS $$ SELECT date '2027-01-15' $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT null::uuid $$;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean);
CREATE TABLE storage.objects (bucket_id text);
\ir ../migrations/006_finance.sql
\ir ../migrations/010_write_off_expense_type.sql
\ir ../migrations/020_overtime_payments.sql

CREATE FUNCTION pg_temp.pay(salary_id uuid, paid date, amount numeric, due numeric)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO monthly_expenses (type, salary_expense_id, paid_on, amount, overtime_due_before)
  VALUES ('overtime', $1, $2, $3, $4)
$$;

DO $$
DECLARE
  employee uuid := gen_random_uuid();
  salary_id uuid := gen_random_uuid();
  worked date := '2026-10-01';
  paid date := '2027-01-10';
  attempt record;
BEGIN
  INSERT INTO profiles VALUES (employee, 'Test Employee', 20000, 'employee');
  INSERT INTO settings VALUES ('working_hours', '{"hourly_rate":500}');
  INSERT INTO attendance VALUES
    (employee, worked, now(), 4.0000), (employee, worked+1, now(), 1.0000),
    (employee, worked+2, null, 10), (employee, '2026-11-01', now(), 10);
  INSERT INTO monthly_expenses (id, type, month, profile_id, amount, description)
    VALUES (salary_id, 'salary', worked, employee, 20500, 'Salary');
  INSERT INTO monthly_close (month, is_closed, total_expenses) VALUES (worked, true, 20500);

  PERFORM pg_temp.pay(salary_id, paid, 500.25, 2000);
  ASSERT (SELECT amount = 20500 AND description = 'Salary' FROM monthly_expenses WHERE id = salary_id);
  ASSERT (SELECT is_closed AND total_expenses = 20500 FROM monthly_close WHERE month = worked);
  ASSERT (SELECT month = '2027-01-01' AND earned_month = worked AND paid_on = paid
    AND amount = 500.25 AND description = 'Test Employee - Overtime for October 2026'
    FROM monthly_expenses WHERE salary_expense_id = salary_id);

  FOR attempt IN SELECT * FROM (VALUES
    (worked, 100, 1499.75, 'The payment month%'),
    (worked-1, 100, 1499.75, 'Choose a payment date%'),
    (paid+6, 100, 1499.75, 'Choose a payment date%'),
    (paid, 500.25, 2000, 'Overtime due has changed%'),
    (paid, 1500, 1499.75, 'Payment must be positive%'),
    (paid, 0, 1499.75, 'Payment must be positive%')
  ) AS cases(d, amount, due, msg) LOOP
    BEGIN
      PERFORM pg_temp.pay(salary_id, attempt.d, attempt.amount, attempt.due);
      RAISE EXCEPTION 'Unexpectedly accepted %', attempt;
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM NOT LIKE attempt.msg THEN RAISE; END IF;
    END;
  END LOOP;

  PERFORM pg_temp.pay(salary_id, paid+1, 1499.75, 1499.75);
  ASSERT (SELECT sum(amount) = 2000 FROM monthly_expenses WHERE month = '2027-01-01');
  INSERT INTO monthly_close (month, is_closed) VALUES ('2027-01-01', true);
  BEGIN
    DELETE FROM monthly_expenses WHERE salary_expense_id = salary_id;
    RAISE EXCEPTION 'Removed closed payment';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'The payment month%' THEN RAISE; END IF;
  END;
  UPDATE monthly_close SET is_closed = false;
  BEGIN
    UPDATE monthly_expenses SET amount = 22500 WHERE id = salary_id;
    RAISE EXCEPTION 'Counted overtime twice';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Exclude separately%' THEN RAISE; END IF;
  END;
  DELETE FROM monthly_expenses WHERE paid_on = paid;
  PERFORM pg_temp.pay(salary_id, worked+15, 500.25, 500.25);
  ASSERT (SELECT sum(amount) = 21000.25 FROM monthly_expenses WHERE month = worked);
END $$;
ROLLBACK;
