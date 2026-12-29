import type { ReactNode } from 'react'

// Единое пустое состояние для любых экранов: белая подложка на всю ширину,
// сообщение по центру. Используется везде, где нет данных.
function EmptyState({ icon = '📭', title, hint, children }:
  { icon?: string; title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="empty-state card">
      <div className="empty-icon" aria-hidden>{icon}</div>
      <div className="empty-title">{title}</div>
      {hint && <div className="empty-hint muted">{hint}</div>}
      {children}
    </div>
  )
}

export default EmptyState
