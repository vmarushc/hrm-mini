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
  current_status: string | null
  hire_date: string | null
  grade: string | null
  salary: number | null
  photo_url: string | null
  work_phone: string | null
  personal_phone: string | null
  messenger: string | null
  project: string | null
  desk: string | null
  equipment: string | null
  status: EmploymentStatus
  terminated_at: string | null
}

export interface Document {
  id: number
  title: string
  kind: 'office' | 'electronic'
  signed: boolean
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

export type VacancyStage =
  'request' | 'ceo_approved' | 'sourcing' | 'interviewing' | 'offer' | 'onboarding'

export interface Vacancy {
  id: number
  title: string
  department: string | null
  team_id: number | null
  project: string | null
  grade: string | null
  headcount: number
  status: 'open' | 'closed'
  stage: VacancyStage
  opened_at: string
  opened_by: number | null
  assignee_id: number | null
  assignee_name: string | null
  team_name: string | null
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

export type VacationStatus = 'pending_manager' | 'pending_hr' | 'pending_signature' | 'approved' | 'rejected'
export type LeaveKind = 'vacation' | 'sick' | 'absence'

export interface VacationRequest {
  id: number
  employee_id: number
  employee_name: string | null
  manager_id: number | null
  manager_name: string | null
  start_date: string
  end_date: string
  days: number
  status: VacationStatus
  kind: LeaveKind
  sick_number: string | null
}

export interface VacationBalance {
  accrued: number
  used: number
  available: number
}

export interface Meeting {
  id: number
  title: string
  starts_at: string
  ends_at: string
}

export interface CalendarMember {
  id: number
  full_name: string
  team: string | null
  department: string
  available: number | null
  used: number | null
}

export interface TeamCalendar {
  members: CalendarMember[]
  vacations: VacationRequest[]
}

export interface UrgentEmp {
  id: number
  full_name: string
  available: number
}

export interface VacStats {
  unused_days: number
  on_vacation_now: number
  on_sick_now: number
  pending: number
  no_14_this_year: number
  urgent: UrgentEmp[]
  no14_ids: number[]
}

export interface Options {
  departments: string[]
  positions: string[]
  projects: string[]
  teams: Team[]
  managers: { id: number; full_name: string }[]
}
