import type { Employee } from './types'

function NameList({ employees, onEmployeeClick }:
  { employees: Employee[]; onEmployeeClick: (id: number) => void }) {
  return (
    <ul className="name-list">
      {employees.map((e) => (
        <li key={e.id}>
          <button className="link-btn" onClick={() => onEmployeeClick(e.id)}>{e.full_name}</button>
          <span className="muted"> — {e.position}</span>
        </li>
      ))}
    </ul>
  )
}

export default NameList
