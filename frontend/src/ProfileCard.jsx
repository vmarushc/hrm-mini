const STATUS_LABEL = { active: 'Работает', terminated: 'Уволен' }

// Карточка сотрудника: инициалы + основные поля.
function ProfileCard({ employee, teamName }) {
  const initials = employee.full_name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const rows = [
    ['Должность', employee.position],
    ['Отдел', employee.department],
    ['Команда', teamName || '—'],
    ['Грейд', employee.grade || '—'],
    ['Email', employee.email],
    ['Дата найма', employee.hire_date || '—'],
    ['Статус', STATUS_LABEL[employee.status] || employee.status],
  ]

  return (
    <div className="profile card">
      <div className="profile-head">
        <div className="avatar">{initials}</div>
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
