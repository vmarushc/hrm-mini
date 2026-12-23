import { useState } from 'react'
import { apiFetch } from './api'

const FIELDS = [
  ['full_name', 'ФИО', 'text'],
  ['email', 'Email', 'email'],
  ['position', 'Должность', 'text'],
  ['department', 'Отдел', 'text'],
  ['grade', 'Грейд', 'text'],
  ['salary', 'Зарплата (₽)', 'number'],
  ['hire_date', 'Дата найма', 'date'],
  ['work_phone', 'Рабочий телефон', 'text'],
  ['personal_phone', 'Личный телефон', 'text'],
  ['messenger', 'Мессенджер', 'text'],
]

// Модалка редактирования сотрудника (только HR). Правит поля + грузит фото.
function EmployeeEditModal({ employee, onClose, onSaved }) {
  const [form, setForm] = useState({
    full_name: employee.full_name ?? '',
    email: employee.email ?? '',
    position: employee.position ?? '',
    department: employee.department ?? '',
    grade: employee.grade ?? '',
    salary: employee.salary ?? '',
    hire_date: employee.hire_date ?? '',
    work_phone: employee.work_phone ?? '',
    personal_phone: employee.personal_phone ?? '',
    messenger: employee.messenger ?? '',
    status: employee.status ?? 'active',
  })
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  function set(key, value) { setForm({ ...form, [key]: value }) }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    // Отправляем только непустые значения; salary приводим к числу.
    const payload = {}
    for (const [key] of FIELDS) {
      const v = form[key]
      if (v === '' || v == null) continue
      payload[key] = key === 'salary' ? Number(v) : v
    }
    payload.status = form.status
    try {
      const res = await apiFetch(`/employees/${employee.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('Не удалось сохранить')
      onSaved()
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function uploadPhoto(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    const fd = new FormData()
    fd.append('file', file)
    try {
      // Content-Type не ставим вручную — браузер сам выставит multipart boundary.
      const res = await apiFetch(`/employees/${employee.id}/photo`, { method: 'POST', body: fd })
      if (!res.ok) throw new Error('Не удалось загрузить фото')
      onSaved()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>Редактировать сотрудника</h3>
          <button className="btn-ghost" onClick={onClose}>✕</button>
        </div>

        <form className="edit-form" onSubmit={save}>
          {FIELDS.map(([key, label, type]) => (
            <label key={key} className="field">
              <span>{label}</span>
              <input type={type} value={form[key]} onChange={(e) => set(key, e.target.value)} />
            </label>
          ))}
          <label className="field">
            <span>Статус</span>
            <select value={form.status} onChange={(e) => set('status', e.target.value)}>
              <option value="active">Работает</option>
              <option value="terminated">Уволен</option>
            </select>
          </label>

          <label className="field">
            <span>Фото</span>
            <input type="file" accept="image/*" onChange={uploadPhoto} />
          </label>

          {error && <p className="error">{error}</p>}

          <div className="modal-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>Отмена</button>
            <button type="submit" disabled={saving}>{saving ? 'Сохранение…' : 'Сохранить'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default EmployeeEditModal
