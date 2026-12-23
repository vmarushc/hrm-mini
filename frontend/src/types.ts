export type Role = 'employee' | 'manager' | 'hr'
export type EmploymentStatus = 'active' | 'terminated'

export interface Employee {
  id: number
  full_name: string
  email: string
  position: string
  department: string
  team_id: number | null
  manager_id: number | null
  manager_name: string | null
  hire_date: string | null
  grade: string | null
  salary: number | null
  photo_url: string | null
  work_phone: string | null
  personal_phone: string | null
  messenger: string | null
  project: string | null
  status: EmploymentStatus
}

export interface Team {
  id: number
  name: string
  department: string
  lead_id: number | null
}

export interface Me {
  id: number
  email: string
  role: Role
  employee_id: number | null
  must_change_password: boolean
}

export interface Vacancy {
  id: number
  title: string
  department: string
  team_id: number | null
  status: 'open' | 'closed'
  opened_at: string
}

export interface Candidate {
  id: number
  full_name: string
  email: string
  vacancy_id: number | null
  stage: string
  notes: string | null
  created_at: string
}

export interface Options {
  departments: string[]
  positions: string[]
  projects: string[]
  teams: Team[]
  managers: { id: number; full_name: string }[]
}
