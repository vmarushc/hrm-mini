const STATUS_LABEL = { active: 'Работает', terminated: 'Уволен' }

export function formatMoney(amount) {
  if (amount == null) return null
  return amount.toLocaleString('ru-RU') + ' ₽'
}

// Карточка сотрудника: фото (или инициалы) + основные поля.
// onDeptClick (опц.) делает отдел кликабельным — переход на страницу отдела.
function ProfileCard({ employee, teamName, onDeptClick }) {
  const initials = employee.full_name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const deptValue = onDeptClick
    ? <button className="link-btn" onClick={() => onDeptClick(employee.department)}>{employee.department}</button>
    : employee.department

  const rows = [
    ['Должность', employee.position],
    ['Отдел', deptValue],
    ['Команда', teamName || '—'],
    ['Грейд', employee.grade || '—'],
    ['Email', employee.email],
    ['Рабочий телефон', employee.work_phone || '—'],
    ['Личный телефон', employee.personal_phone || '—'],
    ['Мессенджер', employee.messenger || '—'],
    ['Дата найма', employee.hire_date || '—'],
    ['Статус', STATUS_LABEL[employee.status] || employee.status],
  ]
  // Зарплату показываем, только если бэкенд её прислал (иначе она скрыта по роли).
  if (employee.salary != null) {
    rows.splice(4, 0, ['Зарплата', formatMoney(employee.salary)])
  }

  return (
    <div className="profile card">
      <div className="profile-head">
        {employee.photo_url ? (
          <img className="avatar-img" src={employee.photo_url} alt={employee.full_name} />
        ) : (
          <div className="avatar">{initials}</div>
        )}
        <div className="profile-name">{employee.full_name}</div>
      </div>
      <dl className="profile-fields">
        {rows.map(([label, value]) => (
          <div className="profile-row" key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export default ProfileCard
