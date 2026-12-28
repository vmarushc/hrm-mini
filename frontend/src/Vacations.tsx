import { useState, useEffect, useCallback } from 'react'
import { apiGet, apiSend, apiFetch } from './api'
import { useData } from './DataContext'
import type { VacationRequest, VacationBalance, Meeting, TeamCalendar } from './types'

const STATUS_LABEL: Record<string, string> = {
  pending_manager: 'Ждёт руководителя', pending_hr: 'Ждёт HR',
  approved: 'Одобрен', rejected: 'Отклонён',
}
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const MIN_DAYS = 14
type View = 'week' | 'month' | 'year'

const pad = (n: number) => String(n).padStart(2, '0')
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const addMonths = (d: Date, n: number) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x }
const fmt = (s: string) => s.slice(8, 10) + '.' + s.slice(5, 7)
const daysInclusive = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1

interface Column { key: string; label: string; sub?: string; isDay: boolean; start: string; end: string; isToday: boolean }

function buildColumns(view: View, cursor: Date): Column[] {
  const today = toISO(new Date())
  if (view === 'year') {
    const base = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    return Array.from({ length: 12 }, (_, i) => {
      const m = addMonths(base, i)
      const start = new Date(m.getFullYear(), m.getMonth(), 1)
      const end = new Date(m.getFullYear(), m.getMonth() + 1, 0)
      return {
        key: toISO(start), label: MONTHS_SHORT[m.getMonth()], sub: String(m.getFullYear()).slice(2),
        isDay: false, start: toISO(start), end: toISO(end), isToday: false,
      }
    })
  }
  const count = view === 'week' ? 7 : 30
  return Array.from({ length: count }, (_, i) => {
    const d = addDays(cursor, i)
    const ds = toISO(d)
    return { key: ds, label: String(d.getDate()), sub: WD[d.getDay()], isDay: true, start: ds, end: ds, isToday: ds === today }
  })
}

