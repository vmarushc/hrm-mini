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
  const [view, setView] = useState('people')        // 'people' | 'recruitment' | 'profile'
  const [employees, setEmployees] = useState([])
  const [teams, setTeams] = useState({})            // id -> name
  const [form, setForm] = useState(EMPTY_FORM)
  const [editing, setEditing] = useState(null)      // сотрудник в режиме редактирования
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
          const map = {}
          for (const t of await teamsRes.json()) map[t.id] = t.name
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
    clearToken()
    setAuthed(false)
    setMe(null)
    setEmployees([])
    setView('people')
  }

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  async function handleCreate(e) {
    e.preventDefault()
    try {
      const res = await apiFetch('/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) throw new Error('Не удалось создать сотрудника')
      setForm(EMPTY_FORM)
      loadData()
    } catch (e) {
      if (e.message === 'UNAUTHORIZED') handleLogout()
      else setError(e.message)
    }
  }

  async function handleDelete(id) {
    try {
      const res = await apiFetch(`/employees/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Не удалось удалить сотрудника')
      loadData()
    } catch (e) {
      if (e.message === 'UNAUTHORIZED') handleLogout()
      else setError(e.message)
    }
  }

  if (!authed) return <Login onLogin={() => setAuthed(true)} />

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

      {/* Руководитель и HR/CEO получают вкладки; у обычного сотрудника только его карточка */}
      {(isHR || isManager) && (
        <nav className="tabs">
          <button className={view === 'people' ? 'tab active' : 'tab'}
                  onClick={() => setView('people')}>Сотрудники</button>
          {isHR && (
            <button className={view === 'recruitment' ? 'tab active' : 'tab'}
                    onClick={() => setView('recruitment')}>Найм</button>
          )}
          <button className={view === 'profile' ? 'tab active' : 'tab'}
                  onClick={() => setView('profile')}>Моя карточка</button>
        </nav>
      )}

      {error && <p className="error">{error}</p>}

      {isHR && view === 'recruitment' ? (
        <Recruitment />
      ) : isEmployee || view === 'profile' ? (
        <PersonalView employee={ownEmployee} teamName={teams[ownEmployee?.team_id]} />
      ) : (
        <PeopleTable
          employees={employees}
          teams={teams}
          canManage={isHR}
          scopeLabel={isManager ? 'Ваш отдел' : 'Все сотрудники'}
          form={form}
          onChange={handleChange}
          onCreate={handleCreate}
          onDelete={handleDelete}
          onEdit={setEditing}
        />
      )}

      {editing && (
        <EmployeeEditModal
          employee={editing}
          onClose={() => setEditing(null)}
          onSaved={loadData}
        />
      )}
    </div>
  )
}

function PersonalView({ employee, teamName }) {
  if (!employee) return <p className="muted">Личная карточка недоступна (нет привязки к сотруднику).</p>
  return (
    <>
      <h2 className="section-title">Моя карточка</h2>
      <ProfileCard employee={employee} teamName={teamName} />
    </>
  )
}

function PeopleTable({ employees, teams, canManage, scopeLabel, form, onChange, onCreate, onDelete, onEdit }) {
  return (
    <>
      <div className="section-head">
        <h2 className="section-title">Сотрудники</h2>
        <span className="muted">{scopeLabel} · {employees.length}</span>
      </div>

      {canManage && (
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
                <td>{emp.full_name}</td>
                <td>{emp.position}</td>
                <td>{emp.department}</td>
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
