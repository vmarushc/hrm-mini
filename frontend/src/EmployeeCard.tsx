import { useState, type ReactNode } from 'react'
import { apiFetch, apiSend } from './api'
import type { Employee, Options } from './types'
import { onProbation, probationEndStr } from './probation'
import { avatarColor } from './avatar'

export function formatMoney(amount: number | null | undefined): string | null {
  if (amount == null) return null
  return amount.toLocaleString('ru-RU') + ' ₽'
}

// Множественное число для «год / года / лет».
function pluralYears(n: number): string {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return 'год'
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return 'года'
  return 'лет'
}

// Стаж от даты найма до сегодня: «3 года 2 мес. 5 дн.».
export function formatTenure(hire: string): string {
  const start = new Date(hire + 'T00:00:00')
  const now = new Date()
  if (isNaN(start.getTime()) || start > now) return ''
  let years = now.getFullYear() - start.getFullYear()
  let months = now.getMonth() - start.getMonth()
  let days = now.getDate() - start.getDate()
  if (days < 0) { months--; days += new Date(now.getFullYear(), now.getMonth(), 0).getDate() }
  if (months < 0) { years--; months += 12 }
  const parts: string[] = []
  if (years) parts.push(`${years} ${pluralYears(years)}`)
  if (months) parts.push(`${months} мес.`)
  parts.push(`${days} дн.`)
  return parts.join(' ')
}

// Добавить текущее значение в список опций, если его там нет (чтобы select его показал).
const withCurrent = (list: string[], val: string) =>
  val && !list.includes(val) ? [val, ...list] : list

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
          <Field label="Должность">
            <select value={form.position} onChange={(e) => set('position', e.target.value)} required>
              <option value="">— выберите —</option>
              {withCurrent(options.positions, form.position).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="Отдел">
            <select value={form.department} onChange={(e) => set('department', e.target.value)} required>
              <option value="">— выберите —</option>
              {withCurrent(options.departments, form.department).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="Проект">
            <select value={form.project} onChange={(e) => set('project', e.target.value)}>
              <option value="">— нет —</option>
              {withCurrent(options.projects, form.project).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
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
  const tenure = employee.hire_date ? formatTenure(employee.hire_date) : ''
  // Статус под именем: уволен → «Бывший сотрудник», иначе текущий статус (отпуск/больничный/встреча).
  const statusText = employee.status === 'terminated' ? 'Бывший сотрудник' : employee.current_status
  const statusKind = employee.status === 'terminated' ? 'term'
    : statusText?.startsWith('На больничном') ? 'sick'
    : statusText?.startsWith('Отсутствует') ? 'absence'
    : statusText?.startsWith('В отпуске') ? 'vacation'
    : statusText?.startsWith('На встрече') ? 'meeting'
    : ''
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
    ['Дата найма', employee.hire_date
      ? <>{employee.hire_date}{tenure && <span className="muted"> · {tenure}</span>}</>
      : '—'],
  ]
  if (onProbation(employee)) {
    rows.push(['Адаптация', <span className="kind-new-text">до {probationEndStr(employee.hire_date!)}</span>])
  }
  if (employee.status === 'terminated' && employee.terminated_at) {
    rows.push(['Дата увольнения', employee.terminated_at])
  }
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
          : <div className="avatar" style={avatarColor(employee.full_name)}>{initials}</div>}
        <div>
          <div className="profile-name">{employee.full_name}</div>
          <div className="profile-badges">
            {statusText && (
              <span className={'status-now' + (statusKind ? ` kind-${statusKind}` : '')}>
                {statusText}
              </span>
            )}
            {onProbation(employee) && (
              <span className="status-now kind-new" title={`Адаптация до ${probationEndStr(employee.hire_date!)}`}>
                🌱 Новый сотрудник
              </span>
            )}
          </div>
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
