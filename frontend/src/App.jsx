import { useState, useEffect } from 'react'
import './App.css'
import Login from './Login'
import Recruitment from './Recruitment'
import { apiFetch, getToken, clearToken } from './api'

const EMPTY_FORM = { full_name: '', email: '', position: '', department: '' }

function App() {
  const [authed, setAuthed] = useState(!!getToken())
  const [me, setMe] = useState(null)
  const [view, setView] = useState('employees')   // 'employees' | 'recruitment'
  const [employees, setEmployees] = useState([])
  const [teams, setTeams] = useState({})          // id -> name
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState(null)

  const isHR = me?.role === 'hr'

  async function loadData() {
    try {
      const meRes = await apiFetch('/auth/me')
      setMe(await meRes.json())
      const empRes = await apiFetch('/employees')
      setEmployees(await empRes.json())
      // Карта команд id->name для колонки "Команда".
      const teamsRes = await apiFetch('/teams')
      const map = {}
      for (const t of await teamsRes.json()) map[t.id] = t.name
      setTeams(map)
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
    setView('employees')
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
      if (!res.ok) throw new Error(`Не удалось создать: ${res.status}`)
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
      if (!res.ok) throw new Error(`Не удалось удалить: ${res.status}`)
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
        <h1>Mini HRM</h1>
        <div className="userbox">
          {me && <span>{me.email} · <b>{me.role}</b></span>}
          <button className="logout" onClick={handleLogout}>Выйти</button>
        </div>
      </header>

      {/* Навигация. Вкладку "Найм" видит только HR. */}
      <nav className="tabs">
        <button className={view === 'employees' ? 'tab active' : 'tab'}
                onClick={() => setView('employees')}>Сотрудники</button>
        {isHR && (
          <button className={view === 'recruitment' ? 'tab active' : 'tab'}
                  onClick={() => setView('recruitment')}>Найм</button>
        )}
      </nav>

      {view === 'recruitment' && isHR ? (
        <Recruitment />
      ) : (
        <>
          {isHR && (
            <form className="form" onSubmit={handleCreate}>
              <input name="full_name" placeholder="ФИО" value={form.full_name}
                     onChange={handleChange} required />
              <input name="email" placeholder="Email" type="email" value={form.email}
                     onChange={handleChange} required />
              <input name="position" placeholder="Должность" value={form.position}
                     onChange={handleChange} required />
              <input name="department" placeholder="Отдел" value={form.department}
                     onChange={handleChange} required />
              <button type="submit">Добавить</button>
            </form>
          )}

          {error && <p className="error">{error}</p>}

          <table className="table">
            <thead>
              <tr>
                <th>ID</th><th>ФИО</th><th>Должность</th>
                <th>Команда</th><th>Грейд</th>
                {isHR && <th></th>}
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => (
                <tr key={emp.id}>
                  <td>{emp.id}</td>
                  <td>{emp.full_name}</td>
                  <td>{emp.position}</td>
                  <td>{teams[emp.team_id] || '—'}</td>
                  <td>{emp.grade || '—'}</td>
                  {isHR && (
                    <td>
                      <button className="del" onClick={() => handleDelete(emp.id)}>
                        Удалить
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {employees.length === 0 && <p className="empty">Нет сотрудников для показа.</p>}
        </>
      )}
    </div>
  )
}

export default App