function Vacations() {
  const { me } = useData()
  const isApprover = me?.role === 'manager' || me?.role === 'hr'

  const [balance, setBalance] = useState<VacationBalance | null>(null)
  const [cal, setCal] = useState<TeamCalendar>({ members: [], vacations: [] })
  const [myVacs, setMyVacs] = useState<VacationRequest[]>([])
  const [pending, setPending] = useState<VacationRequest[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [view, setView] = useState<View>('month')
  const [cursor, setCursor] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d })
  const [selStart, setSelStart] = useState<string | null>(null)
  const [selEnd, setSelEnd] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setBalance(await apiGet<VacationBalance>('/vacations/balance'))
      setCal(await apiGet<TeamCalendar>('/vacations/calendar'))
      setMyVacs(await apiGet<VacationRequest[]>('/vacations/my'))
      setMeetings(await apiGet<Meeting[]>('/meetings/my'))
      if (isApprover) setPending(await apiGet<VacationRequest[]>('/vacations/pending'))
      setError(null)
    } catch (e) { setError((e as Error).message) }
  }, [isApprover])

  useEffect(() => { load() }, [load])

  const columns = buildColumns(view, cursor)
  const span = view === 'week' ? addDays(cursor, -7) : view === 'month' ? addDays(cursor, -30) : addMonths(cursor, -12)
  const spanFwd = view === 'week' ? addDays(cursor, 7) : view === 'month' ? addDays(cursor, 30) : addMonths(cursor, 12)

  // Отпуск участника, пересекающий колонку (день или месяц).
  const vacInCell = (empId: number, c: Column) =>
    cal.vacations.find((v) => v.employee_id === empId && v.start_date <= c.end && v.end_date >= c.start)

  const canSelect = view !== 'year'
  const selRange = selStart && selEnd
    ? (selStart <= selEnd ? [selStart, selEnd] : [selEnd, selStart]) : null
  const inSelection = (ds: string) =>
    (selRange && ds >= selRange[0] && ds <= selRange[1]) || (!selEnd && ds === selStart)

  function clickMyCell(c: Column) {
    if (!canSelect || !c.isDay) return
    if (!selStart || (selStart && selEnd)) { setSelStart(c.start); setSelEnd(null) }
    else { setSelEnd(c.start) }
    setError(null)
  }

  async function submit() {
    if (!selRange) return
    const days = daysInclusive(selRange[0], selRange[1])
    if (days < MIN_DAYS) { setError(`Отпуск не менее ${MIN_DAYS} дней`); return }
    if (balance && days > balance.available) { setError(`Доступно только ${balance.available} дней`); return }
    try {
      await apiSend('/vacations', 'POST', { start_date: selRange[0], end_date: selRange[1] })
      setSelStart(null); setSelEnd(null); load()
    } catch (e) { setError((e as Error).message) }
  }

  async function act(id: number, action: 'approve' | 'reject') {
    try { await apiFetch(`/vacations/${id}/${action}`, { method: 'POST' }); load() }
    catch (e) { setError((e as Error).message) }
  }

  const todaysMeetings = meetings.filter((m) => m.starts_at.slice(0, 10) === toISO(new Date()))
  const selDays = selRange ? daysInclusive(selRange[0], selRange[1]) : 0

  return (
    <div className="vac">
      <h2 className="section-title">Отпуска</h2>
      {balance && (
        <p className="muted vac-balance">
          Доступно <b>{balance.available}</b> из {balance.accrued} дней · использовано {balance.used}
        </p>
      )}
      {error && <p className="error">{error}</p>}

      {/* Управление таймлайном */}
      <div className="cal-controls">
        <div className="toolbar">
          {(['week', 'month', 'year'] as View[]).map((v) => (
            <button key={v} className={view === v ? 'seg active' : 'seg'} onClick={() => setView(v)}>
              {v === 'week' ? 'Неделя' : v === 'month' ? 'Месяц' : 'Год'}
            </button>
          ))}
        </div>
        <div className="toolbar">
          <button className="btn-ghost" onClick={() => setCursor(span)}>←</button>
          <button className="btn-ghost" onClick={() => { const d = new Date(); d.setHours(0, 0, 0, 0); setCursor(d) }}>Сегодня</button>
          <button className="btn-ghost" onClick={() => setCursor(spanFwd)}>→</button>
        </div>
      </div>

      {/* Таймлайн команды */}
      <div className="table-wrap">
        <table className="timeline">
          <thead>
            <tr>
              <th className="tl-name">Сотрудник</th>
              {columns.map((c) => (
                <th key={c.key} className={c.isToday ? 'tl-col today' : 'tl-col'}>
                  <div>{c.label}</div><div className="tl-sub">{c.sub}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cal.members.map((m) => {
              const mine = m.id === me?.employee_id
              return (
                <tr key={m.id} className={mine ? 'tl-me' : ''}>
                  <td className="tl-name">{m.full_name}{mine && ' (вы)'}</td>
                  {columns.map((c) => {
                    const v = vacInCell(m.id, c)
                    const cls = ['tl-cell']
                    if (v) cls.push(v.status === 'approved' ? 'v-appr' : 'v-pend')
                    if (mine && c.isDay && inSelection(c.start)) cls.push('v-sel')
                    if (mine && canSelect && c.isDay) cls.push('clickable')
                    return <td key={c.key} className={cls.join(' ')}
                               title={v ? `${fmt(v.start_date)}–${fmt(v.end_date)} · ${STATUS_LABEL[v.status]}` : ''}
                               onClick={mine ? () => clickMyCell(c) : undefined} />
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Панель заявки по выделению */}
      {selRange && (
        <div className="card sel-bar">
          <span>Выбрано: <b>{fmt(selRange[0])}–{fmt(selRange[1])}</b> · {selDays} дн. (мин {MIN_DAYS})</span>
          <span className="row-actions">
            <button className="btn-ghost" onClick={() => { setSelStart(null); setSelEnd(null) }}>Сбросить</button>
            <button onClick={submit}>Отправить заявку</button>
          </span>
        </div>
      )}
      {canSelect && !selRange && (
        <p className="muted">В своей строке кликните дату начала, затем дату конца отпуска.</p>
      )}

      {/* Блоки справа/снизу */}
      <div className="vac-blocks">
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
  )
}

export default Vacations
