import { useState, useEffect } from 'react'
import { useNavigate, useParams, useSearchParams, Navigate } from 'react-router-dom'
import { useData } from './DataContext'
import { apiSend, apiGet, apiFetch } from './api'
import type { Meeting, Employee, Document, Vacancy } from './types'
import EmployeeCard from './EmployeeCard'
import PeopleTable from './PeopleTable'
import NameList from './NameList'
import OrgTree from './OrgTree'
import Recruitment from './Recruitment'
import Vacations from './Vacations'
import Placeholder from './Placeholder'
import EmptyState from './EmptyState'

function BackBtn() {
  const nav = useNavigate()
  return <button className="btn-ghost back" onClick={() => nav(-1)}>← Назад</button>
}

const deptPath = (d: string) => `/departments/${encodeURIComponent(d)}`

export function ProfilePage() {
  const { me, employees, teams, options, reload } = useData()
  const nav = useNavigate()
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [selfEmp, setSelfEmp] = useState<Employee | null>(null)
  useEffect(() => { apiGet<Meeting[]>('/meetings/my').then(setMeetings).catch(() => {}) }, [])
  useEffect(() => {
    if (me?.employee_id) apiGet<Employee>(`/employees/${me.employee_id}`).then(setSelfEmp).catch(() => {})
  }, [me])
  const isHR = me?.role === 'hr'
  const isManager = me?.role === 'manager'
  const own = selfEmp || employees.find((e) => e.id === me?.employee_id)
  if (!own) return <p className="muted">Личная карточка недоступна (нет привязки к сотруднику).</p>
  const teamMembers = isManager ? employees.filter((e) => e.team_id === own.team_id && e.id !== own.id) : []
  const todayISO = new Date().toISOString().slice(0, 10)
  const todays = meetings.filter((m) => m.starts_at.slice(0, 10) === todayISO)
  return (
    <>
      <h2 className="section-title">Моя карточка</h2>
      <div className="profile-layout">
        <EmployeeCard employee={own} canEdit={isHR} teamName={own.team_id != null ? teams[own.team_id] : undefined}
          options={options} onSaved={reload}
          onDeptClick={(isHR || isManager) ? (d) => nav(deptPath(d)) : null}
          onTeamClick={isHR ? (tid) => nav(`/org?team=${tid}`) : null}
          onManagerClick={isHR ? (id) => nav(`/employees/${id}`) : null} />
        <DaySchedule meetings={todays}
          allDay={own.current_status && /^(В отпуске|На больничном|Отсутствует)/.test(own.current_status) ? own.current_status : null} />
      </div>
      {isManager && <ManagerVacancies department={own.department} />}
      {teamMembers.length > 0 && (
        <>
          <h2 className="section-title">Моя команда · {teamMembers.length}</h2>
          <NameList employees={teamMembers} onEmployeeClick={(id) => nav(`/employees/${id}`)} />
        </>
      )}
    </>
  )
}

// Раздел «Мои подписи»: документы сотрудника на подпись.
export function NotificationsPage() {
  return (
    <>
      <h2 className="section-title">Мои подписи</h2>
      <MyDocuments showEmpty />
    </>
  )
}

