import { useState, useEffect } from 'react'
import './App.css'
import Login from './Login'
import Recruitment from './Recruitment'
import ProfileCard, { formatMoney } from './ProfileCard'
import EmployeeEditModal from './EmployeeEditModal'
import { apiFetch, getToken, clearToken } from './api'

const EMPTY_FORM = { full_name: '', email: '', position: '', department: '' }
const ROLE_LABEL = { hr: 'HR', manager: 'Руководитель', employee: 'Сотрудник' }

function App() {
  const [authed, setAuthed] = useState(!!getToken())
  const [me, setMe] = useState(null)
  const [view, setView] = useState('profile')  // profile | people | org | recruitment | department | employee
  const [employees, setEmployees] = useState([])
  const [teams, setTeams] = useState({})       // id -> name
  const [teamList, setTeamList] = useState([]) // полный список команд (для дерева)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editing, setEditing] = useState(null)
  const [selectedDept, setSelectedDept] = useState(null)
  const [selectedEmpId, setSelectedEmpId] = useState(null)
  const [error, setError] = useState(null)

  const isHR = me?.role === 'hr'
  const isManager = me?.role === 'manager'
  const isEmployee = me?.role === 'employee'
  const ownEmployee = employees.find((e) => e.id === me?.employee_id)

  async function loadData() {
    try {
      const meRes = await apiFetch('/auth/me')
      setMe(await meRes.json())
      const empRes = await apiFetch('/employees')
      setEmployees(await empRes.json())
      try {
        const teamsRes = await apiFetch('/teams')
        if (teamsRes.ok) {
          const list = await teamsRes.json()
          setTeamList(list)
          const map = {}
          for (const t of list) map[t.id] = t.name
          setTeams(map)
        }
      } catch { /* нет доступа к командам — не критично */ }
      setError(null)
    } catch (e) {
      if (e.message === 'UNAUTHORIZED') handleLogout()
      else setError(e.message)
    }
  }

  useEffect(() => { if (authed) loadData() }, [authed])

  function handleLogout() {
    clearToken(); setAuthed(false); setMe(null); setEmployees([]); setView('profile')
  }
  function goTab(v) { setView(v); setSelectedDept(null); setSelectedEmpId(null) }
  function openDept(dept) { setSelectedDept(dept); setView('department') }
  function openEmployee(id) { setSelectedEmpId(id); setView('employee') }
  function handleChange(e) { setForm({ ...form, [e.target.name]: e.target.value }) }

  async function handleCreate(e) {
    e.preventDefault()
    try {
      const res = await apiFetch('/employees', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) throw new Error('Не удалось создать сотрудника')
      setForm(EMPTY_FORM); loadData()
    } catch (e) { if (e.message === 'UNAUTHORIZED') handleLogout(); else setError(e.message) }
  }

  async function handleDelete(id) {
    try {
      const res = await apiFetch(`/employees/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Не удалось удалить сотрудника')
      loadData()
    } catch (e) { if (e.message === 'UNAUTHORIZED') handleLogout(); else setError(e.message) }
  }

  if (!authed) return <Login onLogin={() => setAuthed(true)} />

  const selectedEmp = employees.find((e) => e.id === selectedEmpId)

  return (
    <div className="container">
      <header className="topbar">
        <div className="brand">Mini HRM</div>
        <div className="userbox">
          {me && (
            <span className="whoami">
              {me.email}
              <span className={`role-chip ${me.role}`}>{ROLE_LABEL[me.role] || me.role}</span>
            </span>
          )}
          <button className="btn-ghost" onClick={handleLogout}>Выйти</button>
        </div>
      </header>

      {(isHR || isManager) && (
        <nav className="tabs">
          <button className={view === 'profile' ? 'tab active' : 'tab'}
                  onClick={() => goTab('profile')}>Моя карточка</button>
          <button className={['people', 'department', 'employee'].includes(view) ? 'tab active' : 'tab'}
                  onClick={() => goTab('people')}>Сотрудники</button>
          {isHR && (
            <button className={view === 'org' ? 'tab active' : 'tab'}
                    onClick={() => goTab('org')}>Оргструктура</button>
          )}
          {isHR && (
            <button className={view === 'recruitment' ? 'tab active' : 'tab'}
                    onClick={() => goTab('recruitment')}>Найм</button>
          )}
        </nav>
      )}

      {error && <p className="error">{error}</p>}

      {isHR && view === 'recruitment' ? (
        <Recruitment />
      ) : isHR && view === 'org' ? (
        <OrgTree employees={employees} teamList={teamList}
                 onEmployeeClick={openEmployee} onDeptClick={openDept} />
      ) : view === 'employee' && selectedEmp ? (
        <EmployeeDetail
          employee={selectedEmp}
          teams={teams}
          onBack={() => goTab('people')}
          onDeptClick={openDept}
        />
      ) : view === 'department' && selectedDept ? (
        <DepartmentView
          dept={selectedDept}
          employees={employees.filter((e) => e.department === selectedDept)}
          teams={teams}
          canManage={isHR}
          onBack={() => goTab('people')}
          onEmployeeClick={openEmployee}
          onEdit={setEditing}
          onDelete={handleDelete}
        />
      ) : isEmployee || view === 'profile' ? (
        <PersonalView
          employee={ownEmployee}
          teams={teams}
          teamMembers={isManager && ownEmployee
            ? employees.filter((e) => e.team_id === ownEmployee.team_id && e.id !== ownEmployee.id)
            : []}
          onEmployeeClick={openEmployee}
          onDeptClick={openDept}
          canOpenDept={isHR || isManager}
        />
      ) : (
        <PeopleTable
          title="Сотрудники"
          subtitle={`${isManager ? 'Ваш отдел' : 'Все сотрудники'} · ${employees.length}`}
          employees={employees}
          teams={teams}
          canManage={isHR}
          showForm={isHR}
          form={form}
          onChange={handleChange}
          onCreate={handleCreate}
          onDelete={handleDelete}
          onEdit={setEditing}
          onEmployeeClick={openEmployee}
          onDeptClick={openDept}
        />
      )}

      {editing && (
        <EmployeeEditModal employee={editing} onClose={() => setEditing(null)} onSaved={loadData} />
      )}
    </div>
  )
}

// Личная карточка + (для руководителя) его команда.
function PersonalView({ employee, teams, teamMembers, onEmployeeClick, onDeptClick, canOpenDept }) {
  if (!employee) return <p className="muted">Личная карточка недоступна (нет привязки к сотруднику).</p>
  return (
    <>
      <h2 className="section-title">Моя карточка</h2>
      <ProfileCard employee={employee} teamName={teams[employee.team_id]}
                   onDeptClick={canOpenDept ? onDeptClick : null} />
      {teamMembers.length > 0 && (
        <>
          <h2 className="section-title">Моя команда · {teamMembers.length}</h2>
          <NameList employees={teamMembers} onEmployeeClick={onEmployeeClick} />
        </>
      )}
    </>
  )
}

// Детальная карточка выбранного сотрудника.
function EmployeeDetail({ employee, teams, onBack, onDeptClick }) {
  return (
    <>
      <button className="btn-ghost back" onClick={onBack}>← Назад</button>
      <ProfileCard employee={employee} teamName={teams[employee.team_id]} onDeptClick={onDeptClick} />
    </>
  )
}

// Страница отдела: название, количество, список сотрудников.
function DepartmentView({ dept, employees, teams, canManage, onBack, onEmployeeClick, onEdit, onDelete }) {
  return (
    <>
      <button className="btn-ghost back" onClick={onBack}>← Назад</button>
      <PeopleTable
        title={`Отдел: ${dept}`}
        subtitle={`${employees.length} сотрудников`}
        employees={employees}
        teams={teams}
        canManage={canManage}
        showForm={false}
        onDelete={onDelete}
        onEdit={onEdit}
        onEmployeeClick={onEmployeeClick}
        onDeptClick={null}
      />
    </>
  )
}

// Компактный список имён (кликабельных).
function NameList({ employees, onEmployeeClick }) {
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

// Древовидная оргструктура: сотрудники без команды (CEO) в корне,
// затем отделы → команды (с лидом) → сотрудники. Сворачивается через <details>.
function OrgTree({ employees, teamList, onEmployeeClick }) {
  const noTeam = employees.filter((e) => !e.team_id)
  const membersOf = (teamId) => employees.filter((e) => e.team_id === teamId)
  const empById = (id) => employees.find((e) => e.id === id)

  const byDept = {}
  for (const t of teamList) (byDept[t.department] ||= []).push(t)

  return (
    <div className="org-tree">
      <h2 className="section-title">Оргструктура</h2>

      {noTeam.map((ceo) => (
        <div className="org-ceo" key={ceo.id}>
          <button className="link-btn" onClick={() => onEmployeeClick(ceo.id)}>{ceo.full_name}</button>
          <span className="muted"> — {ceo.position}</span>
        </div>
      ))}

      {Object.entries(byDept).map(([dept, teamsInDept]) => {
        const deptCount = teamsInDept.reduce((n, t) => n + membersOf(t.id).length, 0)
        return (
          <details className="org-dept card" open key={dept}>
            <summary><b>{dept}</b> <span className="muted">· {deptCount}</span></summary>
            {teamsInDept.map((t) => {
              const members = membersOf(t.id)
              const lead = t.lead_id ? empById(t.lead_id) : null
              return (
                <details className="org-team" open key={t.id}>
                  <summary>
                    {t.name}
                    {lead && <span className="muted"> · лид: {lead.full_name}</span>}
                    <span className="muted"> · {members.length}</span>
                  </summary>
                  <ul className="name-list">
                    {members.map((m) => (
                      <li key={m.id}>
                        <button className="link-btn" onClick={() => onEmployeeClick(m.id)}>{m.full_name}</button>
                        <span className="muted"> — {m.position}{m.id === t.lead_id ? ' (лид)' : ''}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )
            })}
          </details>
        )
      })}
    </div>
  )
}

function PeopleTable({ title, subtitle, employees, teams, canManage, showForm, form, onChange,
                       onCreate, onDelete, onEdit, onEmployeeClick, onDeptClick }) {
  return (
    <>
      <div className="section-head">
        <h2 className="section-title">{title}</h2>
        <span className="muted">{subtitle}</span>
      </div>

      {showForm && (
        <form className="form card" onSubmit={onCreate}>
          <input name="full_name" placeholder="ФИО" value={form.full_name} onChange={onChange} required />
          <input name="email" placeholder="Email" type="email" value={form.email} onChange={onChange} required />
          <input name="position" placeholder="Должность" value={form.position} onChange={onChange} required />
          <input name="department" placeholder="Отдел" value={form.department} onChange={onChange} required />
          <button type="submit">Добавить</button>
        </form>
      )}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th><th>ФИО</th><th>Должность</th>
              <th>Отдел</th><th>Команда</th><th>Грейд</th>
              {canManage && <th>Зарплата</th>}
              {canManage && <th></th>}
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => (
              <tr key={emp.id}>
                <td className="muted">{emp.id}</td>
                <td>
                  <button className="link-btn" onClick={() => onEmployeeClick(emp.id)}>{emp.full_name}</button>
                </td>
                <td>{emp.position}</td>
                <td>
                  {onDeptClick
                    ? <button className="link-btn" onClick={() => onDeptClick(emp.department)}>{emp.department}</button>
                    : emp.department}
                </td>
                <td>{teams[emp.team_id] || '—'}</td>
                <td>{emp.grade || '—'}</td>
                {canManage && <td>{formatMoney(emp.salary) || '—'}</td>}
                {canManage && (
                  <td className="row-actions">
                    <button className="btn-ghost" onClick={() => onEdit(emp)}>Ред.</button>
                    <button className="btn-danger" onClick={() => onDelete(emp.id)}>Удалить</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {employees.length === 0 && <p className="muted">Нет сотрудников для показа.</p>}
    </>
  )
}

export default App
