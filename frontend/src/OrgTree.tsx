import { useEffect, useState } from 'react'
import type { Employee, Team, Vacancy } from './types'
import { onProbation, probationEndStr } from './probation'
import { avatarColor } from './avatar'

// Значок «новый сотрудник на адаптации» (испытательный срок).
const NewBadge = ({ e }: { e: Employee }) =>
  onProbation(e)
    ? <span className="tw-new" title={`Новый сотрудник · адаптация до ${probationEndStr(e.hire_date!)}`}>🌱</span>
    : null

type Mode = 'dept' | 'project'

// Две буквы: первая имени + первая фамилии.
const initials = (name: string) =>
  name.split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase()

// Порядок грейдов для сортировки внутри роли.
const GRADE_ORDER = ['Intern', 'Junior', 'Middle', 'Senior', 'Lead', 'Principal', 'Staff', 'Executive']
const gradeRank = (g: string) => { const i = GRADE_ORDER.indexOf(g); return i < 0 ? 500 : i }
const NO_GRADE = 'Без грейда'
const GRADE_OPTIONS = ['Junior', 'Middle', 'Senior', 'Lead', 'Principal']
// Стадии вакансии — подпись и цвет (для отображения статуса в оргструктуре).
const VAC_STAGE: Record<string, { label: string; color: string }> = {
  request: { label: 'Заявка', color: '#9ca3af' },
  ceo_approved: { label: 'Одобрено CEO', color: '#3b82f6' },
  sourcing: { label: 'Поиск', color: '#8b5cf6' },
  interviewing: { label: 'Собеседования', color: '#f59e0b' },
  offer: { label: 'Оффер', color: '#10b981' },
  onboarding: { label: 'Оформление', color: '#14b8a6' },
}

interface Props {
  employees: Employee[]
  teamList: Team[]
  vacancies: Vacancy[]
  mode: Mode
  onModeChange: (m: Mode) => void
  onEmployeeClick: (id: number) => void
  onMove: (empId: number, field: 'department' | 'project', value: string) => void
  onAssignTeam: (empId: number, teamId: number) => void
  onAddTeam: (department: string, name: string, leadId: number | null) => void
  onOpenVacancy: (v: { title: string; department: string | null; team_id: number | null; project?: string | null; grade?: string | null; headcount: number }) => void
  onCloseVacancy: (id: number) => void
  onGoRecruitment: () => void
  highlightTeamId: number | null
}

