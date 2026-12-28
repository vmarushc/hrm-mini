import { useState, type ReactNode } from 'react'
import { apiFetch, apiSend } from './api'
import type { Employee, Options } from './types'

const STATUS_LABEL: Record<string, string> = { active: 'Работает', terminated: 'Уволен' }

export function formatMoney(amount: number | null | undefined): string | null {
  if (amount == null) return null
  return amount.toLocaleString('ru-RU') + ' ₽'
}

type Form = Record<string, string>

const EMPTY: Form = {
  full_name: '', email: '', position: '', department: '', project: '',
  grade: '', salary: '', hire_date: '', work_phone: '', personal_phone: '',
  messenger: '', manager_id: '', team_id: '', status: 'active', desk: '', equipment: '',
}

function fromEmployee(employee?: Employee): Form {
  const f = { ...EMPTY }
  if (employee) {
    for (const k of Object.keys(EMPTY)) {
      const v = (employee as unknown as Record<string, unknown>)[k]
      if (v != null) f[k] = String(v)
    }
  }
  return f
}

function buildPayload(form: Form): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(form)) {
    if (v === '' || v == null) continue
    payload[k] = ['salary', 'manager_id', 'team_id'].includes(k) ? Number(v) : v
  }
  payload.status = form.status
  return payload
}

interface Props {
  employee?: Employee
  canEdit?: boolean
  teamName?: string
  options: Options
  createMode?: boolean
  onSaved?: (e: Employee) => void
  onDeleted?: () => void
  onBack?: () => void
  onDeptClick?: ((dept: string) => void) | null
  onTeamClick?: ((teamId: number | null) => void) | null
  onManagerClick?: ((id: number | null) => void) | null
}

function EmployeeCard({ employee, canEdit, teamName, options, createMode = false,
                       onSaved, onDeleted, onBack, onDeptClick, onTeamClick, onManagerClick }: Props) {
  const [editing, setEditing] = useState(createMode)
  const [form, setForm] = useState<Form>(() => fromEmployee(employee))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [revealSalary, setRevealSalary] = useState(false)

  const set = (k: string, v: string) => setForm({ ...form, [k]: v })

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const saved = createMode
        ? await apiSend<Employee>('/employees', 'POST', buildPayload(form))
        : await apiSend<Employee>(`/employees/${employee!.id}`, 'PATCH', buildPayload(form))
      setEditing(false)
      onSaved?.(saved)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  async function remove() {
    if (!employee) return
    setBusy(true); setError(null)
    try {
      const res = await apiFetch(`/employees/${employee.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Не удалось удалить')
      onDeleted?.()
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  async function uploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !employee) return
    const fd = new FormData(); fd.append('file', file)
    try {
      const res = await apiFetch(`/employees/${employee.id}/photo`, { method: 'POST', body: fd })
      if (!res.ok) throw new Error('Не удалось загрузить фото')
      onSaved?.(await res.json())
    } catch (err) { setError((err as Error).message) }
  }

  if (editing) {
    return (
      <form className="profile card" onSubmit={save}>
        <h3 className="card-title">{createMode ? 'Новый сотрудник' : 'Редактирование'}</h3>
        <div className="edit-grid">
          <Field label="ФИО"><input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} required /></Field>
          <Field label="Email"><input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /></Field>
          <Field label="Должность"><input list="opt-positions" value={form.position} onChange={(e) => set('position', e.target.value)} required /></Field>
          <Field label="Отдел"><input list="opt-departments" value={form.department} onChange={(e) => set('department', e.target.value)} required /></Field>
          <Field label="Проект"><input list="opt-projects" value={form.project} onChange={(e) => set('project', e.target.value)} /></Field>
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
          <Field label="Рабочий стол"><input value={form.desk} onChange={(e) => set('desk', e.target.value)} /></Field>
          <Field label="Оборудование"><input value={form.equipment} onChange={(e) => set('equipment', e.target.value)} /></Field>
          <Field label="Статус">
            <select value={form.status} onChange={(e) => set('status', e.target.value)}>
              <option value="active">Работает</option>
              <option value="terminated">Уволен</option>
            </select>
          </Field>
          {!createMode && <Field label="Фото"><input type="file" accept="image/*" onChange={uploadPhoto} /></Field>}
        </div>

        <datalist id="opt-positions">{options.positions.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="opt-departments">{options.departments.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="opt-projects">{options.projects.map((x) => <option key={x} value={x} />)}</datalist>

        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          {!createMode && <button type="button" className="btn-danger" onClick={remove} disabled={busy}>Удалить</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn-ghost"
                  onClick={() => createMode ? onBack?.() : (setEditing(false), setForm(fromEmployee(employee)))}>Отмена</button>
          <button type="submit" disabled={busy}>{busy ? '…' : 'Сохранить'}</button>
        </div>
      </form>
    )
  }

  if (!employee) return null
  const initials = employee.full_name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
  const managerName = employee.manager_name
  const deptValue: ReactNode = onDeptClick
    ? <button className="link-btn" onClick={() => onDeptClick(employee.department)}>{employee.department}</button>
    : employee.department
  const teamValue: ReactNode = teamName
    ? (onTeamClick ? <button className="link-btn" onClick={() => onTeamClick(employee.team_id)}>{teamName}</button> : teamName)
    : '—'
  const managerValue: ReactNode = managerName
    ? (onManagerClick && employee.manager_id
        ? <button className="link-btn" onClick={() => onManagerClick(employee.manager_id)}>{managerName}</button>
        : managerName)
    : '—'
  const mail: ReactNode = employee.email ? <a href={`mailto:${employee.email}`}>{employee.email}</a> : '—'
  const tel = (p: string | null): ReactNode => p ? <a href={`tel:${p.replace(/[^\d+]/g, '')}`}>{p}</a> : '—'
  const tg: ReactNode = employee.messenger
    ? <a href={`https://t.me/${employee.messenger.replace(/^@/, '')}`} target="_blank" rel="noreferrer">{employee.messenger}</a>
    : '—'

  const rows: [string, ReactNode][] = [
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
    ['Рабочий стол', employee.desk || '—'],
    ['Оборудование', employee.equipment || '—'],
    ['Дата найма', employee.hire_date || '—'],
    ['Статус', STATUS_LABEL[employee.status] || employee.status],
  ]
  if (employee.salary != null) {
    rows.splice(6, 0, ['Зарплата',
      <button className="link-btn" onClick={() => setRevealSalary((v) => !v)}>
        {revealSalary ? `${formatMoney(employee.salary)} (скрыть)` : '*** показать'}
      </button>])
  }

  return (
    <div className="profile card">
      <div className="profile-head">
        {employee.photo_url
          ? <img className="avatar-img" src={employee.photo_url} alt={employee.full_name} />
          : <div className="avatar">{initials}</div>}
        <div>
          <div className="profile-name">{employee.full_name}</div>
          {employee.current_status && <span className="status-now">{employee.current_status}</span>}
        </div>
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export default EmployeeCard
