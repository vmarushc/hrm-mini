import { useState } from 'react'
import { formatMoney } from './EmployeeCard'
import type { Employee } from './types'

interface Props {
  employees: Employee[]
  teams: Record<number, string>
  canManage: boolean
  onEmployeeClick: (id: number) => void
  onDeptClick?: ((dept: string) => void) | null
}

function PeopleTable({ employees, teams, canManage, onEmployeeClick, onDeptClick }: Props) {
  const [revealAll, setRevealAll] = useState(false)
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set())
  const toggle = (id: number) => setRevealed((prev) => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })

  function salaryCell(emp: Employee) {
    if (emp.salary == null) return '—'
    if (revealAll) return formatMoney(emp.salary)
    const shown = revealed.has(emp.id)
    return (
      <button className="link-btn" onClick={() => toggle(emp.id)}>
        {shown ? formatMoney(emp.salary) : '*** показать'}
      </button>
    )
  }

  return (
    <>
      {canManage && (
        <div className="toolbar">
          <button className="btn-ghost" onClick={() => setRevealAll((v) => !v)}>
            {revealAll ? 'Скрыть зарплаты' : 'Показать зарплаты'}
          </button>
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th><th>ФИО</th><th>Должность</th><th>Отдел</th>
              <th>Команда</th><th>Проект</th><th>Грейд</th>
              {canManage && <th>Зарплата</th>}
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => (
              <tr key={emp.id}>
                <td className="muted">{emp.id}</td>
                <td><button className="link-btn" onClick={() => onEmployeeClick(emp.id)}>{emp.full_name}</button></td>
                <td>{emp.position}</td>
                <td>{onDeptClick
                  ? <button className="link-btn" onClick={() => onDeptClick(emp.department)}>{emp.department}</button>
                  : emp.department}</td>
                <td>{emp.team_id != null ? teams[emp.team_id] || '—' : '—'}</td>
                <td>{emp.project || '—'}</td>
                <td>{emp.grade || '—'}</td>
                {canManage && <td>{salaryCell(emp)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {employees.length === 0 && <p className="muted">Нет сотрудников для показа.</p>}
    </>
  )
}

export default PeopleTable
