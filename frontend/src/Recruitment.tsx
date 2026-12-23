import { useState, useEffect } from 'react'
import { apiFetch } from './api'
import type { Vacancy, Candidate } from './types'

const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected']
const STAGE_LABEL: Record<string, string> = {
  applied: 'Отклик', screening: 'Скрининг', interview: 'Интервью',
  offer: 'Оффер', hired: 'Нанят', rejected: 'Отказ',
}

function Recruitment() {
  const [vacancies, setVacancies] = useState<Vacancy[]>([])
  const [selected, setSelected] = useState<Vacancy | null>(null)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [vacForm, setVacForm] = useState({ title: '', department: '' })
  const [candForm, setCandForm] = useState({ full_name: '', email: '' })
  const [error, setError] = useState<string | null>(null)

  async function loadVacancies() {
    try { setVacancies(await (await apiFetch('/vacancies')).json()) }
    catch (e) { setError((e as Error).message) }
  }
  async function loadCandidates(vacancyId: number) {
    setCandidates(await (await apiFetch(`/candidates?vacancy_id=${vacancyId}`)).json())
  }

  useEffect(() => { loadVacancies() }, [])

  async function selectVacancy(v: Vacancy) {
    setSelected(v); setCandForm({ full_name: '', email: '' }); await loadCandidates(v.id)
  }
  async function createVacancy(e: React.FormEvent) {
    e.preventDefault()
    try {
      const res = await apiFetch('/vacancies', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(vacForm),
      })
      if (!res.ok) throw new Error('Не удалось создать вакансию')
      setVacForm({ title: '', department: '' }); loadVacancies()
    } catch (e) { setError((e as Error).message) }
  }
  async function closeVacancy(id: number) {
    await apiFetch(`/vacancies/${id}/close`, { method: 'POST' })
    loadVacancies()
    if (selected?.id === id) setSelected({ ...selected, status: 'closed' })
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

  return (
    <div className="recruitment">
      {error && <p className="error">{error}</p>}
      <div className="rec-layout">
        <div className="rec-vacancies">
          <h2>Вакансии</h2>
          <form className="rec-form" onSubmit={createVacancy}>
            <input placeholder="Название" value={vacForm.title}
                   onChange={(e) => setVacForm({ ...vacForm, title: e.target.value })} required />
            <input placeholder="Отдел" value={vacForm.department}
                   onChange={(e) => setVacForm({ ...vacForm, department: e.target.value })} required />
            <button type="submit">+ Вакансия</button>
          </form>
          <ul className="vac-list">
            {vacancies.map((v) => (
              <li key={v.id} className={selected?.id === v.id ? 'vac active' : 'vac'} onClick={() => selectVacancy(v)}>
                <span>{v.title} <small>· {v.department}</small></span>
                <span className={`badge ${v.status}`}>{v.status === 'open' ? 'открыта' : 'закрыта'}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rec-candidates">
          {!selected ? <p className="muted">Выбери вакансию слева.</p> : (
            <>
              <div className="rec-head">
                <h2>{selected.title}</h2>
                {selected.status === 'open' && (
                  <button className="btn-ghost" onClick={() => closeVacancy(selected.id)}>Закрыть вакансию</button>
                )}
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
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default Recruitment
