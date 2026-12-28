import { useState, useEffect, useCallback } from 'react'
import { apiGet, apiSend, apiFetch } from './api'
import { useData } from './DataContext'
import type { VacationRequest, VacationBalance, Meeting } from './types'

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const STATUS_LABEL: Record<string, string> = {
  pending_manager: 'Ждёт руководителя', pending_hr: 'Ждёт HR',
  approved: 'Одобрен', rejected: 'Отклонён',
}
const MIN_DAYS = 14

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1
const fmt = (s: string) => s.split('-').reverse().join('.')
const todayISO = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth(), d.getDate()) }

function Vacations() {
  const { me } = useData()
  const isApprover = me?.role === 'manager' || me?.role === 'hr'

  const [balance, setBalance] = useState<VacationBalance | null>(null)
  const [myVacs, setMyVacs] = useState<VacationRequest[]>([])
  const [teamVacs, setTeamVacs] = useState<VacationRequest[]>([])
  const [pending, setPending] = useState<VacationRequest[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [cursor, setCursor] = useState(new Date())
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setBalance(await apiGet<VacationBalance>('/vacations/balance'))
      setMyVacs(await apiGet<VacationRequest[]>('/vacations/my'))
      setTeamVacs(await apiGet<VacationRequest[]>('/vacations/team'))
      setMeetings(await apiGet<Meeting[]>('/meetings/my'))
      if (isApprover) setPending(await apiGet<VacationRequest[]>('/vacations/pending'))
      setError(null)
    } catch (e) { setError((e as Error).message) }
  }, [isApprover])

  useEffect(() => { load() }, [load])

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const startOffset = (new Date(year, month, 1).getDay() + 6) % 7   // Пн = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(startOffset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const myOn = (d: string) => myVacs.filter((v) => v.start_date <= d && d <= v.end_date)
  const teamOn = (d: string) => teamVacs.filter(
    (v) => v.employee_id !== me?.employee_id && v.start_date <= d && d <= v.end_date)

  function pickDay(d: string) {
    setSelectedDay(d)
    setEndDate(iso(...isoAddDays(d, MIN_DAYS - 1)))
    setError(null)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedDay) return
    const days = daysBetween(selectedDay, endDate)
    if (days < MIN_DAYS) { setError(`Отпуск не менее ${MIN_DAYS} дней`); return }
    if (balance && days > balance.available) { setError(`Доступно только ${balance.available} дней`); return }
    try {
      await apiSend('/vacations', 'POST', { start_date: selectedDay, end_date: endDate })
      setSelectedDay(null); load()
    } catch (err) { setError((err as Error).message) }
  }

  async function act(id: number, action: 'approve' | 'reject') {
    try { await apiFetch(`/vacations/${id}/${action}`, { method: 'POST' }); load() }
    catch (e) { setError((e as Error).message) }
  }

  const todaysMeetings = meetings.filter((m) => m.starts_at.slice(0, 10) === todayISO())
  const requestedDays = selectedDay && endDate ? daysBetween(selectedDay, endDate) : 0

  return (
    <div className="vac">
      <div className="section-head">
        <h2 className="section-title">Отпуска</h2>
        {balance && <span className="muted">Доступно <b>{balance.available}</b> из {balance.accrued} дней · использовано {balance.used}</span>}
      </div>
      {error && <p className="error">{error}</p>}

      <div className="vac-layout">
        <div className="vac-cal card">
          <div className="cal-head">
            <button className="btn-ghost" onClick={() => setCursor(new Date(year, month - 1, 1))}>←</button>
            <b>{MONTHS[month]} {year}</b>
            <button className="btn-ghost" onClick={() => setCursor(new Date(year, month + 1, 1))}>→</button>
          </div>
          <div className="cal-grid">
            {WEEKDAYS.map((w) => <div key={w} className="cal-wd">{w}</div>)}
            {cells.map((d, i) => {
              if (d === null) return <div key={`b${i}`} className="cal-cell empty" />
              const ds = iso(year, month, d)
              const mine = myOn(ds)
              const mates = teamOn(ds)
              const cls = ['cal-cell']
              if (mine.length) cls.push('mine')
              if (ds === selectedDay) cls.push('selected')
              if (ds === todayISO()) cls.push('today')
              return (
                <button key={ds} className={cls.join(' ')} onClick={() => pickDay(ds)}>
                  <span className="cal-num">{d}</span>
                  {mates.slice(0, 2).map((v) => (
                    <span key={v.id} className="cal-mate" title={v.employee_name || ''}>
                      {(v.employee_name || '?').split(' ')[0]}
                    </span>
                  ))}
                </button>
              )
            })}
          </div>
          <div className="cal-legend muted">
            <span className="dot mine" /> мой отпуск &nbsp; <span className="dot mate" /> коллега
          </div>
        </div>

        <div className="vac-side">
          {selectedDay && (
            <form className="card vac-form" onSubmit={submit}>
              <h3 className="card-title">Заявка на отпуск</h3>
              <label className="field"><span>С</span><input type="date" value={selectedDay}
                onChange={(e) => setSelectedDay(e.target.value)} /></label>
              <label className="field"><span>По</span><input type="date" value={endDate} min={selectedDay}
                onChange={(e) => setEndDate(e.target.value)} /></label>
              <p className="muted">Дней: {requestedDays} (минимум {MIN_DAYS})</p>
              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setSelectedDay(null)}>Отмена</button>
                <button type="submit">Отправить заявку</button>
              </div>
            </form>
          )}

          <div className="card vac-block">
            <h3 className="card-title">Встречи сегодня</h3>
            {todaysMeetings.length === 0 ? <p className="muted">Нет встреч.</p> : (
              <ul className="plain-list">
                {todaysMeetings.map((m) => (
                  <li key={m.id}>{m.starts_at.slice(11, 16)}–{m.ends_at.slice(11, 16)} · {m.title}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="card vac-block">
            <h3 className="card-title">Мои заявки</h3>
            {myVacs.length === 0 ? <p className="muted">Заявок нет.</p> : (
              <ul className="plain-list">
                {myVacs.map((v) => (
                  <li key={v.id}>{fmt(v.start_date)}–{fmt(v.end_date)} · {v.days} дн. ·{' '}
                    <span className={`vstatus ${v.status}`}>{STATUS_LABEL[v.status]}</span></li>
                ))}
              </ul>
            )}
          </div>

          {isApprover && (
            <div className="card vac-block">
              <h3 className="card-title">На согласовании</h3>
              {pending.length === 0 ? <p className="muted">Нет заявок.</p> : (
                <ul className="plain-list">
                  {pending.map((v) => (
                    <li key={v.id} className="approve-row">
                      <span>{v.employee_name}: {fmt(v.start_date)}–{fmt(v.end_date)} ({v.days} дн.)</span>
                      <span className="row-actions">
                        <button className="btn-ghost" onClick={() => act(v.id, 'approve')}>Одобрить</button>
                        <button className="btn-danger" onClick={() => act(v.id, 'reject')}>Отклонить</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// Прибавить дни к ISO-дате -> кортеж (year, monthIndex, day) для iso().
function isoAddDays(dateStr: string, add: number): [number, number, number] {
  const d = new Date(dateStr)
  d.setDate(d.getDate() + add)
  return [d.getFullYear(), d.getMonth(), d.getDate()]
}

export default Vacations
