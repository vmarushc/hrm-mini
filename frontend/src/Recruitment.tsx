import { useState, useEffect } from 'react'
import { apiFetch, apiSend, apiGet } from './api'
import { useData } from './DataContext'
import type { Vacancy, Candidate, VacancyStage } from './types'

const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected']
const STAGE_LABEL: Record<string, string> = {
  applied: 'Отклик', screening: 'Скрининг', interview: 'Интервью',
  offer: 'Оффер', hired: 'Нанят', rejected: 'Отказ',
}

// Воронка вакансий (канбан): стадии по порядку + акцентный цвет (в стиле Notion).
const VAC_STAGES: { key: VacancyStage; title: string; color: string }[] = [
  { key: 'request', title: 'Заявка на вакансию', color: '#9ca3af' },
  { key: 'ceo_approved', title: 'Одобрено CEO', color: '#3b82f6' },
  { key: 'sourcing', title: 'Поиск кандидатов', color: '#8b5cf6' },
  { key: 'interviewing', title: 'Собеседования', color: '#f59e0b' },
  { key: 'offer', title: 'Сделан оффер', color: '#10b981' },
  { key: 'onboarding', title: 'Оформление', color: '#14b8a6' },
]
const STAGE_META = Object.fromEntries(VAC_STAGES.map((s) => [s.key, s]))
const GRADES = ['Junior', 'Middle', 'Senior', 'Lead', 'Principal']

const vacScope = (v: Vacancy) =>
  v.project ? `Проект: ${v.project}`
    : v.team_name ? `Команда: ${v.team_name}${v.department ? ` · ${v.department}` : ''}`
    : (v.department || '—')

type HR = { id: number; full_name: string }

