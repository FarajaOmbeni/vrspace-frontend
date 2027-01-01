// Working hours, lateness and pay. `workingHours` is the 'working_hours'
// setting: { hourly_rate, timezone, schedule: { monday: { open: '11:00', close: '22:00' }, ... } }
// (older installs may have { opening_hour, closing_hour } instead of schedule).
// All times are East Africa Time.

import { formatHours } from './format'
import { VENUE_TZ, zonedParts, zonedTimeToDate } from './date'

export const DEFAULT_HOURLY_RATE = 400
const DEFAULT_OPEN = 11 * 60
const DEFAULT_CLOSE = 22 * 60

export function hourlyRateFrom(workingHours) {
  return Number(workingHours?.hourly_rate) || DEFAULT_HOURLY_RATE
}

function parseHHMM(value) {
  if (!value) return null
  const [h, m] = String(value).split(':').map(Number)
  return Number.isNaN(h) ? null : h * 60 + (m || 0)
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

/** Opening and closing time (minutes after midnight) for a weekday name. */
export function hoursForDay(workingHours, weekday) {
  if (workingHours?.schedule) {
    const day = workingHours.schedule[weekday]
    return {
      open: parseHHMM(day?.open) ?? DEFAULT_OPEN,
      close: parseHHMM(day?.close) ?? DEFAULT_CLOSE,
    }
  }
  return {
    open: workingHours?.opening_hour != null ? Number(workingHours.opening_hour) * 60 : DEFAULT_OPEN,
    close: workingHours?.closing_hour != null ? Number(workingHours.closing_hour) * 60 : DEFAULT_CLOSE,
  }
}

/** True when someone clocked in after that day's opening time (EAT). */
export function isLateClockIn(clockIn, workingHours) {
  if (!clockIn) return false
  const { weekday, minutes } = zonedParts(clockIn, VENUE_TZ)
  return minutes > hoursForDay(workingHours, weekday).open
}

/** Closing time (EAT) on a given calendar date, as an instant. */
export function closingTimeOn(dateStr, workingHours) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return zonedTimeToDate(dateStr, hoursForDay(workingHours, weekday).close, VENUE_TZ)
}

export function overtimePay(overtimeHours, hourlyRate) {
  return Math.round(Number(overtimeHours || 0) * hourlyRate)
}

/** Totals completed attendance rows: { days, totalHours, overtimeHours }. */
export function sumAttendance(records) {
  return records.reduce(
    (acc, r) => ({
      days: acc.days + 1,
      totalHours: acc.totalHours + Number(r.total_hours || 0),
      overtimeHours: acc.overtimeHours + Number(r.overtime_hours || 0),
    }),
    { days: 0, totalHours: 0, overtimeHours: 0 }
  )
}

/** Sum completed shifts at the four-decimal precision stored by attendance. */
export function overtimeByEmployee(attendance) {
  const hours = new Map()
  for (const a of attendance) {
    const total = (hours.get(a.employee_id) || 0) + Number(a.overtime_hours || 0)
    hours.set(a.employee_id, Number(total.toFixed(4)))
  }
  return hours
}

// Apply the salary expense to base first. Later payments settle only overtime
// and stay in their own expense months for financial reporting.
export function salaryBreakdown(expense, payroll) {
  const name = expense.profiles?.full_name || expense.description
  const totalPaid = Number(expense.amount)
  const row = { expense, name, totalPaid }
  if (!payroll || !expense.profile_id || expense.profiles?.salary == null) return row

  const base = Number(expense.profiles.salary)
  const hours = payroll.hours.get(expense.profile_id) || 0
  const earned = overtimePay(hours, payroll.hourlyRate)
  const payments = (payroll.payments || []).filter((p) => p.salary_expense_id === expense.id)
  const separatePaid = Number(payments.reduce((sum, p) => sum + Number(p.amount), 0).toFixed(2))
  const includedPaid = Math.min(earned, Math.max(0, Number((totalPaid - base).toFixed(2))))
  const paid = Number((includedPaid + separatePaid).toFixed(2))
  return {
    ...row, base, hours, earned, totalEarned: base + earned, payments, separatePaid, includedPaid, paid,
    totalPaid: Number((totalPaid + separatePaid).toFixed(2)),
    due: Math.max(0, Number((earned - paid).toFixed(2))),
  }
}

/** Monthly salary expenses, including overtime from completed shifts. */
export function buildSalaryRows({ month, employees, attendance, hourlyRate }) {
  const hours = overtimeByEmployee(attendance)
  return employees.map((e) => {
    const otHours = hours.get(e.id) || 0
    const otPay = overtimePay(otHours, hourlyRate)
    const description = otHours > 0
      ? `${e.full_name} - Salary (${formatHours(otHours)} OT = +${otPay.toLocaleString('en-KE')} KES)`
      : `${e.full_name} - Salary`
    return {
      month,
      type: 'salary',
      profile_id: e.id,
      description,
      amount: Number(e.salary) + otPay,
    }
  })
}
