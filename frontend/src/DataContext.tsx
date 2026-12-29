import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react'
import { apiGet, clearToken, UnauthorizedError } from './api'
import type { Me, Employee, Team, Options, Document } from './types'

const uniq = (arr: (string | null)[]) =>
  [...new Set(arr.filter((x): x is string => !!x))].sort()

interface DataState {
  me: Me | null
  employees: Employee[]
  terminated: Employee[]
  teams: Record<number, string>
  teamList: Team[]
  options: Options
  loading: boolean
  error: string | null
  pendingVacCount: number
  pendingDocsCount: number
  reload: () => Promise<void>
  loadTerminated: () => Promise<void>
  refreshPending: () => Promise<void>
  refreshDocs: () => Promise<void>
  logout: () => void
}

const DataContext = createContext<DataState | null>(null)

export function useData(): DataState {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used within DataProvider')
  return ctx
}

export function DataProvider({ onLogout, children }: { onLogout: () => void; children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [employees, setEmployees] = useState<Employee[]>([])
  const [terminated, setTerminated] = useState<Employee[]>([])
  const [teamList, setTeamList] = useState<Team[]>([])
  const [teams, setTeams] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendingVacCount, setPendingVacCount] = useState(0)
  const [pendingDocsCount, setPendingDocsCount] = useState(0)

  const logout = useCallback(() => { clearToken(); onLogout() }, [onLogout])

  const refreshPending = useCallback(async () => {
    try {
      const list = await apiGet<unknown[]>('/vacations/pending')
      setPendingVacCount(list.length)
    } catch { /* не approver / недоступно */ }
  }, [])

  const refreshDocs = useCallback(async () => {
    try {
      const docs = await apiGet<Document[]>('/documents/my')
      setPendingDocsCount(docs.filter((d) => !d.signed).length)
    } catch { /* нет документов / недоступно */ }
  }, [])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const meData = await apiGet<Me>('/auth/me')
      setMe(meData)
      setEmployees(await apiGet<Employee[]>('/employees'))
      try {
        const list = await apiGet<Team[]>('/teams')
        setTeamList(list)
        setTeams(Object.fromEntries(list.map((t) => [t.id, t.name])))
      } catch { /* нет доступа к командам — не критично */ }
      if (meData.role === 'hr' || meData.role === 'manager') await refreshPending()
      await refreshDocs()
      setError(null)
    } catch (e) {
      if (e instanceof UnauthorizedError) logout()
      else setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [logout])

  const loadTerminated = useCallback(async () => {
    try { setTerminated(await apiGet<Employee[]>('/employees?status=terminated')) }
    catch (e) { if (e instanceof UnauthorizedError) logout(); else setError((e as Error).message) }
  }, [logout])

  useEffect(() => { reload() }, [reload])

  const options: Options = {
    departments: uniq([...teamList.map((t) => t.department), ...employees.map((e) => e.department)]),
    positions: uniq(employees.map((e) => e.position)),
    projects: uniq(employees.map((e) => e.project)),
    teams: teamList,
    managers: employees
      .filter((e) => new Set(teamList.map((t) => t.lead_id)).has(e.id) || !e.team_id)
      .map((e) => ({ id: e.id, full_name: e.full_name })),
  }

  const value: DataState = {
    me, employees, terminated, teams, teamList, options, loading, error,
    pendingVacCount, pendingDocsCount, reload, loadTerminated,
    refreshPending, refreshDocs, logout,
  }
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