// Документы сотрудника на подпись.
function MyDocuments({ showEmpty }: { showEmpty?: boolean }) {
  const { refreshDocs } = useData()
  const [docs, setDocs] = useState<Document[]>([])
  const [preview, setPreview] = useState<Document | null>(null)
  const load = () => { apiGet<Document[]>('/documents/my').then(setDocs).catch(() => {}) }
  useEffect(load, [])
  async function sign(id: number) {
    try {
      await apiFetch(`/documents/${id}/sign`, { method: 'POST' }); load(); refreshDocs()
      setPreview((p) => p && p.id === id ? { ...p, signed: true } : p)
    } catch { /* */ }
  }
  if (docs.length === 0) {
    return showEmpty
      ? <EmptyState icon="📭" title="Документов на подпись нет"
          hint="Когда HR направит документ на подпись, он появится здесь." />
      : null
  }
  const pending = docs.filter((d) => !d.signed).length
  return (
    <>
      <h3 className="card-title">Документы на подпись{pending > 0 ? ` · ${pending}` : ''}</h3>
      <ul className="plain-list card doc-list">
        {docs.map((d) => (
          <li key={d.id} className="approve-row">
            <button className="link-btn doc-link" onClick={() => setPreview(d)}>
              {d.signed ? '✅' : '📄'} {d.title} ·{' '}
              <span className="muted">{d.kind === 'office' ? 'лично в HR' : 'эл. подпись'}</span>
            </button>
            {!d.signed && (d.kind === 'electronic'
              ? <button onClick={() => sign(d.id)}>Подписать</button>
              : <span className="muted">зайти в HR</span>)}
          </li>
        ))}
      </ul>

      {preview && (
        <div className="modal-overlay" onClick={() => setPreview(null)}>
          <div className="modal card doc-modal" onClick={(e) => e.stopPropagation()}>
            <div className="rec-head">
              <h3 className="card-title">{preview.title}</h3>
              <button className="btn-ghost" onClick={() => setPreview(null)}>✕</button>
            </div>
            <p className="muted">
              {preview.kind === 'office' ? 'Подписывается лично в HR' : 'Электронная подпись'}
              {preview.signed ? ' · подписан' : ' · ожидает подписи'}
            </p>
            {/* Временная заглушка просмотра документа */}
            <div className="doc-preview">
              <div className="doc-page">
                <div className="doc-ph-title">{preview.title}</div>
                <div className="doc-ph-line" /><div className="doc-ph-line" />
                <div className="doc-ph-line short" /><div className="doc-ph-line" />
                <div className="doc-ph-line short" />
                <p className="muted doc-ph-note">Предпросмотр документа недоступен в демо.</p>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn-cancel" onClick={() => setPreview(null)}>Закрыть</button>
              {!preview.signed && preview.kind === 'electronic' && (
                <button type="button" className="btn-confirm" onClick={() => sign(preview.id)}>Подписать</button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// Вакансии руководителя: список своих открытых + форма открытия новой.
function ManagerVacancies({ department }: { department: string }) {
  const { me, teamList } = useData()
  const ledTeams = teamList.filter((t) => t.lead_id === me?.employee_id)
  const [vacs, setVacs] = useState<Vacancy[]>([])
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [headcount, setHeadcount] = useState(1)
  const [teamId, setTeamId] = useState<number | ''>(ledTeams[0]?.id ?? '')
  const [err, setErr] = useState<string | null>(null)
  const load = () => { apiGet<Vacancy[]>('/vacancies').then(setVacs).catch(() => {}) }
  useEffect(load, [])

  async function create() {
    if (!title.trim()) { setErr('Укажите должность'); return }
    try {
      await apiSend('/vacancies', 'POST', {
        title: title.trim(), department, headcount,
        team_id: teamId === '' ? null : Number(teamId),
      })
      setOpen(false); setTitle(''); setHeadcount(1); setErr(null); load()
    } catch (e) { setErr((e as Error).message) }
  }
  async function close(id: number) {
    try { await apiFetch(`/vacancies/${id}/close`, { method: 'POST' }); load() } catch { /* */ }
  }

  const openVacs = vacs.filter((v) => v.status === 'open')
  const needHire = openVacs.reduce((n, v) => n + v.headcount, 0)
  return (
    <>
      <div className="section-head">
        <h2 className="section-title">Мои вакансии{openVacs.length > 0 ? ` · ${openVacs.length}` : ''}</h2>
        <button onClick={() => setOpen(true)}>+ Открыть вакансию</button>
      </div>
      {openVacs.length === 0 ? <p className="muted">Открытых вакансий нет.</p> : (
        <>
          <p className="muted">Всего нужно нанять: <b>{needHire}</b></p>
          <ul className="plain-list card doc-list">
            {openVacs.map((v) => (
              <li key={v.id} className="approve-row">
                <span>🔓 <b>{v.title}</b> · нужно {v.headcount}
                  {v.team_name && <span className="muted"> · {v.team_name}</span>}</span>
                <button className="btn-ghost" onClick={() => close(v.id)}>Закрыть</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {open && (
        <div className="modal-overlay" onClick={() => setOpen(false)}>
          <div className="modal card" onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title">Открыть вакансию · {department}</h3>
            <label className="field">Должность
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="напр. Backend Engineer" />
            </label>
            <label className="field">Сколько человек нужно
              <input type="number" min={1} value={headcount}
                     onChange={(e) => setHeadcount(Math.max(1, Number(e.target.value) || 1))} />
            </label>
            {ledTeams.length > 0 && (
              <label className="field">Команда
                <select value={teamId} onChange={(e) => setTeamId(e.target.value === '' ? '' : Number(e.target.value))}>
                  <option value="">— отдел целиком —</option>
                  {ledTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
            )}
            {err && <p className="error">{err}</p>}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Отмена</button>
              <button type="button" onClick={create}>Открыть</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// Расписание на сегодня: событие на весь день (отпуск/больничный/отсутствие) слева + часы 9:00–20:00.
function DaySchedule({ meetings, allDay }: { meetings: Meeting[]; allDay?: string | null }) {
  const hours = Array.from({ length: 12 }, (_, i) => 9 + i)  // 9..20
  const byHour: Record<number, Meeting[]> = {}
  for (const m of meetings) {
    const h = Number(m.starts_at.slice(11, 13))
    ;(byHour[h] ||= []).push(m)
  }
  // Тип цельнодневного события — для цвета (совпадает с календарём).
  const allDayKind = !allDay ? null
    : allDay.startsWith('На больничном') ? 'sick'
    : allDay.startsWith('Отсутствует') ? 'absence'
    : 'vacation'
  return (
    <div className="day-sched card">
      <h3 className="card-title">Сегодня · расписание</h3>
      {allDay && allDayKind && (
        <div className={`sched-allday kind-${allDayKind}`}>{allDay}</div>
      )}
      <div className="sched-grid">
        {hours.map((h) => (
          <div className="sched-row" key={h}>
            <div className="sched-hour">{String(h).padStart(2, '0')}:00</div>
            <div className="sched-slot">
              {(byHour[h] || []).map((m) => (
                <div className="sched-ev" key={m.id}>
                  {m.starts_at.slice(11, 16)}–{m.ends_at.slice(11, 16)} · {m.title}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function PeoplePage() {
  const { me, employees, terminated, teams, loadTerminated } = useData()
  const nav = useNavigate()
  const isHR = me?.role === 'hr'
  const isManager = me?.role === 'manager'
  const [showTerm, setShowTerm] = useState(false)
  const list = showTerm ? terminated : employees
  async function toggle() {
    if (!showTerm && terminated.length === 0) await loadTerminated()
    setShowTerm((v) => !v)
  }
  return (
    <>
      <div className="section-head">
        <h2 className="section-title">{showTerm ? 'Бывшие сотрудники' : 'Сотрудники'}</h2>
        <span className="muted">{isManager ? 'Ваш отдел' : 'Все'} · {list.length}</span>
      </div>
      {isHR && (
        <div className="toolbar">
          {!showTerm && <button onClick={() => nav('/employees/new')}>+ Добавить сотрудника</button>}
          <button className="btn-ghost" onClick={toggle}>
            {showTerm ? 'Показать действующих' : 'Показать бывших сотрудников'}
          </button>
        </div>
      )}
      <PeopleTable employees={list} teams={teams} canManage={isHR}
        onEmployeeClick={(id) => nav(`/employees/${id}`)} onDeptClick={(d) => nav(deptPath(d))} />
    </>
  )
}

export function EmployeePage() {
  const { id } = useParams()
  const { me, employees, terminated, teams, options, reload } = useData()
  const nav = useNavigate()
  const isHR = me?.role === 'hr'
  const [detail, setDetail] = useState<Employee | null>(null)
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const loadDetail = () => apiGet<Employee>(`/employees/${id}`).then(setDetail).catch(() => {})
  useEffect(() => {
    loadDetail()
    apiGet<Meeting[]>(`/meetings/employee/${id}`).then(setMeetings).catch(() => setMeetings([]))
  }, [id])

  const emp = detail || [...employees, ...terminated].find((e) => e.id === Number(id))
  if (!emp) return <><BackBtn /><p className="muted">Сотрудник не найден.</p></>
  const back = () => { reload(); nav('/employees') }
  const todayISO = new Date().toISOString().slice(0, 10)
  const todays = meetings.filter((m) => m.starts_at.slice(0, 10) === todayISO)
  return (
    <>
      <BackBtn />
      <div className="profile-layout">
        <EmployeeCard employee={emp} canEdit={isHR} teamName={emp.team_id != null ? teams[emp.team_id] : undefined}
          options={options} onDeptClick={(d) => nav(deptPath(d))}
          onTeamClick={isHR ? (tid) => nav(`/org?team=${tid}`) : null}
          onManagerClick={isHR ? (mid) => nav(`/employees/${mid}`) : null}
          onSaved={() => { reload(); loadDetail() }} onDeleted={back} />
        <DaySchedule meetings={todays}
          allDay={emp.current_status && /^(В отпуске|На больничном|Отсутствует)/.test(emp.current_status) ? emp.current_status : null} />
      </div>
    </>
  )
}

export function CreateEmployeePage() {
  const { me, options, reload } = useData()
  const nav = useNavigate()
  if (me?.role !== 'hr') return <Navigate to="/profile" replace />
  return (
    <>
      <BackBtn />
      <EmployeeCard createMode canEdit options={options}
        onSaved={() => { reload(); nav('/employees') }} onBack={() => nav('/employees')} />
    </>
  )
}

export function DepartmentPage() {
  const { dept } = useParams()
  const { employees, teams, me } = useData()
  const nav = useNavigate()
  const list = employees.filter((e) => e.department === dept)
  return (
    <>
      <BackBtn />
      <div className="section-head">
        <h2 className="section-title">Отдел: {dept}</h2>
        <span className="muted">{list.length} сотрудников</span>
      </div>
      <PeopleTable employees={list} teams={teams} canManage={me?.role === 'hr'}
        onEmployeeClick={(id) => nav(`/employees/${id}`)} onDeptClick={null} />
    </>
  )
}

export function OrgPage() {
  const { me, employees, teamList, reload } = useData()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'dept' | 'project'>('dept')
  const [vacancies, setVacancies] = useState<Vacancy[]>([])
  const loadVacancies = () => apiGet<Vacancy[]>('/vacancies').then(setVacancies).catch(() => {})
  useEffect(() => { loadVacancies() }, [])
  if (me?.role !== 'hr') return <Navigate to="/profile" replace />
  const highlight = params.get('team') ? Number(params.get('team')) : null

  async function move(empId: number, field: 'department' | 'project', value: string) {
    const body = field === 'department' ? { department: value, team_id: null } : { [field]: value }
    try { await apiSend(`/employees/${empId}`, 'PATCH', body); reload() }
    catch { /* ignore */ }
  }
  async function assignTeam(empId: number, teamId: number) {
    const team = teamList.find((t) => t.id === teamId)
    try { await apiSend(`/employees/${empId}`, 'PATCH', { team_id: teamId, department: team?.department }); reload() }
    catch { /* ignore */ }
  }
  async function addTeam(department: string, name: string, leadId: number | null) {
    try { await apiSend('/teams', 'POST', { department, name, lead_id: leadId }); reload() }
    catch { /* ignore */ }
  }
  async function openVacancy(v: { title: string; department: string | null; team_id: number | null; project?: string | null; grade?: string | null; headcount: number }) {
    try { await apiSend('/vacancies', 'POST', v); loadVacancies() }
    catch { /* ignore */ }
  }
  async function closeVacancy(id: number) {
    try { await apiFetch(`/vacancies/${id}/close`, { method: 'POST' }); loadVacancies() }
    catch { /* ignore */ }
  }
  return (
    <OrgTree employees={employees} teamList={teamList} vacancies={vacancies} mode={mode} onModeChange={setMode}
      onEmployeeClick={(id) => nav(`/employees/${id}`)} onMove={move} onAssignTeam={assignTeam}
      onAddTeam={addTeam} onOpenVacancy={openVacancy} onCloseVacancy={closeVacancy}
      onGoRecruitment={() => nav('/recruitment')} highlightTeamId={highlight} />
  )
}

export function RecruitmentPage() {
  const { me } = useData()
  if (me?.role !== 'hr') return <Navigate to="/profile" replace />
  return <Recruitment />
}

export function VacationsPage() {
  return <Vacations />
}

export function ReviewsPage() {
  return <Placeholder title="Ревью сотрудников" text="Здесь появятся перформанс-ревью, цели и 1:1 встречи." />
}
