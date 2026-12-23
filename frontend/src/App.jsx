import { useState, useEffect } from 'react'
import './App.css'
import Login from './Login'
import Recruitment from './Recruitment'
import EmployeeCard, { formatMoney } from './EmployeeCard'
import ChangePassword from './ChangePassword'
import { apiFetch, getToken, clearToken } from './api'

const ROLE_LABEL = { hr: 'HR', manager: 'Руководитель', employee: 'Сотрудник' }
const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort()

function App() {
  const [authed, setAuthed] = useState(!!getToken())
  const [me, setMe] = useState(null)
  const [view, setView] = useState('profile')  // profile|people|org|recruitment|department|employee|create
  const [employees, setEmployees] = useState([])
  const [terminated, setTerminated] = useState([])
  const [showTerminated, setShowTerminated] = useState(false)
  const [teamList, setTeamList] = useState([])
  const [teams, setTeams] = useState({})
  const [selectedDept, setSelectedDept] = useState(null)
  const [selectedEmpId, setSelectedEmpId] = useState(null)
  const [orgMode, setOrgMode] = useState('dept')  // dept | project
  const [highlightTeam, setHighlightTeam] = useState(null)
  const [changingPassword, setChangingPassword] = useState(false)
  const [error, setError] = useState(null)

  const isHR = me?.role === 'hr'
  const isManager = me?.role === 'manager'
  const isEmployee = me?.role === 'employee'
  const ownEmployee = employees.find((e) => e.id === me?.employee_id)

  // В дропдаун руководителя — только лиды команд и сотрудники без команды (CEO).
  const leadIds = new Set(teamList.map((t) => t.lead_id).filter(Boolean))
  const options = {
    departments: uniq([...teamList.map((t) => t.department), ...employees.map((e) => e.department)]),
    positions: uniq(employees.map((e) => e.position)),
    projects: uniq(employees.map((e) => e.project)),
    teams: teamList,
    managers: employees
      .filter((e) => leadIds.has(e.id) || !e.team_id)
      .map((e) => ({ id: e.id, full_name: e.full_name })),
  }

  async function loadData() {
    try {
      const meRes = await apiFetch('/auth/me'); setMe(await meRes.json())
      const empRes = await apiFetch('/employees'); setEmployees(await empRes.json())
      try {
        const tRes = await apiFetch('/teams')
        if (tRes.ok) {
          const list = await tRes.json(); setTeamList(list)
          const map = {}; for (const t of list) map[t.id] = t.name; setTeams(map)
        }
      } catch { /* нет доступа к командам */ }
      setError(null)
    } catch (e) { e.message === 'UNAUTHORIZED' ? handleLogout() : setError(e.message) }
  }

  async function loadTerminated() {
    const res = await apiFetch('/employees?status=terminated')
    if (res.ok) setTerminated(await res.json())
  }

  useEffect(() => { if (authed) loadData() }, [authed])

  function handleLogout() {
    clearToken(); setAuthed(false); setMe(null); setEmployees([]); setView('profile')
  }
  function goTab(v) { setView(v); setSelectedDept(null); setSelectedEmpId(null) }
  function openDept(dept) { setSelectedDept(dept); setView('department') }
  function openEmployee(id) { setSelectedEmpId(id); setView('employee') }
  function openTeam(teamId) { setOrgMode('dept'); setHighlightTeam(teamId); setView('org') }

  async function toggleTerminated() {
    const next = !showTerminated
    if (next && terminated.length === 0) await loadTerminated()
    setShowTerminated(next)
  }

  // Перемещение сотрудника (drag-and-drop) — меняет отдел или проект.
  async function moveEmployee(empId, field, value) {
    const body = field === 'department' ? { department: value, team_id: null } : { [field]: value }
    try {
      const res = await apiFetch(`/employees/${empId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error('Не удалось переместить')
      loadData()
    } catch (e) { setError(e.message) }
  }

  function afterSave() { loadData(); if (showTerminated) loadTerminated(); goTab('people') }
  function afterDelete() { loadData(); goTab('people') }

  if (!authed) return <Login onLogin={() => setAuthed(true)} />

  // Временный пароль — принудительная смена перед доступом к приложению.
  if (me?.must_change_password) return <ChangePassword forced onDone={loadData} />

  const selectedEmp = [...employees, ...terminated].find((e) => e.id === selectedEmpId)
  const tablePeople = showTerminated ? terminated : employees

  return (
    <div className="container">
      <header className="topbar">
        <div className="brand">Mini HRM</div>
        <div className="userbox">
          {me && (
            <span className="whoami">{me.email}
              <span className={`role-chip ${me.role}`}>{ROLE_LABEL[me.role] || me.role}</span>
            </span>
          )}
          <button className="btn-ghost" onClick={() => setChangingPassword(true)}>Сменить пароль</button>
          <button className="btn-ghost" onClick={handleLogout}>Выйти</button>
        </div>
      </header>

      {changingPassword && (
        <div className="modal-overlay" onClick={() => setChangingPassword(false)}>
          <div className="modal card" onClick={(e) => e.stopPropagation()}>
            <ChangePassword onDone={() => { setChangingPassword(false); loadData() }}
                            onCancel={() => setChangingPassword(false)} />
          </div>
        </div>
      )}

      {(isHR || isManager) && (
        <nav className="tabs">
          <button className={view === 'profile' ? 'tab active' : 'tab'} onClick={() => goTab('profile')}>Моя карточка</button>
          <button className={['people', 'department', 'employee', 'create'].includes(view) ? 'tab active' : 'tab'} onClick={() => goTab('people')}>Сотрудники</button>
          {isHR && <button className={view === 'org' ? 'tab active' : 'tab'} onClick={() => goTab('org')}>Оргструктура</button>}
          {isHR && <button className={view === 'recruitment' ? 'tab active' : 'tab'} onClick={() => goTab('recruitment')}>Найм</button>}
          <button className={view === 'vacations' ? 'tab active' : 'tab'} onClick={() => goTab('vacations')}>Отпуска</button>
          <button className={view === 'reviews' ? 'tab active' : 'tab'} onClick={() => goTab('reviews')}>Ревью</button>
        </nav>
      )}

      {error && <p className="error">{error}</p>}

      {view === 'vacations' ? (
        <Placeholder title="Отпуска"
          text="Здесь появятся заявки на отпуска и больничные с согласованием руководителем." />
      ) : view === 'reviews' ? (
        <Placeholder title="Ревью сотрудников"
          text="Здесь появятся перформанс-ревью, цели и 1:1 встречи." />
      ) : isHR && view === 'recruitment' ? (
        <Recruitment />
      ) : isHR && view === 'org' ? (
        <OrgTree employees={employees} teamList={teamList} mode={orgMode}
                 onModeChange={setOrgMode} onEmployeeClick={openEmployee} onMove={moveEmployee}
                 highlightTeamId={highlightTeam} />
      ) : view === 'create' ? (
        <>
          <button className="btn-ghost back" onClick={() => goTab('people')}>← Назад</button>
          <EmployeeCard createMode canEdit options={options}
                        onSaved={afterSave} onBack={() => goTab('people')} />
        </>
      ) : view === 'employee' && selectedEmp ? (
        <>
          <button className="btn-ghost back" onClick={() => goTab('people')}>← Назад</button>
          <EmployeeCard employee={selectedEmp} canEdit={isHR} teamName={teams[selectedEmp.team_id]}
                        options={options} onDeptClick={openDept}
                        onTeamClick={isHR ? openTeam : null} onManagerClick={isHR ? openEmployee : null}
                        onSaved={afterSave} onDeleted={afterDelete} />
        </>
      ) : view === 'department' && selectedDept ? (
        <DepartmentView dept={selectedDept}
                        employees={employees.filter((e) => e.department === selectedDept)}
                        teams={teams} canManage={isHR} onBack={() => goTab('people')}
                        onEmployeeClick={openEmployee} />
      ) : isEmployee || view === 'profile' ? (
        <PersonalView employee={ownEmployee} teams={teams} options={options}
          teamMembers={isManager && ownEmployee
            ? employees.filter((e) => e.team_id === ownEmployee.team_id && e.id !== ownEmployee.id) : []}
          canEdit={isHR} onEmployeeClick={openEmployee} onDeptClick={(isHR || isManager) ? openDept : null}
          onTeamClick={isHR ? openTeam : null} onManagerClick={isHR ? openEmployee : null}
          onSaved={() => loadData()} />
      ) : (
        <PeopleView
          employees={tablePeople} teams={teams} canManage={isHR}
          showTerminated={showTerminated} onToggleTerminated={toggleTerminated}
          onAdd={() => setView('create')} onEmployeeClick={openEmployee} onDeptClick={openDept}
          isManager={isManager} />
      )}
    </div>
  )
}

function PersonalView({ employee, teams, teamMembers, canEdit, options, onEmployeeClick, onDeptClick,
                       onTeamClick, onManagerClick, onSaved }) {
  if (!employee) return <p className="muted">Личная карточка недоступна (нет привязки к сотруднику).</p>
  return (
    <>
      <h2 className="section-title">Моя карточка</h2>
      <EmployeeCard employee={employee} canEdit={canEdit} teamName={teams[employee.team_id]}
                    options={options} onDeptClick={onDeptClick}
                    onTeamClick={onTeamClick} onManagerClick={onManagerClick} onSaved={onSaved} />
      {teamMembers.length > 0 && (
        <>
          <h2 className="section-title">Моя команда · {teamMembers.length}</h2>
          <NameList employees={teamMembers} onEmployeeClick={onEmployeeClick} />
        </>
      )}
    </>
  )
}

function DepartmentView({ dept, employees, teams, canManage, onBack, onEmployeeClick }) {
  return (
    <>
      <button className="btn-ghost back" onClick={onBack}>← Назад</button>
      <div className="section-head">
        <h2 className="section-title">Отдел: {dept}</h2>
        <span className="muted">{employees.length} сотрудников</span>
      </div>
      <PeopleTable employees={employees} teams={teams} canManage={canManage}
                   onEmployeeClick={onEmployeeClick} onDeptClick={null} />
    </>
  )
}

function PeopleView({ employees, teams, canManage, showTerminated, onToggleTerminated, onAdd,
                     onEmployeeClick, onDeptClick, isManager }) {
  return (
    <>
      <div className="section-head">
        <h2 className="section-title">{showTerminated ? 'Бывшие сотрудники' : 'Сотрудники'}</h2>
        <span className="muted">{isManager ? 'Ваш отдел' : 'Все'} · {employees.length}</span>
      </div>
      {canManage && (
        <div className="toolbar">
          {!showTerminated && <button onClick={onAdd}>+ Добавить сотрудника</button>}
          <button className="btn-ghost" onClick={onToggleTerminated}>
            {showTerminated ? 'Показать действующих' : 'Показать бывших сотрудников'}
          </button>
        </div>
      )}
      <PeopleTable employees={employees} teams={teams} canManage={canManage}
                   onEmployeeClick={onEmployeeClick} onDeptClick={onDeptClick} />
    </>
  )
}

function PeopleTable({ employees, teams, canManage, onEmployeeClick, onDeptClick }) {
  const [revealAll, setRevealAll] = useState(false)
  const [revealed, setRevealed] = useState(() => new Set())
  const toggle = (id) => setRevealed((prev) => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })

  function salaryCell(emp) {
    if (emp.salary == null) return '—'
    if (revealAll) return formatMoney(emp.salary)
    const shown = revealed.has(emp.id)
    return (
      <button className="link-btn" onClick={() => toggle(emp.id)}>
        {shown ? formatMoney(emp.salary) : '*** показать'}
      </button>
    )
  }

  return (
    <>
      {canManage && (
        <div className="toolbar">
          <button className="btn-ghost" onClick={() => setRevealAll((v) => !v)}>
            {revealAll ? 'Скрыть зарплаты' : 'Показать зарплаты'}
          </button>
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th><th>ФИО</th><th>Должность</th><th>Отдел</th>
              <th>Команда</th><th>Проект</th><th>Грейд</th>
              {canManage && <th>Зарплата</th>}
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => (
              <tr key={emp.id}>
                <td className="muted">{emp.id}</td>
                <td><button className="link-btn" onClick={() => onEmployeeClick(emp.id)}>{emp.full_name}</button></td>
                <td>{emp.position}</td>
                <td>{onDeptClick
                  ? <button className="link-btn" onClick={() => onDeptClick(emp.department)}>{emp.department}</button>
                  : emp.department}</td>
                <td>{teams[emp.team_id] || '—'}</td>
                <td>{emp.project || '—'}</td>
                <td>{emp.grade || '—'}</td>
                {canManage && <td>{salaryCell(emp)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {employees.length === 0 && <p className="muted">Нет сотрудников для показа.</p>}
    </>
  )
}

function Placeholder({ title, text }) {
  return (
    <div className="placeholder card">
      <h2 className="section-title">{title}</h2>
      <p className="muted">{text}</p>
      <span className="role-chip">В разработке</span>
    </div>
  )
}

function NameList({ employees, onEmployeeClick }) {
  return (
    <ul className="name-list">
      {employees.map((e) => (
        <li key={e.id}>
          <button className="link-btn" onClick={() => onEmployeeClick(e.id)}>{e.full_name}</button>
          <span className="muted"> — {e.position}</span>
        </li>
      ))}
    </ul>
  )
}

// Оргструктура с двумя режимами и drag-and-drop (перенос между группами).
function OrgTree({ employees, teamList, mode, onModeChange, onEmployeeClick, onMove, highlightTeamId }) {
  useEffect(() => {
    if (highlightTeamId && mode === 'dept') {
      const el = document.getElementById(`team-${highlightTeamId}`)
      if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
    }
  }, [highlightTeamId, mode])

  const membersOf = (teamId) => employees.filter((e) => e.team_id === teamId)
  const empById = (id) => employees.find((e) => e.id === id)
  const field = mode === 'project' ? 'project' : 'department'

  const onDrop = (value) => (ev) => {
    ev.preventDefault()
    const id = Number(ev.dataTransfer.getData('text/plain'))
    if (id) onMove(id, field, value)
  }
  const allowDrop = (ev) => ev.preventDefault()
  const EmpItem = ({ e, extra }) => (
    <li draggable onDragStart={(ev) => ev.dataTransfer.setData('text/plain', String(e.id))}>
      <button className="link-btn" onClick={() => onEmployeeClick(e.id)}>{e.full_name}</button>
      <span className="muted"> — {e.position}{extra}</span>
    </li>
  )

  let groups
  if (mode === 'project') {
    const byProject = {}
    for (const e of employees) (byProject[e.project || 'Без проекта'] ||= []).push(e)
    groups = Object.entries(byProject).map(([name, list]) => (
      <details className="org-dept card" open key={name} onDrop={onDrop(name === 'Без проекта' ? '' : name)} onDragOver={allowDrop}>
        <summary><b>{name}</b> <span className="muted">· {list.length}</span></summary>
        <ul className="name-list">{list.map((e) => <EmpItem key={e.id} e={e} />)}</ul>
      </details>
    ))
  } else {
    const noTeam = employees.filter((e) => !e.team_id)
    const byDept = {}
    for (const t of teamList) (byDept[t.department] ||= []).push(t)
    groups = (
      <>
        {noTeam.map((ceo) => (
          <div className="org-ceo" key={ceo.id}>
            <button className="link-btn" onClick={() => onEmployeeClick(ceo.id)}>{ceo.full_name}</button>
            <span className="muted"> — {ceo.position}</span>
          </div>
        ))}
        {Object.entries(byDept).map(([dept, ts]) => {
          const count = ts.reduce((n, t) => n + membersOf(t.id).length, 0)
          return (
            <details className="org-dept card" open key={dept} onDrop={onDrop(dept)} onDragOver={allowDrop}>
              <summary><b>{dept}</b> <span className="muted">· {count}</span></summary>
              {ts.map((t) => {
                const members = membersOf(t.id)
                const lead = t.lead_id ? empById(t.lead_id) : null
                return (
                  <details className={highlightTeamId === t.id ? 'org-team highlight' : 'org-team'}
                           id={`team-${t.id}`} open key={t.id}>
                    <summary>{t.name}{lead && <span className="muted"> · лид: {lead.full_name}</span>}<span className="muted"> · {members.length}</span></summary>
                    <ul className="name-list">
                      {members.map((m) => <EmpItem key={m.id} e={m} extra={m.id === t.lead_id ? ' (лид)' : ''} />)}
                    </ul>
                  </details>
                )
              })}
            </details>
          )
        })}
      </>
    )
  }

  return (
    <div className="org-tree">
      <div className="section-head">
        <h2 className="section-title">Оргструктура</h2>
        <div className="toolbar">
          <button className={mode === 'dept' ? 'seg active' : 'seg'} onClick={() => onModeChange('dept')}>По отделам</button>
          <button className={mode === 'project' ? 'seg active' : 'seg'} onClick={() => onModeChange('project')}>По проектам</button>
        </div>
      </div>
      <p className="muted">Перетащите сотрудника в другую группу, чтобы сменить {mode === 'project' ? 'проект' : 'отдел'}.</p>
      {groups}
    </div>
  )
}

export default App
