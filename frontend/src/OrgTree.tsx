import { useEffect } from 'react'
import type { Employee, Team } from './types'

type Mode = 'dept' | 'project'

interface Props {
  employees: Employee[]
  teamList: Team[]
  mode: Mode
  onModeChange: (m: Mode) => void
  onEmployeeClick: (id: number) => void
  onMove: (empId: number, field: 'department' | 'project', value: string) => void
  highlightTeamId: number | null
}

function OrgTree({ employees, teamList, mode, onModeChange, onEmployeeClick, onMove, highlightTeamId }: Props) {
  useEffect(() => {
    if (highlightTeamId && mode === 'dept') {
      const el = document.getElementById(`team-${highlightTeamId}`) as HTMLDetailsElement | null
      if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
    }
  }, [highlightTeamId, mode])

  const membersOf = (teamId: number) => employees.filter((e) => e.team_id === teamId)
  const empById = (id: number) => employees.find((e) => e.id === id)
  const field: 'department' | 'project' = mode === 'project' ? 'project' : 'department'

  const onDrop = (value: string) => (ev: React.DragEvent) => {
    ev.preventDefault()
    const id = Number(ev.dataTransfer.getData('text/plain'))
    if (id) onMove(id, field, value)
  }
  const allowDrop = (ev: React.DragEvent) => ev.preventDefault()

  const EmpItem = ({ e, extra }: { e: Employee; extra?: string }) => (
    <li draggable onDragStart={(ev) => ev.dataTransfer.setData('text/plain', String(e.id))}>
      <button className="link-btn" onClick={() => onEmployeeClick(e.id)}>{e.full_name}</button>
      <span className="muted"> — {e.position}{extra}</span>
    </li>
  )

  let groups: React.ReactNode
  if (mode === 'project') {
    const byProject: Record<string, Employee[]> = {}
    for (const e of employees) (byProject[e.project || 'Без проекта'] ||= []).push(e)
    groups = Object.entries(byProject).map(([name, list]) => (
      <details className="org-dept card" open key={name}
               onDrop={onDrop(name === 'Без проекта' ? '' : name)} onDragOver={allowDrop}>
        <summary><b>{name}</b> <span className="muted">· {list.length}</span></summary>
        <ul className="name-list">{list.map((e) => <EmpItem key={e.id} e={e} />)}</ul>
      </details>
    ))
  } else {
    const noTeam = employees.filter((e) => !e.team_id)
    const byDept: Record<string, Team[]> = {}
    for (const t of teamList) (byDept[t.department] ||= []).push(t)
    groups = (
      <>
        {noTeam.map((ceo) => (
          <div className="org-ceo" key={ceo.id}>
            <button className="link-btn" onClick={() => onEmployeeClick(ceo.id)}>{ceo.full_name}</button>
            <span className="muted"> — {ceo.position}</span>
          </div>
        ))}
        {Object.entries(byDept).map(([dept, ts]) => {
          const count = ts.reduce((n, t) => n + membersOf(t.id).length, 0)
          return (
            <details className="org-dept card" open key={dept} onDrop={onDrop(dept)} onDragOver={allowDrop}>
              <summary><b>{dept}</b> <span className="muted">· {count}</span></summary>
              {ts.map((t) => {
                const members = membersOf(t.id)
                const lead = t.lead_id ? empById(t.lead_id) : null
                return (
                  <details className={highlightTeamId === t.id ? 'org-team highlight' : 'org-team'}
                           id={`team-${t.id}`} open key={t.id}>
                    <summary>{t.name}{lead && <span className="muted"> · лид: {lead.full_name}</span>}<span className="muted"> · {members.length}</span></summary>
                    <ul className="name-list">
                      {members.map((m) => <EmpItem key={m.id} e={m} extra={m.id === t.lead_id ? ' (лид)' : ''} />)}
                    </ul>
                  </details>
                )
              })}
            </details>
          )
        })}
      </>
    )
  }

  return (
    <div className="org-tree">
      <div className="section-head">
        <h2 className="section-title">Оргструктура</h2>
        <div className="toolbar">
          <button className={mode === 'dept' ? 'seg active' : 'seg'} onClick={() => onModeChange('dept')}>По отделам</button>
          <button className={mode === 'project' ? 'seg active' : 'seg'} onClick={() => onModeChange('project')}>По проектам</button>
        </div>
      </div>
      <p className="muted">Перетащите сотрудника в другую группу, чтобы сменить {mode === 'project' ? 'проект' : 'отдел'}.</p>
      {groups}
    </div>
  )
}

export default OrgTree