function OrgTree({
  employees, teamList, vacancies, mode, onModeChange, onEmployeeClick,
  onMove, onAssignTeam, onAddTeam, onOpenVacancy, onCloseVacancy, onGoRecruitment, highlightTeamId,
}: Props) {
  // Свёрнутые узлы (ключи вида "dept:Eng" / "team:3"). По умолчанию всё раскрыто.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [teamModal, setTeamModal] = useState<string | null>(null)   // отдел, куда добавляем команду ('' = новый)
  const [vacModal, setVacModal] = useState<{ department: string | null; team_id: number | null; teamName?: string; project?: string; title?: string } | null>(null)

  useEffect(() => {
    if (highlightTeamId && mode === 'dept') {
      const el = document.getElementById(`team-${highlightTeamId}`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [highlightTeamId, mode])

  const toggle = (key: string) =>
    setCollapsed((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n })
  const isOpen = (key: string) => !collapsed.has(key)

  const membersOf = (teamId: number) => employees.filter((e) => e.team_id === teamId)
  const empById = (id: number) => employees.find((e) => e.id === id)
  const field: 'department' | 'project' = mode === 'project' ? 'project' : 'department'
  const openVacs = vacancies.filter((v) => v.status === 'open')

  // ── drag & drop ──
  const dragStart = (e: Employee) => (ev: React.DragEvent) =>
    ev.dataTransfer.setData('text/plain', String(e.id))
  const allowDrop = (ev: React.DragEvent) => { ev.preventDefault() }
  const dropDept = (value: string) => (ev: React.DragEvent) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = Number(ev.dataTransfer.getData('text/plain'))
    if (id) onMove(id, field, value)
  }
  const dropTeam = (teamId: number) => (ev: React.DragEvent) => {
    ev.preventDefault(); ev.stopPropagation()
    const id = Number(ev.dataTransfer.getData('text/plain'))
    if (id) onAssignTeam(id, teamId)
  }

  const Caret = ({ k }: { k: string }) => (
    <button className="tw-caret" onClick={() => toggle(k)} aria-label="свернуть/развернуть">
      {isOpen(k) ? '▾' : '▸'}
    </button>
  )

  const EmpLeaf = ({ e, lead, hidePos }: { e: Employee; lead?: boolean; hidePos?: boolean }) => (
    <li className="tw-li tw-leaf" draggable onDragStart={dragStart(e)}>
      <div className="tw-row">
        <span className="tw-ava" aria-hidden style={avatarColor(e.full_name)}>{initials(e.full_name)}</span>
        <button className="link-btn" onClick={() => onEmployeeClick(e.id)}>{e.full_name}</button>
        <NewBadge e={e} />
        {lead
          ? <span className="muted"> — {e.position} · лид</span>
          : !hidePos && <span className="muted"> — {e.position}</span>}
      </div>
    </li>
  )

  const VacLeaf = ({ v }: { v: Vacancy }) => {
    const st = VAC_STAGE[v.stage]
    return (
      <li className="tw-li tw-leaf">
        <div className="tw-row tw-vac">
          <span className="tw-vac-pos">○ Открытая позиция</span>
          {st && (
            <span className="tw-vac-stage" style={{ color: st.color }}>
              <span className="tw-vac-dot" style={{ background: st.color }} />{st.label}
            </span>
          )}
          <button className="tw-vac-close" title="Закрыть вакансию" onClick={() => onCloseVacancy(v.id)}>✕</button>
        </div>
      </li>
    )
  }

  // Сотрудники грейда — компактным списком через запятую (кликабельны, перетаскиваются).
  const NameList = ({ members }: { members: Employee[] }) => (
    <li className="tw-li tw-leaf tw-names">
      <div className="tw-row tw-namelist">
        {members.map((m, i) => (
          <span key={m.id}>
            <button className="link-btn" draggable onDragStart={dragStart(m)}
                    onClick={() => onEmployeeClick(m.id)}>{m.full_name}</button>
            <NewBadge e={m} />
            {i < members.length - 1 ? ', ' : ''}
          </span>
        ))}
      </div>
    </li>
  )

  // Узел роли: роль → грейды → сотрудники + вакансии роли + «+ {роль}».
  // Используется и в отделах, и в проектах (vacTarget задаёт привязку создаваемой вакансии).
  type VacTarget = { department: string | null; team_id: number | null; teamName?: string; project?: string }
  const RoleNode = ({ role, members, roleVacs, keyPrefix, vacTarget }:
    { role: string; members: Employee[]; roleVacs: Vacancy[]; keyPrefix: string; vacTarget: VacTarget }) => {
    const rk = `role:${keyPrefix}:${role}`
    // Грейды собираем из сотрудников И из вакансий (у вакансии может быть грейд без людей).
    const gradeMap = new Map<string, Employee[]>()
    for (const m of members) {
      const g = m.grade || NO_GRADE
      if (!gradeMap.has(g)) gradeMap.set(g, [])
      gradeMap.get(g)!.push(m)
    }
    const vacByGrade = new Map<string, Vacancy[]>()
    const vacsNoGrade: Vacancy[] = []
    for (const v of roleVacs) {
      if (v.grade) {
        if (!gradeMap.has(v.grade)) gradeMap.set(v.grade, [])
        if (!vacByGrade.has(v.grade)) vacByGrade.set(v.grade, [])
        vacByGrade.get(v.grade)!.push(v)
      } else vacsNoGrade.push(v)
    }
    const gradeGroups = [...gradeMap.entries()]
      .sort((a, b) => gradeRank(a[0]) - gradeRank(b[0]) || a[0].localeCompare(b[0]))
    return (
      <li className="tw-li tw-node" key={role}>
        <div className="tw-row tw-grp tw-role">
          <Caret k={rk} /><span className="tw-role-name">{role}</span>
          <span className="muted"> · {members.length}</span>
        </div>
        {isOpen(rk) && (
          <ul className="tree">
            {gradeGroups.map(([grade, gmembers]) => {
              const gk = `grade:${keyPrefix}:${role}:${grade}`
              const gradeVacs = vacByGrade.get(grade) || []
              return (
                <li className="tw-li tw-node" key={grade}>
                  <div className="tw-row tw-grp tw-grade">
                    <Caret k={gk} /><span className="tw-grade-name">{grade}</span>
                    <span className="muted"> · {gmembers.length}</span>
                  </div>
                  {isOpen(gk) && (
                    <ul className="tree">
                      {gmembers.length > 0 && <NameList members={gmembers} />}
                      {gradeVacs.map((v) => <VacLeaf key={v.id} v={v} />)}
                    </ul>
                  )}
                </li>
              )
            })}
            {vacsNoGrade.map((v) => <VacLeaf key={v.id} v={v} />)}
            <li className="tw-li tw-leaf">
              <button className="tw-add" onClick={() => setVacModal({ ...vacTarget, title: role })}>+ {role}</button>
            </li>
          </ul>
        )}
      </li>
    )
  }

  // Группировка сотрудников (+ вакансий на новые роли) по роли (должности).
  const buildRoleMap = (members: Employee[], vacs: Vacancy[]) => {
    const roleMap = new Map<string, Employee[]>()
    for (const m of members) {
      if (!roleMap.has(m.position)) roleMap.set(m.position, [])
      roleMap.get(m.position)!.push(m)
    }
    for (const v of vacs) if (!roleMap.has(v.title)) roleMap.set(v.title, [])
    return roleMap
  }

  // ── построение дерева ──
  let tree: React.ReactNode
  if (mode === 'project') {
    const byProject: Record<string, Employee[]> = {}
    for (const e of employees) (byProject[e.project || 'Без проекта'] ||= []).push(e)
    // Проекты, которые есть только в вакансиях, тоже показываем.
    for (const v of openVacs) if (v.project && !(v.project in byProject)) byProject[v.project] = []
    tree = (
      <ul className="tree">
        {Object.entries(byProject).map(([name, list]) => {
          const pk = `proj:${name}`
          const noProj = name === 'Без проекта'
          const projVacs = noProj ? [] : openVacs.filter((v) => v.project === name)
          const roleMap = buildRoleMap(list, projVacs)
          return (
            <li className="tw-li tw-node" key={name}>
              <div className="tw-row tw-grp tw-dept" onDrop={dropDept(noProj ? '' : name)} onDragOver={allowDrop}>
                <Caret k={pk} /><b>{name}</b><span className="muted"> · {list.length}</span>
              </div>
              {isOpen(pk) && (
                <ul className="tree">
                  {[...roleMap.entries()].map(([role, rlist]) => (
                    <RoleNode key={role} role={role} members={rlist}
                      roleVacs={projVacs.filter((v) => v.title === role)} keyPrefix={`p:${name}`}
                      vacTarget={{ department: null, team_id: null, project: noProj ? undefined : name }} />
                  ))}
                  {!noProj && (
                    <li className="tw-li tw-leaf">
                      <button className="tw-add tw-add-role" onClick={() =>
                        setVacModal({ department: null, team_id: null, project: name })}>
                        + новая роль
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    )
  } else {
    const noTeam = employees.filter((e) => !e.team_id)
    const byDept: Record<string, Team[]> = {}
    for (const t of teamList) (byDept[t.department] ||= []).push(t)
    tree = (
      <ul className="tree">
        {noTeam.map((ceo) => (
          <li className="tw-li tw-leaf tw-ceo" key={ceo.id}>
            <div className="tw-row">
              <span className="tw-ava tw-ava-ceo" aria-hidden>{initials(ceo.full_name)}</span>
              <button className="link-btn" onClick={() => onEmployeeClick(ceo.id)}>{ceo.full_name}</button>
              <span className="muted"> — {ceo.position}</span>
            </div>
          </li>
        ))}
        {Object.entries(byDept).map(([dept, ts]) => {
          const dk = `dept:${dept}`
          const count = ts.reduce((n, t) => n + membersOf(t.id).length, 0)
          const deptVacs = openVacs.filter((v) => v.department === dept && v.team_id == null)
          return (
            <li className="tw-li tw-node" key={dept}>
              <div className="tw-row tw-grp tw-dept" onDrop={dropDept(dept)} onDragOver={allowDrop}>
                <Caret k={dk} /><b>{dept}</b><span className="muted"> · {count}</span>
                <span className="tw-actions">
                  <button className="link-btn" onClick={() => setTeamModal(dept)}>+ команда</button>
                  <button className="link-btn" onClick={() => setVacModal({ department: dept, team_id: null })}>+ вакансия</button>
                </span>
              </div>
              {isOpen(dk) && (
                <ul className="tree">
                  {deptVacs.map((v) => <VacLeaf key={v.id} v={v} />)}
                  {ts.map((t) => {
                    const tk = `team:${t.id}`
                    const members = membersOf(t.id)
                    const lead = t.lead_id ? empById(t.lead_id) : null
                    const nonLead = members.filter((m) => m.id !== t.lead_id)
                    const teamVacs = openVacs.filter((v) => v.team_id === t.id)
                    const roleMap = buildRoleMap(nonLead, teamVacs)
                    return (
                      <li className={'tw-li tw-node' + (highlightTeamId === t.id ? ' tw-highlight' : '')}
                          id={`team-${t.id}`} key={t.id}>
                        <div className="tw-row tw-grp tw-team" onDrop={dropTeam(t.id)} onDragOver={allowDrop}>
                          <Caret k={tk} />{t.name}<span className="muted"> · {members.length}</span>
                        </div>
                        {isOpen(tk) && (
                          <ul className="tree">
                            {/* Лид */}
                            {lead
                              ? <EmpLeaf e={lead} lead />
                              : <li className="tw-li tw-leaf"><div className="tw-row muted">Лид не назначен</div></li>}
                            {/* Роль → грейд → сотрудники */}
                            {[...roleMap.entries()].map(([role, list]) => (
                              <RoleNode key={role} role={role} members={list}
                                roleVacs={teamVacs.filter((v) => v.title === role)} keyPrefix={`${t.id}`}
                                vacTarget={{ department: dept, team_id: t.id, teamName: t.name }} />
                            ))}
                            {/* + после всех ролей — завести новую роль */}
                            <li className="tw-li tw-leaf">
                              <button className="tw-add tw-add-role" onClick={() =>
                                setVacModal({ department: dept, team_id: t.id, teamName: t.name })}>
                                + новая роль
                              </button>
                            </li>
                          </ul>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    )
  }

  // ── статистика ──
  const active = employees.length
  const deptSet = new Set([...teamList.map((t) => t.department), ...employees.map((e) => e.department)])
  const needHire = openVacs.reduce((n, v) => n + v.headcount, 0)
  const noLead = teamList.filter((t) => !t.lead_id).length

  return (
    <div className="org-tree">
      <div className="section-head">
        <h2 className="section-title">Оргструктура</h2>
        <div className="toolbar">
          <button className={mode === 'dept' ? 'seg active' : 'seg'} onClick={() => onModeChange('dept')}>По отделам</button>
          <button className={mode === 'project' ? 'seg active' : 'seg'} onClick={() => onModeChange('project')}>По проектам</button>
        </div>
      </div>

      <div className="stat-cards">
        <div className="stat card"><div className="stat-num">{active}</div><div className="stat-lbl">сотрудников</div></div>
        <div className="stat card"><div className="stat-num">{deptSet.size}</div><div className="stat-lbl">отделов</div></div>
        <div className="stat card"><div className="stat-num">{teamList.length}</div><div className="stat-lbl">команд</div></div>
        <button className="stat card clickable" onClick={onGoRecruitment}><div className="stat-num">{openVacs.length}</div><div className="stat-lbl">открытых вакансий →</div></button>
        <button className={'stat card clickable' + (needHire > 0 ? ' warn' : '')} onClick={onGoRecruitment}><div className="stat-num">{needHire}</div><div className="stat-lbl">нужно нанять →</div></button>
        <div className={'stat card' + (noLead > 0 ? ' danger' : '')}><div className="stat-num">{noLead}</div><div className="stat-lbl">команд без лида</div></div>
      </div>

      <p className="muted">
        Перетащите сотрудника на отдел или команду, чтобы переместить
        {mode === 'project' ? ' (в режиме проектов — на проект)' : ''}. Каретки сворачивают ветки.
        {mode === 'dept' && <button className="link-btn" onClick={() => setTeamModal('')}> · + новый отдел/команда</button>}
      </p>

      {tree}

      {teamModal !== null && (
        <AddTeamModal initialDept={teamModal} departments={[...deptSet]} employees={employees}
          onClose={() => setTeamModal(null)}
          onSubmit={(dept, name, leadId) => { onAddTeam(dept, name, leadId); setTeamModal(null) }} />
      )}
      {vacModal && (
        <OpenVacancyModal target={vacModal}
          onClose={() => setVacModal(null)}
          onSubmit={(title, headcount, grade) => {
            onOpenVacancy({ title, department: vacModal.department, team_id: vacModal.team_id,
                            project: vacModal.project ?? null, grade, headcount })
            setVacModal(null)
          }} />
      )}
    </div>
  )
}

function AddTeamModal({ initialDept, departments, employees, onClose, onSubmit }: {
  initialDept: string; departments: string[]; employees: Employee[]
  onClose: () => void; onSubmit: (dept: string, name: string, leadId: number | null) => void
}) {
  const [dept, setDept] = useState(initialDept)
  const [name, setName] = useState('')
  const [leadId, setLeadId] = useState<number | ''>('')
  const [err, setErr] = useState<string | null>(null)
  function submit() {
    if (!dept.trim()) return setErr('Укажите отдел')
    if (!name.trim()) return setErr('Укажите название команды')
    onSubmit(dept.trim(), name.trim(), leadId === '' ? null : Number(leadId))
  }
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()}>
        <h3 className="card-title">Новый отдел / команда</h3>
        <label className="field">Отдел
          <input list="dept-list" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="напр. Engineering" />
          <datalist id="dept-list">{departments.map((d) => <option key={d} value={d} />)}</datalist>
        </label>
        <label className="field">Название команды
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="напр. Mobile" />
        </label>
        <label className="field">Лид (необязательно)
          <select value={leadId} onChange={(e) => setLeadId(e.target.value === '' ? '' : Number(e.target.value))}>
            <option value="">— без лида —</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
        </label>
        {err && <p className="error">{err}</p>}
        <div className="modal-actions">
          <button type="button" className="btn-cancel" onClick={onClose}>Отмена</button>
          <button type="button" className="btn-confirm" onClick={submit}>Создать</button>
        </div>
      </div>
    </div>
  )
}

function OpenVacancyModal({ target, onClose, onSubmit }: {
  target: { department: string | null; team_id: number | null; teamName?: string; project?: string; title?: string }
  onClose: () => void; onSubmit: (title: string, headcount: number, grade: string | null) => void
}) {
  const [title, setTitle] = useState(target.title ?? '')
  const [grade, setGrade] = useState('')
  const [headcount, setHeadcount] = useState(1)
  const [err, setErr] = useState<string | null>(null)
  const scope = target.project
    ? `Проект: ${target.project}`
    : `${target.department ?? ''}${target.teamName ? ` · ${target.teamName}` : ''}`
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()}>
        <h3 className="card-title">{target.title ? `Нанять: ${target.title}` : 'Новая роль'}</h3>
        <p className="muted">{scope}</p>
        <label className="field">Должность
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="напр. Backend Engineer" />
        </label>
        <label className="field">Грейд
          <select value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">— не указан —</option>
            {GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label className="field">Сколько человек нужно
          <input type="number" min={1} value={headcount}
                 onChange={(e) => setHeadcount(Math.max(1, Number(e.target.value) || 1))} />
        </label>
        {err && <p className="error">{err}</p>}
        <div className="modal-actions">
          <button type="button" className="btn-cancel" onClick={onClose}>Отмена</button>
          <button type="button" className="btn-confirm"
                  onClick={() => title.trim() ? onSubmit(title.trim(), headcount, grade || null) : setErr('Укажите должность')}>
            Открыть вакансию
          </button>
        </div>
      </div>
    </div>
  )
}

export default OrgTree
