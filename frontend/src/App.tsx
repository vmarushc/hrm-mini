import { useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import './App.css'
import Login from './Login'
import ChangePassword from './ChangePassword'
import Layout from './Layout'
import { DataProvider, useData } from './DataContext'
import { getToken } from './api'
import {
  ProfilePage, PeoplePage, EmployeePage, CreateEmployeePage,
  DepartmentPage, OrgPage, RecruitmentPage, VacationsPage, ReviewsPage,
  NotificationsPage,
} from './pages'

function AppRoutes() {
  const { me, loading, reload } = useData()
  if (loading && !me) return <div className="container"><p className="muted">Загрузка…</p></div>
  if (me?.must_change_password) return <ChangePassword forced onDone={reload} />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/profile" replace />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="employees" element={<PeoplePage />} />
        <Route path="employees/new" element={<CreateEmployeePage />} />
        <Route path="employees/:id" element={<EmployeePage />} />
        <Route path="departments/:dept" element={<DepartmentPage />} />
        <Route path="org" element={<OrgPage />} />
        <Route path="recruitment" element={<RecruitmentPage />} />
        <Route path="vacations" element={<VacationsPage />} />
        <Route path="reviews" element={<ReviewsPage />} />
        <Route path="*" element={<Navigate to="/profile" replace />} />
      </Route>
    </Routes>
  )
}

function App() {
  const [authed, setAuthed] = useState(!!getToken())
  if (!authed) return <Login onLogin={() => setAuthed(true)} />
  return (
    <BrowserRouter>
      <DataProvider onLogout={() => setAuthed(false)}>
        <AppRoutes />
      </DataProvider>
    </BrowserRouter>
  )
}

export default App
