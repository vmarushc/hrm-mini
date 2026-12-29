import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useData } from './DataContext'
import ChangePassword from './ChangePassword'

const ROLE_LABEL: Record<string, string> = { hr: 'HR', manager: 'Руководитель', employee: 'Сотрудник' }
const tabClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'tab active' : 'tab')

function Layout() {
  const { me, error, logout, pendingVacCount, pendingDocsCount } = useData()
  const [changing, setChanging] = useState(false)
  const isHR = me?.role === 'hr'
  const isStaff = isHR || me?.role === 'manager'   // видят список сотрудников

  return (
    <div className="container">
      <div className="appbar">
      <header className="topbar">
        <div className="brand">Mini HRM</div>
        <div className="userbox">
          {me && (
            <span className="whoami">{me.email}
              <span className={`role-chip ${me.role}`}>{ROLE_LABEL[me.role] || me.role}</span>
            </span>
          )}
          <button className="btn-ghost" onClick={() => setChanging(true)}>Сменить пароль</button>
          <button className="btn-ghost" onClick={logout}>Выйти</button>
        </div>
      </header>

      <nav className="tabs">
        <NavLink to="/profile" className={tabClass}>Моя карточка</NavLink>
        <NavLink to="/notifications" className={tabClass}>
          Мои подписи{pendingDocsCount > 0 && <span className="tab-badge">{pendingDocsCount}</span>}
        </NavLink>
        {isStaff && <NavLink to="/employees" className={tabClass}>Сотрудники</NavLink>}
        {isHR && <NavLink to="/org" className={tabClass}>Оргструктура</NavLink>}
        {isHR && <NavLink to="/recruitment" className={tabClass}>Найм</NavLink>}
        <NavLink to="/vacations" className={tabClass}>
          Отпуска{isStaff && pendingVacCount > 0 && <span className="tab-badge">{pendingVacCount}</span>}
        </NavLink>
        {isStaff && <NavLink to="/reviews" className={tabClass}>Ревью</NavLink>}
      </nav>
      </div>

      {error && <p className="error">{error}</p>}

      <Outlet />

      {changing && (
        <div className="modal-overlay" onClick={() => setChanging(false)}>
          <div className="modal card" onClick={(e) => e.stopPropagation()}>
            <ChangePassword onDone={() => setChanging(false)} onCancel={() => setChanging(false)} />
          </div>
        </div>
      )}
    </div>
  )
}

export default Layout
