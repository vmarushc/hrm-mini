import { useState, useEffect } from 'react'
import './App.css'
import Login from './Login'
import { apiFetch, getToken, clearToken } from './api'

const EMPTY_FORM = { full_name: '', email: '', position: '', department: '' }

function App() {
  // authed — есть ли токен (залогинен ли пользователь).
  const [authed, setAuthed] = useState(!!getToken())
  const [me, setMe] = useState(null)          // текущий пользователь (/auth/me)
  const [employees, setEmployees] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState(null)

  const isHR = me?.role === 'hr'

  // Загрузка данных после входа: кто я + список сотрудников.
  async function loadData() {
    try {
      const meRes = await apiFetch('/auth/me')
      setMe(await meRes.json())
      const empRes = await apiFetch('/employees')
      setEmployees(await empRes.json())
      setError(null)
    } catch (e) {
      // apiFetch бросает 'UNAUTHORIZED' при 401 -> выходим на экран логина.
      if (e.message === 'UNAUTHORIZED') handleLogout()
      else setError(e.message)
    }
  }

  // При монтировании (и после логина), если есть токен — грузим данные.
  useEffect(() => {
    if (authed) loadData()
  }, [authed])

  function handleLogout() {
    clearToken()
    setAuthed(false)
    setMe(null)
    setEmployees([])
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

  // Не залогинен -> экран входа. onLogin переключает authed -> сработает useEffect.
  if (!authed) return <Login onLogin={() => setAuthed(true)} />

  return (
    <div className="container">
      <header className="topbar">
        <h1>Mini HRM — Сотрудники</h1>
        <div className="userbox">
          {me && <span>{me.email} · <b>{me.role}</b></span>}
          <button className="logout" onClick={handleLogout}>Выйти</button>
        </div>
      </header>

      {/* Форму добавления видит только HR */}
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
            <th>ID</th><th>ФИО</th><th>Email</th>
            <th>Должность</th><th>Отдел</th>
            {isHR && <th></th>}
          </tr>
        </thead>
        <tbody>
          {employees.map((emp) => (
            <tr key={emp.id}>
              <td>{emp.id}</td>
              <td>{emp.full_name}</td>
              <td>{emp.email}</td>
              <td>{emp.position}</td>
              <td>{emp.department}</td>
              {/* Кнопку удаления видит только HR */}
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
    </div>
  )
}

export default App
