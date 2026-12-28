import { useState, useEffect, useCallback, Fragment } from 'react'
import { apiGet, apiSend, apiFetch } from './api'
import { useData } from './DataContext'
import type { VacationRequest, VacationBalance, Meeting, TeamCalendar, CalendarMember } from './types'

const STATUS_LABEL: Record<string, string> = {
  pending_manager: 'Ждёт руководителя', pending_hr: 'Ждёт HR',
  approved: 'Одобрен', rejected: 'Отклонён',
}
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const REMIND_DAYS = 14
// Нерабочие праздничные дни РФ (фиксированные, MM-DD).
const HOLIDAYS = new Set([
  '01-01', '01-02', '01-03', '01-04', '01-05', '01-06', '01-07', '01-08',
  '02-23', '03-08', '05-01', '05-09', '06-12', '11-04',
])

const pad = (n: number) => String(n).padStart(2, '0')
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const fmt = (s: string) => s.slice(8, 10) + '.' + s.slice(5, 7)
const daysInclusive = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1
const isHoliday = (d: Date) => HOLIDAYS.has(toISO(d).slice(5))
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6

function Vacations() {
  const { me } = useData()
  const isHR = me?.role === 'hr'
  const isApprover = isHR || me?.role === 'manager'

  const [balance, setBalance] = useState<VacationBalance | null>(null)
  const [cal, setCal] = useState<TeamCalendar>({ members: [], vacations: [] })
  const [myVacs, setMyVacs] = useState<VacationRequest[]>([])
  const [pending, setPending] = useState<VacationRequest[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [dayCount, setDayCount] = useState(() => {
    const t = new Date(); const dec31 = new Date(t.getFullYear(), 11, 31)
    return Math.max(60, daysInclusive(toISO(t), toISO(dec31)))
  })
  const [groupBy, setGroupBy] = useState<'team' | 'dept'>('team')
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

  const today = new Date(); today.setHours(0, 0, 0, 0)
  const todayISO = toISO(today)
  const days = Array.from({ length: dayCount }, (_, i) => addDays(today, i))

  const vacInCell = (empId: number, dsISO: string) =>
    cal.vacations.find((v) => v.employee_id === empId && v.start_date <= dsISO && v.end_date >= dsISO)

  // Группировка строк (для HR — по командам/отделам; иначе одна группа).
  const groups: { key: string; members: CalendarMember[] }[] = []
  if (isHR) {
    const map = new Map<string, CalendarMember[]>()
    for (const m of cal.members) {
      const key = groupBy === 'team' ? (m.team || '— без команды') : m.department
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(m)
    }
    for (const [key, members] of map) groups.push({ key, members })
  } else {
    groups.push({ key: '', members: cal.members })
  }

  const selRange = selStart && selEnd
    ? (selStart <= selEnd ? [selStart, selEnd] : [selEnd, selStart]) : null
  const inSel = (ds: string) =>
    (selRange && ds >= selRange[0] && ds <= selRange[1]) || (!selEnd && ds === selStart)

  function clickMyCell(ds: string) {
    if (!selStart || (selStart && selEnd)) { setSelStart(ds); setSelEnd(null) }
    else setSelEnd(ds)
    setError(null)
  }

  const curYear = String(today.getFullYear())
  const has14ThisYear = myVacs.some(
    (v) => v.status !== 'rejected' && v.days >= REMIND_DAYS && v.start_date.slice(0, 4) === curYear)
  const selDays = selRange ? daysInclusive(selRange[0], selRange[1]) : 0
  const needReminder = selRange && selDays < REMIND_DAYS && !has14ThisYear

  async function submit() {
    if (!selRange) return
    if (balance && selDays > balance.available) { setError(`Доступно только ${balance.available} дней`); return }
    try {
      await apiSend('/vacations', 'POST', { start_date: selRange[0], end_date: selRange[1] })
      setSelStart(null); setSelEnd(null); load()
    } catch (e) { setError((e as Error).message) }
  }

  async function act(id: number, action: 'approve' | 'reject') {
    try { await apiFetch(`/vacations/${id}/${action}`, { method: 'POST' }); load() }
    catch (e) { setError((e as Error).message) }
  }

  const todaysMeetings = meetings.filter((m) => m.starts_at.slice(0, 10) === todayISO)
  const colCount = 1 + days.length

  return (
    <div className="vacations-page">
      <h2 className="section-title">Отпуска</h2>
      {balance && (
        <p className="muted vac-balance">
          Доступно <b>{balance.available}</b> из {balance.accrued} дней · использовано {balance.used}
        </p>
      )}
      {error && <p className="error">{error}</p>}

      <div className="cal-controls">
        {isHR && (
          <div className="toolbar">
            <button className={groupBy === 'team' ? 'seg active' : 'seg'} onClick={() => setGroupBy('team')}>По командам</button>
            <button className={groupBy === 'dept' ? 'seg active' : 'seg'} onClick={() => setGroupBy('dept')}>По отделам</button>
          </div>
        )}
        <div className="cal-legend muted">
          <span className="dot v-appr" /> одобрен <span className="dot v-pend" /> на согласовании <span className="dot v-off" /> выходной/праздник
        </div>
      </div>

      <div className="table-wrap">
        <table className="timeline">
          <thead>
            <tr>
              <th className="tl-name">Сотрудник</th>
              {days.map((d) => {
                const ds = toISO(d)
                const off = isWeekend(d) || isHoliday(d)
                const cls = ['tl-col']
                if (ds === todayISO) cls.push('today')
                if (off) cls.push('off')
                return <th key={ds} className={cls.join(' ')}><div>{d.getDate()}</div><div className="tl-sub">{WD[d.getDay()]}</div></th>
              })}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.key || 'single'}>
                {g.key && (
                  <tr className="tl-group">
                    <td className="tl-name">{g.key}</td>
                    <td colSpan={days.length} />
                  </tr>
                )}
                {g.members.map((m) => {
                  const mine = m.id === me?.employee_id
                  return (
                    <tr key={m.id} className={mine ? 'tl-me' : ''}>
                      <td className="tl-name">{m.full_name}{mine && ' (вы)'}</td>
                      {days.map((d) => {
                        const ds = toISO(d)
                        const v = vacInCell(m.id, ds)
                        const cls = ['tl-cell']
                        if (isWeekend(d) || isHoliday(d)) cls.push('off')
                        if (ds === todayISO) cls.push('today')
                        if (v) cls.push(v.status === 'approved' ? 'v-appr' : 'v-pend')
                        if (mine && inSel(ds)) cls.push('v-sel')
                        if (mine) cls.push('clickable')
                        return <td key={ds} className={cls.join(' ')}
                                   title={v ? `${fmt(v.start_date)}–${fmt(v.end_date)} · ${STATUS_LABEL[v.status]}` : ''}
                                   onClick={mine ? () => clickMyCell(ds) : undefined} />
                      })}
                    </tr>
                  )
                })}
              </Fragment>
            ))}
            <tr>
              <td className="tl-more" colSpan={colCount}>
                <button className="btn-ghost" onClick={() => setDayCount((c) => c + 90)}>Показать ещё →</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {selRange && (
        <div className="card sel-bar">
          <span>Выбрано: <b>{fmt(selRange[0])}–{fmt(selRange[1])}</b> · {selDays} дн.
            {needReminder && <span className="remind"> · напоминание: по ТК РФ стоит взять хотя бы {REMIND_DAYS} дней подряд в этом году</span>}
          </span>
          <span className="row-actions">
            <button className="btn-ghost" onClick={() => { setSelStart(null); setSelEnd(null) }}>Сбросить</button>
            <button onClick={submit}>Отправить заявку</button>
          </span>
        </div>
      )}
      {!selRange && <p className="muted">В своей строке кликните дату начала, затем дату конца отпуска.</p>}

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
