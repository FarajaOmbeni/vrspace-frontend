-- Run with psql against an empty test database after loading the trigger function.
-- CREATE TABLE deliberately fails if the database already contains settings.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
CREATE TABLE public.settings (key text PRIMARY KEY, value jsonb NOT NULL);
INSERT INTO public.settings VALUES ('working_hours', '{
  "timezone": "Africa/Nairobi",
  "schedule": {
    "thursday": {"close": "21:30"}, "friday": {"close": "22:00"},
    "sunday": {"close": "22:00"}, "monday": {"close": "21:30"}
  }
}');

CREATE TEMP TABLE shifts (
  date date, clock_in timestamptz, clock_out timestamptz,
  total_hours numeric, overtime_hours numeric,
  finish timestamptz, expected_total numeric, expected_ot numeric
);
CREATE TRIGGER on_attendance_clock_out BEFORE UPDATE ON shifts
  FOR EACH ROW EXECUTE FUNCTION public.calculate_attendance_hours();

INSERT INTO shifts (date, clock_in, finish, expected_total, expected_ot) VALUES
  ('2026-10-15', '2026-10-15 11:00+03', '2026-10-16 02:21+03', 15.35, 4.85),
  ('2026-10-18', '2026-10-18 11:00+03', '2026-10-19 00:15+03', 13.25, 2.25),
  ('2026-10-19', '2026-10-19 11:00+03', '2026-10-19 21:30+03', 10.50, 0),
  ('2026-10-22', '2026-10-22 11:00+03', '2026-10-22 22:15+03', 11.25, 0.75);
UPDATE shifts SET clock_out = finish;

DO $$
DECLARE
  failures text;
BEGIN
  SELECT string_agg(format('%s: got (%s, %s), expected (%s, %s)',
    date, total_hours, overtime_hours, expected_total, expected_ot), ', ')
  INTO failures FROM shifts
  WHERE (total_hours, overtime_hours) IS DISTINCT FROM (expected_total, expected_ot);
  IF failures IS NOT NULL THEN
    RAISE EXCEPTION 'Attendance hours mismatch: %', failures;
  END IF;
END $$;
ROLLBACK;
