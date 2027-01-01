-- A payment belongs to the month cash was paid. Its salary link settles
-- overtime in the month worked without rewriting that month's expenses.
ALTER TABLE public.monthly_expenses
  DROP CONSTRAINT monthly_expenses_type_check,
  ADD CONSTRAINT monthly_expenses_type_check
    CHECK (type IN ('recurring', 'salary', 'one_off', 'write_off', 'overtime')),
  ADD COLUMN salary_expense_id uuid REFERENCES public.monthly_expenses(id) ON DELETE RESTRICT,
  ADD COLUMN earned_month date,
  ADD COLUMN paid_on date,
  ADD COLUMN overtime_due_before numeric(10,2),
  ADD CONSTRAINT overtime_payment_fields CHECK (
    CASE WHEN type = 'overtime' THEN
      salary_expense_id IS NOT NULL AND earned_month IS NOT NULL AND paid_on IS NOT NULL
      AND overtime_due_before IS NOT NULL AND amount > 0 AND amount <= overtime_due_before
      AND profile_id IS NULL AND template_id IS NULL
    ELSE
      salary_expense_id IS NULL AND earned_month IS NULL AND paid_on IS NULL
      AND overtime_due_before IS NULL
    END
  );

CREATE INDEX overtime_salary_idx ON public.monthly_expenses (salary_expense_id)
  WHERE salary_expense_id IS NOT NULL;
CREATE INDEX overtime_earned_idx ON public.monthly_expenses (earned_month)
  WHERE type = 'overtime';

-- Runs with the caller's existing admin RLS permissions. Lock the salary
-- before reading past payments so concurrent partial payments cannot both
-- spend the same balance. The salary itself can belong to a closed month.
CREATE FUNCTION public.apply_overtime_payment() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  salary_row public.monthly_expenses%ROWTYPE;
  employee_name text;
  base numeric;
  rate numeric;
  earned numeric;
  paid numeric;
  balance numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.type = 'overtime' AND EXISTS (
      SELECT 1 FROM public.monthly_close WHERE month = OLD.month AND is_closed
    ) THEN
      RAISE EXCEPTION 'The payment month is closed.';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.type = 'overtime' OR NEW.type = 'overtime' THEN
      RAISE EXCEPTION 'Remove the incorrect overtime payment and record it again.';
    END IF;
    IF OLD.type <> 'salary' OR NOT EXISTS (
      SELECT 1 FROM public.monthly_expenses WHERE salary_expense_id = OLD.id
    ) THEN
      RETURN NEW;
    END IF;
    IF (NEW.type, NEW.month, NEW.profile_id) IS DISTINCT FROM (OLD.type, OLD.month, OLD.profile_id) THEN
      RAISE EXCEPTION 'Cannot move a salary with recorded overtime payments.';
    END IF;
    IF NEW.amount <= OLD.amount THEN RETURN NEW; END IF;
    salary_row := NEW;
  ELSIF NEW.type = 'overtime' THEN
    SELECT * INTO salary_row FROM public.monthly_expenses
      WHERE id = NEW.salary_expense_id AND type = 'salary' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'The original salary could not be found.'; END IF;
    IF NEW.paid_on IS NULL OR NEW.paid_on < salary_row.month OR NEW.paid_on > public.eat_today() THEN
      RAISE EXCEPTION 'Choose a payment date from the month worked through today.';
    END IF;
    NEW.month := date_trunc('month', NEW.paid_on)::date;
    NEW.earned_month := salary_row.month;
    IF EXISTS (SELECT 1 FROM public.monthly_close WHERE month = NEW.month AND is_closed) THEN
      RAISE EXCEPTION 'The payment month (%) is closed. Reopen it to record this payment.', to_char(NEW.month, 'FMMonth YYYY');
    END IF;
  ELSE
    RETURN NEW;
  END IF;

  SELECT full_name, salary INTO employee_name, base FROM public.profiles
    WHERE id = salary_row.profile_id;
  IF base IS NULL THEN RAISE EXCEPTION 'Employee salary is unavailable.'; END IF;

  SELECT nullif(nullif(value->>'hourly_rate', '')::numeric, 0) INTO rate
    FROM public.settings WHERE key = 'working_hours';
  SELECT round(coalesce(sum(overtime_hours), 0) * coalesce(rate, 400)) INTO earned
    FROM public.attendance WHERE employee_id = salary_row.profile_id
      AND date >= salary_row.month AND date < salary_row.month + interval '1 month'
      AND clock_out IS NOT NULL;
  SELECT coalesce(sum(amount), 0) INTO paid FROM public.monthly_expenses
    WHERE salary_expense_id = salary_row.id;
  balance := earned - greatest(0, salary_row.amount - base) - paid;

  IF TG_OP = 'UPDATE' THEN
    IF balance < 0 AND NEW.amount > base THEN
      RAISE EXCEPTION 'Exclude separately recorded overtime from this salary amount.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.overtime_due_before IS DISTINCT FROM greatest(0, balance) THEN
    RAISE EXCEPTION 'Overtime due has changed. Refresh the month and check the payment history.';
  END IF;
  IF NEW.amount IS NULL OR NEW.amount <= 0 OR NEW.amount > balance THEN
    RAISE EXCEPTION 'Payment must be positive and cannot exceed overtime due.';
  END IF;
  NEW.description := employee_name || ' - Overtime for ' || to_char(NEW.earned_month, 'FMMonth YYYY');
  RETURN NEW;
END;
$$;

-- Alphabetically before check_expenses_month_closed so it checks the paid month.
CREATE TRIGGER apply_overtime_payment
  BEFORE INSERT OR UPDATE OR DELETE ON public.monthly_expenses
  FOR EACH ROW EXECUTE FUNCTION public.apply_overtime_payment();
