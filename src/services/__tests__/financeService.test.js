import { describe, expect, it, vi } from 'vitest'
import { supabase } from '@/lib/supabase'
import { recalculateSalaries } from '../financeService'

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))

describe('recalculateSalaries', () => {
  it('preserves salaries with separate payments while recalculating other salaries', async () => {
    const employees = ['a', 'b'].map((id) => ({ id, salary: 20000, full_name: id }))
    const existing = employees.map(({ id }) => ({
      id: 'salary-' + id, type: 'salary', profile_id: id, amount: 20000,
    }))
    const attendance = employees.map(({ id }) => ({ employee_id: id, overtime_hours: 5 }))
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) })
    supabase.from.mockImplementation((table) => ({
      select(columns) {
        const data = {
          attendance, profiles: employees, expense_templates: [],
          monthly_expenses: columns.includes('salary_expense_id') ? [{ salary_expense_id: 'salary-a' }] : existing,
        }[table]
        return {
          data,
          eq() { return this }, gt() { return this }, gte() { return this },
          lte() { return this }, not() { return this }, order() { return this },
          range: async () => ({ data, count: data.length }),
          maybeSingle: async () => ({ data: { value: { hourly_rate: 400 } } }),
        }
      },
      update,
    }))
    expect(await recalculateSalaries('2026-10-01')).toEqual({ updated: 1, added: 0 })
    expect(update).toHaveBeenCalledOnce()
    expect(update.mock.results[0].value.eq).toHaveBeenCalledWith('id', 'salary-b')
  })
})
