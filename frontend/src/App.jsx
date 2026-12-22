import { useState, useEffect } from 'react'
import './App.css'

// Относительный путь: фронт и API живут на одном origin.
// В деве Vite проксирует /api на localhost:8000 (см. vite.config.js),
// в проде то же делает nginx (см. frontend/nginx.conf). CORS не нужен.
const API = '/api'

// Пустая форма — используем и для начального состояния, и для сброса после отправки.
const EMPTY_FORM = { full_name: '', email: '', position: '', department: '' }

function App() {
  // ── Состояния (useState) ──────────────────────────────────────────────
  // employees — список сотрудников с бэкенда (массив объектов).
  const [employees, setEmployees] = useState([])
  // form — текущие значения полей формы добавления.
  const [form, setForm] = useState(EMPTY_FORM)
  // error — текст ошибки для показа пользователю (или null, если ошибок нет).
  const [error, setError] = useState(null)

  // ── Загрузка списка с бэкенда ─────────────────────────────────────────
  async function loadEmployees() {
    try {
      const res = await fetch(`${API}/employees`)
      if (!res.ok) throw new Error(`Ошибка загрузки: ${res.status}`)
      setEmployees(await res.json())
      setError(null)
    } catch (e) {
      setError(e.message)
    }
  }

  // useEffect с пустым массивом [] = "выполни один раз при первом рендере".
  // Здесь — подгружаем список сотрудников сразу при открытии страницы.
  useEffect(() => {
    loadEmployees()
  }, [])

  // ── Обработчик изменения любого поля формы ────────────────────────────
  // e.target.name совпадает с ключом в объекте form (см. input'ы ниже),
  // поэтому одной функцией обслуживаем все 4 поля.
  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  // ── Создание сотрудника (POST) ────────────────────────────────────────
  async function handleCreate(e) {
    e.preventDefault() // не даём форме перезагрузить страницу (поведение по умолчанию)
    try {
      const res = await fetch(`${API}/employees`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) throw new Error(`Не удалось создать: ${res.status}`)
      setForm(EMPTY_FORM) // очищаем форму
      loadEmployees()     // перезагружаем список, чтобы увидеть нового сотрудника
    } catch (e) {
      setError(e.message)
    }
  }

  // ── Удаление сотрудника (DELETE) ──────────────────────────────────────
  async function handleDelete(id) {
    try {
      const res = await fetch(`${API}/employees/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`Не удалось удалить: ${res.status}`)
      loadEmployees()
    } catch (e) {
      setError(e.message)
    }
  }

  // ── Разметка (JSX) ────────────────────────────────────────────────────
  return (
    <div className="container">
      <h1>Mini HRM — Сотрудники</h1>

      {/* Форма добавления. onSubmit срабатывает по кнопке "Добавить". */}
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

      {/* Блок ошибки показываем только если error не null. */}
      {error && <p className="error">{error}</p>}

      {/* Таблица сотрудников. map превращает массив в строки таблицы. */}
      <table className="table">
        <thead>
          <tr>
            <th>ID</th><th>ФИО</th><th>Email</th>
            <th>Должность</th><th>Отдел</th><th></th>
          </tr>
        </thead>
        <tbody>
          {employees.map((emp) => (
            // key — уникальный id: React по нему эффективно обновляет список.
            <tr key={emp.id}>
              <td>{emp.id}</td>
              <td>{emp.full_name}</td>
              <td>{emp.email}</td>
              <td>{emp.position}</td>
              <td>{emp.department}</td>
              <td>
                <button className="del" onClick={() => handleDelete(emp.id)}>
                  Удалить
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {employees.length === 0 && <p className="empty">Пока нет сотрудников.</p>}
    </div>
  )
}

export default App
