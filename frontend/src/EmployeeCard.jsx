import { useState } from 'react'
import { apiFetch } from './api'

const STATUS_LABEL = { active: 'Работает', terminated: 'Уволен' }

export function formatMoney(amount) {
  if (amount == null) return null
  return amount.toLocaleString('ru-RU') + ' ₽'
}

const EMPTY = {
  full_name: '', email: '', position: '', department: '', project: '',
  grade: '', salary: '', hire_date: '', work_phone: '', personal_phone: '',
  messenger: '', manager_id: '', team_id: '', status: 'active',
}

// Карточка сотрудника: просмотр + (для HR) редактирование прямо в карточке,
// а также режим создания (createMode) с выпадающими списками.
function EmployeeCard({ employee, canEdit, teamName, options, createMode = false,
                       onSaved, onDeleted, onBack, onDeptClick, onTeamClick, onManagerClick }) {
  const [editing, setEditing] = useState(createMode)
  const [form, setForm] = useState(() => fromEmployee(employee))
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [revealSalary, setRevealSalary] = useState(false)

  function fromEmployeeReset() { setForm(fromEmployee(employee)) }
  function set(k, v) { setForm({ ...form, [k]: v }) }

  async function save(e) {
    e.preventDefault()
    setBusy(true); setError(null)
    const payload = buildPayload(form)
    try {
      const url = createMode ? '/employees' : `/employees/${employee.id}`
      const method = createMode ? 'POST' : 'PATCH'
      const res = await apiFetch(url, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('Не удалось сохранить')
      const saved = await res.json()
      setEditing(false)
      onSaved?.(saved)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function remove() {
    if (!employee) return
    setBusy(true); setError(null)
    try {
      const res = await apiFetch(`/employees/${employee.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Не удалось удалить')
      onDeleted?.()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function uploadPhoto(e) {
    const file = e.target.files?.[0]
    if (!file || !employee) return
    const fd = new FormData(); fd.append('file', file)
    try {
      const res = await apiFetch(`/employees/${employee.id}/photo`, { method: 'POST', body: fd })
      if (!res.ok) throw new Error('Не удалось загрузить фото')
      onSaved?.(await res.json())
    } catch (err) { setError(err.message) }
  }

  // ── Режим редактирования/создания ──
  if (editing) {
    return (
      <form className="profile card" onSubmit={save}>
        <h3 className="card-title">{createMode ? 'Новый сотрудник' : 'Редактирование'}</h3>
        <div className="edit-grid">
          <Field label="ФИО"><input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} required /></Field>
          <Field label="Email"><input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /></Field>
          <Field label="Должность"><ComboInput value={form.position} list="opt-positions" items={options.positions} onChange={(v) => set('position', v)} required /></Field>
          <Field label="Отдел"><ComboInput value={form.department} list="opt-departments" items={options.departments} onChange={(v) => set('department', v)} required /></Field>
          <Field label="Проект"><ComboInput value={form.project} list="opt-projects" items={options.projects} onChange={(v) => set('project', v)} /></Field>
          <Field label="Команда">
            <select value={form.team_id} onChange={(e) => set('team_id', e.target.value)}>
              <option value="">— нет —</option>
              {options.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Руководитель">
            <select value={form.manager_id} onChange={(e) => set('manager_id', e.target.value)}>
              <option value="">— нет —</option>
              {options.managers.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
            </select>
          </Field>
          <Field label="Грейд"><input value={form.grade} onChange={(e) => set('grade', e.target.value)} /></Field>
          <Field label="Зарплата (₽)"><input type="number" value={form.salary} onChange={(e) => set('salary', e.target.value)} /></Field>
          <Field label="Дата найма"><input type="date" value={form.hire_date} onChange={(e) => set('hire_date', e.target.value)} /></Field>
          <Field label="Рабочий телефон"><input value={form.work_phone} onChange={(e) => set('work_phone', e.target.value)} /></Field>
          <Field label="Личный телефон"><input value={form.personal_phone} onChange={(e) => set('personal_phone', e.target.value)} /></Field>
          <Field label="Мессенджер"><input value={form.messenger} onChange={(e) => set('messenger', e.target.value)} /></Field>
          <Field label="Статус">
            <select value={form.status} onChange={(e) => set('status', e.target.value)}>
              <option value="active">Работает</option>
              <option value="terminated">Уволен</option>
            </select>
          </Field>
          {!createMode && (
            <Field label="Фото"><input type="file" accept="image/*" onChange={uploadPhoto} /></Field>
          )}
        </div>

        <datalist id="opt-positions">{options.positions.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="opt-departments">{options.departments.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="opt-projects">{options.projects.map((x) => <option key={x} value={x} />)}</datalist>

        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          {!createMode && <button type="button" className="btn-danger" onClick={remove} disabled={busy}>Удалить</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn-ghost" onClick={() => { createMode ? onBack?.() : (setEditing(false), fromEmployeeReset()) }}>Отмена</button>
          <button type="submit" disabled={busy}>{busy ? '…' : 'Сохранить'}</button>
        </div>
      </form>
    )
  }

  // ── Режим просмотра ──
  const initials = employee.full_name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
  const managerName = employee.manager_name
    || options?.managers.find((m) => m.id === employee.manager_id)?.full_name
  const deptValue = onDeptClick
    ? <button className="link-btn" onClick={() => onDeptClick(employee.department)}>{employee.department}</button>
    : employee.department

  const mail = employee.email
    ? <a href={`mailto:${employee.email}`}>{employee.email}</a> : '—'
  const tel = (p) => p ? <a href={`tel:${p.replace(/[^\d+]/g, '')}`}>{p}</a> : '—'
  const tg = employee.messenger
    ? <a href={`https://t.me/${employee.messenger.replace(/^@/, '')}`} target="_blank" rel="noreferrer">{employee.messenger}</a>
    : '—'

  const teamValue = teamName
    ? (onTeamClick && employee.team_id
        ? <button className="link-btn" onClick={() => onTeamClick(employee.team_id)}>{teamName}</button>
        : teamName)
    : '—'
  const managerValue = managerName
    ? (onManagerClick && employee.manager_id
        ? <button className="link-btn" onClick={() => onManagerClick(employee.manager_id)}>{managerName}</button>
        : managerName)
    : '—'

  const rows = [
    ['Должность', employee.position],
    ['Отдел', deptValue],
    ['Команда', teamValue],
    ['Проект', employee.project || '—'],
    ['Руководитель', managerValue],
    ['Грейд', employee.grade || '—'],
    ['Email', mail],
    ['Рабочий телефон', tel(employee.work_phone)],
    ['Личный телефон', tel(employee.personal_phone)],
    ['Мессенджер (Telegram)', tg],
    ['Дата найма', employee.hire_date || '—'],
    ['Статус', STATUS_LABEL[employee.status] || employee.status],
  ]
  if (employee.salary != null) {
    const salaryVal = (
      <button className="link-btn" onClick={() => setRevealSalary((v) => !v)}>
        {revealSalary ? `${formatMoney(employee.salary)} (скрыть)` : '*** показать'}
      </button>
    )
    rows.splice(6, 0, ['Зарплата', salaryVal])
  }

  return (
    <div className="profile card">
      <div className="profile-head">
        {employee.photo_url
          ? <img className="avatar-img" src={employee.photo_url} alt={employee.full_name} />
          : <div className="avatar">{initials}</div>}
        <div className="profile-name">{employee.full_name}</div>
        {canEdit && <button className="btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => setEditing(true)}>Редактировать</button>}
      </div>
      <dl className="profile-fields">
        {rows.map(([label, value]) => (
          <div className="profile-row" key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    </div>
  )
}

function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

// Инпут с подсказками (datalist) — выбор существующего значения или ввод нового.
function ComboInput({ value, list, items, onChange, required }) {
  return <input list={list} value={value} onChange={(e) => onChange(e.target.value)} required={required} />
}

function fromEmployee(employee) {
  if (!employee) return { ...EMPTY }
  const f = { ...EMPTY }
  for (const k of Object.keys(EMPTY)) {
    if (employee[k] != null) f[k] = employee[k]
  }
  return f
}

function buildPayload(form) {
  const payload = {}
  for (const [k, v] of Object.entries(form)) {
    if (v === '' || v == null) continue
    if (k === 'salary' || k === 'manager_id' || k === 'team_id') payload[k] = Number(v)
    else payload[k] = v
  }
  payload.status = form.status
  return payload
}

export default EmployeeCard
