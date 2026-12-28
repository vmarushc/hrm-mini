import { useState, useEffect, useCallback, Fragment } from 'react'
import { apiGet, apiSend, apiFetch } from './api'
import { useData } from './DataContext'
import type { VacationRequest, VacationBalance, TeamCalendar, CalendarMember, VacStats } from './types'

const STATUS_LABEL: Record<string, string> = {
  pending_manager: 'Ждёт руководителя', pending_hr: 'Ждёт HR',
  pending_signature: 'Ждёт подписи', approved: 'Одобрен', rejected: 'Отклонён',
}
const KANBAN: { status: string; title: string }[] = [
  { status: 'pending_manager', title: 'Заявка · ждёт руководителя' },
  { status: 'pending_hr', title: 'На согласовании HR' },
  { status: 'pending_signature', title: 'Ждёт подписи сотрудника' },
]
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const REMIND_DAYS = 14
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

type Mode = 'calendar' | 'mine' | 'pending'

function Vacations() {
  const { me, refreshPending } = useData()
  const isHR = me?.role === 'hr'
  const isApprover = isHR || me?.role === 'manager'

  const [balance, setBalance] = useState<VacationBalance | null>(null)
  const [cal, setCal] = useState<TeamCalendar>({ members: [], vacations: [] })
  const [myVacs, setMyVacs] = useState<VacationRequest[]>([])
  const [pending, setPending] = useState<VacationRequest[]>([])
  const [stats, setStats] = useState<VacStats | null>(null)
  const [mode, setMode] = useState<Mode>('calendar')
  const [search, setSearch] = useState('')
  const [groupBy, setGroupBy] = useState<'team' | 'dept'>('team')
  const [memberFilter, setMemberFilter] = useState<{ ids: Set<number>; label: string } | null>(null)
  const [dayCount, setDayCount] = useState(() => {
    const t = new Date(); const dec31 = new Date(t.getFullYear(), 11, 31)
    return Math.max(60, daysInclusive(toISO(t), toISO(dec31)))
  })
  const [selMember, setSelMember] = useState<CalendarMember | null>(null)
  const [selStart, setSelStart] = useState<string | null>(null)
  const [selEnd, setSelEnd] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setBalance(await apiGet<VacationBalance>('/vacations/balance'))
      setCal(await apiGet<TeamCalendar>('/vacations/calendar'))
      setMyVacs(await apiGet<VacationRequest[]>('/vacations/my'))
      if (isApprover) setPending(await apiGet<VacationRequest[]>('/vacations/pending'))
      if (isHR) setStats(await apiGet<VacStats>('/vacations/stats'))
      setError(null)
    } catch (e) { setError((e as Error).message) }
  }, [isApprover, isHR])

  useEffect(() => { load() }, [load])

  const today = new Date(); today.setHours(0, 0, 0, 0)
  const todayISO = toISO(today)
  const days = Array.from({ length: dayCount }, (_, i) => addDays(today, i))

  const monthSpans: { label: string; span: number }[] = []
  for (const d of days) {
    const label = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
    const last = monthSpans[monthSpans.length - 1]
    if (last && last.label === label) last.span++
    else monthSpans.push({ label, span: 1 })
  }

  const vacInCell = (empId: number, dsISO: string) =>
    cal.vacations.find((v) => v.employee_id === empId && v.start_date <= dsISO && v.end_date >= dsISO)

  const q = search.trim().toLowerCase()
  let visibleMembers = cal.members
  if (q) visibleMembers = visibleMembers.filter((m) => m.full_name.toLowerCase().includes(q))
  if (memberFilter) visibleMembers = visibleMembers.filter((m) => memberFilter.ids.has(m.id))
  const urgentIds = new Set((stats?.urgent ?? []).map((u) => u.id))

  const groups: { key: string; members: CalendarMember[] }[] = []
  if (isHR) {
    const map = new Map<string, CalendarMember[]>()
    for (const m of visibleMembers) {
      const key = groupBy === 'team' ? (m.team || '— без команды') : m.department
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(m)
    }
    for (const [key, members] of map) groups.push({ key, members })
  } else {
    groups.push({ key: '', members: visibleMembers })
  }

  const selRange = selStart && selEnd
    ? (selStart <= selEnd ? [selStart, selEnd] : [selEnd, selStart]) : null
  const inSel = (member: CalendarMember, ds: string) =>
    selMember?.id === member.id &&
    ((selRange && ds >= selRange[0] && ds <= selRange[1]) || (!selEnd && ds === selStart))
  const clearSel = () => { setSelMember(null); setSelStart(null); setSelEnd(null); setError(null) }

  function clickCell(member: CalendarMember, ds: string) {
    if (!selMember || selMember.id !== member.id) { setSelMember(member); setSelStart(ds); setSelEnd(null) }
    else if (!selStart || selEnd) { setSelStart(ds); setSelEnd(null) }
    else setSelEnd(ds)
    setError(null)
  }

  const curYear = String(today.getFullYear())
  const has14ThisYear = myVacs.some(
    (v) => v.status !== 'rejected' && v.days >= REMIND_DAYS && v.start_date.slice(0, 4) === curYear)
  const selDays = selRange ? daysInclusive(selRange[0], selRange[1]) : 0
  const selfSel = selMember?.id === me?.employee_id
  const needReminder = selfSel && selRange && selDays < REMIND_DAYS && !has14ThisYear

  async function submit() {
    if (!selRange || !selMember) return
    const avail = selMember.available
    if (avail != null && selDays > avail) { setError(`Доступно только ${avail} дней`); return }
    try {
      await apiSend('/vacations', 'POST', {
        start_date: selRange[0], end_date: selRange[1], employee_id: selMember.id,
      })
      clearSel(); load()
    } catch (e) { setError((e as Error).message) }
  }

  async function act(id: number, action: 'approve' | 'reject' | 'sign') {
    try { await apiFetch(`/vacations/${id}/${action}`, { method: 'POST' }); await load(); refreshPending() }
    catch (e) { setError((e as Error).message) }
  }

  // Переход из статистики к отфильтрованному списку.
  function filterTo(ids: number[], label: string) {
    setMode('calendar'); setMemberFilter({ ids: new Set(ids), label })
  }
  const onVacNowIds = cal.vacations
    .filter((v) => v.status === 'approved' && v.start_date <= todayISO && v.end_date >= todayISO)
    .map((v) => v.employee_id)

  const colCount = 2 + days.length
  const pendingFiltered = q ? pending.filter((v) => (v.employee_name || '').toLowerCase().includes(q)) : pending

  return (
    <div className="vacations-page">
      <h2 className="section-title">Отпуска</h2>
      {balance && (
        <p className="muted vac-balance">
          Доступно <b>{balance.available}</b> из {balance.accrued} дней · использовано {balance.used}
        </p>
      )}

      {isHR && stats && (
        <div className="stat-cards">
          <Stat num={stats.unused_days} label="не отгуляно дней" onClick={() => { setMode('calendar'); setMemberFilter(null) }} />
          <Stat num={stats.on_vacation_now} label="в отпуске сейчас" onClick={() => filterTo(onVacNowIds, 'в отпуске сейчас')} />
          <Stat num={stats.pending} label="на согласовании" onClick={() => setMode('pending')} />
          <Stat num={stats.no_14_this_year} label="без 14 дней в этом году" warn={stats.no_14_this_year > 0}
                onClick={() => filterTo(stats.no14_ids, 'без 14 дней в этом году')} />
          <Stat num={stats.urgent.length} label="срочно нужен отпуск" danger={stats.urgent.length > 0}
                onClick={() => filterTo(stats.urgent.map((u) => u.id), 'срочно нужен отпуск')} />
        </div>
      )}

      {error && mode !== 'calendar' && <p className="error">{error}</p>}

      <div className="cal-controls">
        <div className="toolbar">
          <button className={mode === 'calendar' ? 'seg active' : 'seg'} onClick={() => setMode('calendar')}>Календарь</button>
          <button className={mode === 'mine' ? 'seg active' : 'seg'} onClick={() => setMode('mine')}>Мои отпуска</button>
          {me?.role === 'manager' && (
            <button className={mode === 'pending' ? 'seg active' : 'seg'} onClick={() => setMode('pending')}>
              На согласовании{pending.length > 0 ? ` (${pending.length})` : ''}
            </button>
          )}
        </div>
        <input className="vac-search" placeholder="Поиск по сотрудникам…"
               value={search} onChange={(e) => setSearch(e.target.value)} />
        {isHR && mode === 'calendar' && (
          <div className="toolbar">
            <button className={groupBy === 'team' ? 'seg active' : 'seg'} onClick={() => setGroupBy('team')}>По командам</button>
            <button className={groupBy === 'dept' ? 'seg active' : 'seg'} onClick={() => setGroupBy('dept')}>По отделам</button>
          </div>
        )}
      </div>

      {memberFilter && mode === 'calendar' && (
        <p className="filter-chip">Фильтр: {memberFilter.label} · {visibleMembers.length}
          <button className="link-btn" onClick={() => setMemberFilter(null)}> ✕ сбросить</button></p>
      )}

      {mode === 'mine' ? (
        <div className="card vac-block">
          <h3 className="card-title">Мои заявки</h3>
          {myVacs.length === 0 ? <p className="muted">Заявок нет.</p> : (
            <ul className="plain-list">
              {myVacs.map((v) => (
                <li key={v.id} className="approve-row">
                  <span>{fmt(v.start_date)}–{fmt(v.end_date)} · {v.days} дн. ·{' '}
                    <span className={`vstatus ${v.status}`}>{STATUS_LABEL[v.status]}</span></span>
                  {v.status === 'pending_signature' && (
                    <button onClick={() => act(v.id, 'sign')}>Подписать</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : mode === 'pending' ? (
        isHR ? (
          <div className="kanban">
            {KANBAN.map((col) => {
              const items = pendingFiltered.filter((v) => v.status === col.status)
              return (
                <div className="kanban-col" key={col.status}>
                  <div className="kanban-head">{col.title} · {items.length}</div>
                  {items.map((v) => (
                    <div className="kanban-card card" key={v.id}>
                      <b>{v.employee_name}</b>
                      <div className="muted">{fmt(v.start_date)}–{fmt(v.end_date)} · {v.days} дн.</div>
                      {col.status === 'pending_hr' && (
                        <div className="row-actions">
                          <button onClick={() => act(v.id, 'approve')}>Согласовать</button>
                          <button className="btn-danger" onClick={() => act(v.id, 'reject')}>Отклонить</button>
                        </div>
                      )}
                    </div>
                  ))}
                  {items.length === 0 && <p className="muted kanban-empty">—</p>}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="card vac-block">
            {pendingFiltered.length === 0 ? <p className="muted">Заявок на согласовании нет.</p> : (
              <ul className="plain-list">
                {pendingFiltered.map((v) => (
                  <li key={v.id} className="approve-row">
                    <span><b>{v.employee_name}</b> · {fmt(v.start_date)}–{fmt(v.end_date)} · {v.days} дн.</span>
                    <span className="row-actions">
                      <button onClick={() => act(v.id, 'approve')}>Согласовать</button>
                      <button className="btn-danger" onClick={() => act(v.id, 'reject')}>Отклонить</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      ) : (
        <>
          <div className="cal-legend muted">
            <span className="dot v-appr" /> одобрен <span className="dot v-pend" /> на согласовании <span className="dot v-off" /> выходной/праздник
            {isHR && <span> · HR: клик по строке любого сотрудника — назначить отпуск</span>}
          </div>
          <div className="table-wrap">
            <table className="timeline">
              <thead>
                <tr className="tl-months">
                  <th className="tl-name" /><th className="tl-days" />
                  {monthSpans.map((ms, i) => <th key={i} colSpan={ms.span} className="tl-month">{ms.label}</th>)}
                </tr>
                <tr>
                  <th className="tl-name">Сотрудник</th>
                  <th className="tl-days" title="отгуляно / осталось">Отгул. / Ост.</th>
                  {days.map((d) => {
                    const ds = toISO(d)
                    const cls = ['tl-col']
                    if (ds === todayISO) cls.push('today')
                    if (isWeekend(d) || isHoliday(d)) cls.push('off')
                    return <th key={ds} className={cls.join(' ')}><div>{d.getDate()}</div><div className="tl-sub">{WD[d.getDay()]}</div></th>
                  })}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.key || 'single'}>
                    {g.key && (
                      <tr className="tl-group"><td className="tl-name">{g.key}</td><td colSpan={1 + days.length} /></tr>
                    )}
                    {g.members.map((m) => {
                      const mine = m.id === me?.employee_id
                      const editable = mine || isHR
                      const cls = []
                      if (mine) cls.push('tl-me')
                      if (urgentIds.has(m.id)) cls.push('tl-urgent')
                      return (
                        <tr key={m.id} className={cls.join(' ')}>
                          <td className="tl-name" title={m.full_name}>{m.full_name}{mine && ' (вы)'}</td>
                          <td className="tl-days" title="отгуляно / осталось">
                            {m.available == null ? '—' : `${m.used ?? 0} / ${m.available}`}
                          </td>
                          {days.map((d) => {
                            const ds = toISO(d)
                            const v = vacInCell(m.id, ds)
                            const cc = ['tl-cell']
                            if (isWeekend(d) || isHoliday(d)) cc.push('off')
                            if (ds === todayISO) cc.push('today')
                            if (v) cc.push(v.status === 'approved' ? 'v-appr' : 'v-pend')
                            if (inSel(m, ds)) cc.push('v-sel')
                            if (editable) cc.push('clickable')
                            return <td key={ds} className={cc.join(' ')}
                                       title={v ? `${fmt(v.start_date)}–${fmt(v.end_date)} · ${STATUS_LABEL[v.status]}` : ''}
                                       onClick={editable ? () => clickCell(m, ds) : undefined} />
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
          {!selRange && <p className="muted">Кликните дату начала, затем дату конца в нужной строке.</p>}
        </>
      )}

      {selRange && selMember && (
        <div className="modal-overlay" onClick={clearSel}>
          <div className="modal card" onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title">{selfSel ? 'Заявка на отпуск' : `Назначить отпуск: ${selMember.full_name}`}</h3>
            <p>С <b>{fmt(selRange[0])}</b> по <b>{fmt(selRange[1])}</b> · {selDays} дн.</p>
            {selMember.available != null && (
              <p className="muted">Доступно {selMember.available} дн.
                {selDays > selMember.available && <span className="remind"> — превышен лимит</span>}
              </p>
            )}
            {needReminder && <p className="remind">По ТК РФ стоит взять хотя бы {REMIND_DAYS} дней подряд в этом году.</p>}
            {!selfSel && <p className="muted">HR назначает отпуск — он будет сразу одобрен.</p>}
            {error && <p className="error">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={clearSel}>Отмена</button>
              <button type="button" onClick={submit}
                      disabled={selMember.available != null && selDays > selMember.available}>
                {selfSel ? 'Отправить заявку' : 'Назначить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Stat({ num, label, warn, danger, onClick }:
  { num: number; label: string; warn?: boolean; danger?: boolean; onClick: () => void }) {
  return (
    <button className={`stat card clickable ${danger ? 'danger' : warn ? 'warn' : ''}`} onClick={onClick}>
      <div className="stat-num">{num}</div>
      <div className="stat-lbl">{label}</div>
    </button>
  )
}

export default Vacations
