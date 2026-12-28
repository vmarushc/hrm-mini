import { useState, useEffect } from 'react'
import { useNavigate, useParams, useSearchParams, Navigate } from 'react-router-dom'
import { useData } from './DataContext'
import { apiSend, apiGet, apiFetch } from './api'
import type { Meeting, Employee, Document } from './types'
import EmployeeCard from './EmployeeCard'
import PeopleTable from './PeopleTable'
import NameList from './NameList'
import OrgTree from './OrgTree'
import Recruitment from './Recruitment'
import Vacations from './Vacations'
import Placeholder from './Placeholder'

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
        <DaySchedule meetings={todays} onVacation={own.current_status?.startsWith('В отпуске') || false} />
      </div>
      <MyDocuments />
      {teamMembers.length > 0 && (
        <>
          <h2 className="section-title">Моя команда · {teamMembers.length}</h2>
          <NameList employees={teamMembers} onEmployeeClick={(id) => nav(`/employees/${id}`)} />
        </>
      )}
    </>
  )
}

// Документы сотрудника на подпись.
function MyDocuments() {
  const [docs, setDocs] = useState<Document[]>([])
  const load = () => { apiGet<Document[]>('/documents/my').then(setDocs).catch(() => {}) }
  useEffect(load, [])
  async function sign(id: number) {
    try { await apiFetch(`/documents/${id}/sign`, { method: 'POST' }); load() } catch { /* */ }
  }
  if (docs.length === 0) return null
  const pending = docs.filter((d) => !d.signed).length
  return (
    <>
      <h2 className="section-title">Документы на подпись{pending > 0 ? ` · ${pending}` : ''}</h2>
      <ul className="plain-list card doc-list">
        {docs.map((d) => (
          <li key={d.id} className="approve-row">
            <span>{d.signed ? '✅' : '📄'} {d.title} ·{' '}
              <span className="muted">{d.kind === 'office' ? 'лично в HR' : 'эл. подпись'}</span></span>
            {!d.signed && (d.kind === 'electronic'
              ? <button onClick={() => sign(d.id)}>Подписать</button>
              : <span className="muted">зайти в HR</span>)}
          </li>
        ))}
      </ul>
    </>
  )
}

// Расписание на сегодня: событие «Отпуск» на весь день или часы 9:00–20:00 со встречами.
function DaySchedule({ meetings, onVacation }: { meetings: Meeting[]; onVacation?: boolean }) {
  const hours = Array.from({ length: 12 }, (_, i) => 9 + i)  // 9..20
  const byHour: Record<number, Meeting[]> = {}
  for (const m of meetings) {
    const h = Number(m.starts_at.slice(11, 13))
    ;(byHour[h] ||= []).push(m)
  }
  return (
    <div className="day-sched card">
      <h3 className="card-title">Сегодня · расписание</h3>
      {onVacation && <div className="sched-allday">🌴 Отпуск — весь день</div>}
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
        <DaySchedule meetings={todays} onVacation={emp.current_status?.startsWith('В отпуске') || false} />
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
  if (me?.role !== 'hr') return <Navigate to="/profile" replace />
  const highlight = params.get('team') ? Number(params.get('team')) : null

  async function move(empId: number, field: 'department' | 'project', value: string) {
    const body = field === 'department' ? { department: value, team_id: null } : { [field]: value }
    try { await apiSend(`/employees/${empId}`, 'PATCH', body); reload() }
    catch { /* ignore */ }
  }
  return (
    <OrgTree employees={employees} teamList={teamList} mode={mode} onModeChange={setMode}
      onEmployeeClick={(id) => nav(`/employees/${id}`)} onMove={move} highlightTeamId={highlight} />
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
