import type { Employee } from './types'

// Адаптация (испытательный срок) — 3 месяца от даты найма. Формулировки нейтральные.
const PROBATION_MONTHS = 3

export function probationEnd(hire: string): Date {
  const d = new Date(hire + 'T00:00:00')
  d.setMonth(d.getMonth() + PROBATION_MONTHS)
  return d
}

// Сотрудник ещё на адаптации: активен и дата окончания адаптации не наступила.
export function onProbation(e: Pick<Employee, 'status' | 'hire_date'>): boolean {
  if (e.status !== 'active' || !e.hire_date) return false
  return new Date() < probationEnd(e.hire_date)
}

export function probationEndStr(hire: string): string {
  const d = probationEnd(hire)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`
}