function Recruitment() {
  const { options } = useData()
  const [vacancies, setVacancies] = useState<Vacancy[]>([])
  const [hrList, setHrList] = useState<HR[]>([])
  const [selected, setSelected] = useState<Vacancy | null>(null)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [candForm, setCandForm] = useState({ full_name: '', email: '' })
  const [error, setError] = useState<string | null>(null)
  const [dragId, setDragId] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)
  const [groupBy, setGroupBy] = useState<'stage' | 'hr'>('stage')
  const [creating, setCreating] = useState(false)

  async function loadVacancies() {
    try { setVacancies(await (await apiFetch('/vacancies')).json()) }
    catch (e) { setError((e as Error).message) }
  }
  async function loadCandidates(vacancyId: number) {
    setCandidates(await (await apiFetch(`/candidates?vacancy_id=${vacancyId}`)).json())
  }
  useEffect(() => {
    loadVacancies()
    apiGet<HR[]>('/hr-specialists').then(setHrList).catch(() => {})
  }, [])

  const openVacs = vacancies.filter((v) => v.status === 'open')

  async function selectVacancy(v: Vacancy) {
    setSelected(v); setCandForm({ full_name: '', email: '' }); await loadCandidates(v.id)
  }
  async function moveStage(id: number, stage: VacancyStage) {
    const v = vacancies.find((x) => x.id === id)
    if (!v || v.stage === stage) return
    setVacancies((prev) => prev.map((x) => x.id === id ? { ...x, stage } : x))
    try { await apiSend(`/vacancies/${id}/stage`, 'PATCH', { stage }) }
    catch (e) { setError((e as Error).message); loadVacancies() }
  }
  async function moveAssignee(id: number, assignee_id: number | null) {
    const v = vacancies.find((x) => x.id === id)
    if (!v || v.assignee_id === assignee_id) return
    const name = hrList.find((h) => h.id === assignee_id)?.full_name ?? null
    setVacancies((prev) => prev.map((x) => x.id === id ? { ...x, assignee_id, assignee_name: name } : x))
    try { await apiSend(`/vacancies/${id}/assignee`, 'PATCH', { assignee_id }) }
    catch (e) { setError((e as Error).message); loadVacancies() }
  }
  async function closeVacancy(id: number) {
    await apiFetch(`/vacancies/${id}/close`, { method: 'POST' })
    loadVacancies()
    if (selected?.id === id) setSelected(null)
  }
  async function addCandidate(e: React.FormEvent) {
    e.preventDefault()
    if (!selected) return
    try {
      const res = await apiFetch('/candidates', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...candForm, vacancy_id: selected.id }),
      })
      if (!res.ok) throw new Error('Не удалось добавить кандидата')
      setCandForm({ full_name: '', email: '' }); loadCandidates(selected.id)
    } catch (e) { setError((e as Error).message) }
  }
  async function changeStage(candidateId: number, stage: string) {
    if (!selected) return
    try {
      const res = await apiFetch(`/candidates/${candidateId}/stage`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stage }),
      })
      if (!res.ok) throw new Error('Не удалось сменить этап')
      loadCandidates(selected.id)
    } catch (e) { setError((e as Error).message) }
  }

  // Карточка вакансии (общая для обеих группировок).
  function VacCard({ v, accent, showStageChip }: { v: Vacancy; accent: string; showStageChip?: boolean }) {
    return (
      <div draggable
           className={'kb-card' + (selected?.id === v.id ? ' active' : '')}
           style={{ borderTopColor: accent }}
           onDragStart={() => setDragId(v.id)}
           onDragEnd={() => { setDragId(null); setDragOver(null) }}
           onClick={() => selectVacancy(v)}>
        <div className="kb-card-title">{v.title}</div>
        <div className="kb-card-meta">{vacScope(v)}</div>
        <div className="kb-card-tags">
          {v.grade && <span className="chip chip-grade">{v.grade}</span>}
          {showStageChip && (
            <span className="chip" style={{ background: STAGE_META[v.stage].color + '22', color: STAGE_META[v.stage].color }}>
              {STAGE_META[v.stage].title}
            </span>
          )}
        </div>
        {groupBy === 'stage' && (
          <div className="kb-assignee" onClick={(e) => e.stopPropagation()}>
            <span className="muted">HR:</span>
            <select value={v.assignee_id ?? ''}
                    onChange={(e) => moveAssignee(v.id, e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">— не закреплён —</option>
              {hrList.map((h) => <option key={h.id} value={h.id}>{h.full_name}</option>)}
            </select>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="recruitment">
      {error && <p className="error">{error}</p>}

      <div className="section-head">
        <h2 className="section-title">Найм · воронка вакансий</h2>
        <div className="toolbar">
          <button className={groupBy === 'stage' ? 'seg active' : 'seg'} onClick={() => setGroupBy('stage')}>По стадиям</button>
          <button className={groupBy === 'hr' ? 'seg active' : 'seg'} onClick={() => setGroupBy('hr')}>По HR</button>
        </div>
      </div>

      {groupBy === 'stage' ? (
        <div className="kb-board">
          {VAC_STAGES.map((col) => {
            const items = openVacs.filter((v) => v.stage === col.key)
            return (
              <div className={'kb-col' + (dragOver === col.key ? ' drag-over' : '')} key={col.key}
                   onDragOver={(e) => { e.preventDefault(); setDragOver(col.key) }}
                   onDragLeave={() => setDragOver((s) => s === col.key ? null : s)}
                   onDrop={() => { if (dragId != null) moveStage(dragId, col.key); setDragId(null); setDragOver(null) }}>
                <div className="kb-col-head">
                  <span className="kb-dot" style={{ background: col.color }} />
                  <span className="kb-col-title">{col.title}</span>
                  <span className="kb-count">{items.length}</span>
                </div>
                <div className="kb-col-body">
                  {items.map((v) => <VacCard key={v.id} v={v} accent={col.color} />)}
                  {/* «+» для создания вакансии — в колонке «Заявка на вакансию» */}
                  {col.key === 'request' && (
                    <button className="kb-add" onClick={() => setCreating(true)}>+ вакансия</button>
                  )}
                  {items.length === 0 && col.key !== 'request' && <div className="kb-empty">Перетащите сюда</div>}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="kb-board">
          {[...hrList, { id: 0, full_name: 'Не закреплено' }].map((hr) => {
            const colKey = `hr:${hr.id}`
            const items = openVacs.filter((v) => (v.assignee_id ?? 0) === hr.id)
            return (
              <div className={'kb-col' + (dragOver === colKey ? ' drag-over' : '')} key={hr.id}
                   onDragOver={(e) => { e.preventDefault(); setDragOver(colKey) }}
                   onDragLeave={() => setDragOver((s) => s === colKey ? null : s)}
                   onDrop={() => { if (dragId != null) moveAssignee(dragId, hr.id === 0 ? null : hr.id); setDragId(null); setDragOver(null) }}>
                <div className="kb-col-head">
                  <span className="kb-dot" style={{ background: hr.id === 0 ? '#cbd5e1' : '#6366f1' }} />
                  <span className="kb-col-title">{hr.full_name}</span>
                  <span className="kb-count">{items.length}</span>
                </div>
                <div className="kb-col-body">
                  {items.map((v) => <VacCard key={v.id} v={v} accent={STAGE_META[v.stage].color} showStageChip />)}
                  {items.length === 0 && <div className="kb-empty">Перетащите вакансию сюда</div>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {selected && (
        <div className="card vac-block rec-candidates">
          <div className="rec-head">
            <h3 className="card-title">{selected.title} · кандидаты</h3>
            <div className="row-actions">
              <button className="btn-ghost" onClick={() => closeVacancy(selected.id)}>Закрыть вакансию</button>
              <button className="btn-ghost" onClick={() => setSelected(null)}>✕</button>
            </div>
          </div>
          <form className="rec-form" onSubmit={addCandidate}>
            <input placeholder="ФИО кандидата" value={candForm.full_name}
                   onChange={(e) => setCandForm({ ...candForm, full_name: e.target.value })} required />
            <input placeholder="Email" type="email" value={candForm.email}
                   onChange={(e) => setCandForm({ ...candForm, email: e.target.value })} required />
            <button type="submit">+ Кандидат</button>
          </form>
          <table className="table">
            <thead><tr><th>ФИО</th><th>Email</th><th>Этап</th></tr></thead>
            <tbody>
              {candidates.map((c) => (
                <tr key={c.id}>
                  <td>{c.full_name}</td>
                  <td>{c.email}</td>
                  <td>
                    <select value={c.stage} onChange={(e) => changeStage(c.id, e.target.value)}>
                      {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {candidates.length === 0 && <p className="muted">Пока нет кандидатов.</p>}
        </div>
      )}
      {!selected && <p className="muted rec-hint">
        {groupBy === 'stage'
          ? 'Перетащите карточку между стадиями. Клик — кандидаты. HR выбирается в карточке.'
          : 'Перетащите вакансию на HR-специалиста, чтобы закрепить. Клик — кандидаты.'}
      </p>}

      {creating && <CreateVacancyModal
        departments={options.departments}
        positions={[...new Set([...options.positions, ...vacancies.map((v) => v.title)])].sort()}
        onClose={() => setCreating(false)}
        onCreated={() => { setCreating(false); loadVacancies() }} onError={setError} />}
    </div>
  )
}

// Создание вакансии из колонки «Заявка на вакансию».
function CreateVacancyModal({ departments, positions, onClose, onCreated, onError }:
  { departments: string[]; positions: string[]
    onClose: () => void; onCreated: () => void; onError: (m: string) => void }) {
  const [title, setTitle] = useState('')
  const [department, setDepartment] = useState('')
  const [grade, setGrade] = useState('')
  const [headcount, setHeadcount] = useState(1)
  const [err, setErr] = useState<string | null>(null)
  async function submit() {
    if (!title.trim()) { setErr('Выберите должность'); return }
    try {
      const res = await apiFetch('/vacancies', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), department: department.trim() || null,
                               grade: grade || null, headcount }),
      })
      if (!res.ok) throw new Error('Не удалось создать вакансию')
      onCreated()
    } catch (e) { onError((e as Error).message) }
  }
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()}>
        <h3 className="card-title">Новая вакансия</h3>
        <label className="field">Должность
          <select value={title} onChange={(e) => setTitle(e.target.value)}>
            <option value="">— выберите должность —</option>
            {positions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className="field">Отдел
          <select value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="">— выберите отдел —</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label className="field">Грейд
          <select value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">— не указан —</option>
            {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label className="field">Сколько человек нужно
          <input type="number" min={1} value={headcount}
                 onChange={(e) => setHeadcount(Math.max(1, Number(e.target.value) || 1))} />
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

export default Recruitment
