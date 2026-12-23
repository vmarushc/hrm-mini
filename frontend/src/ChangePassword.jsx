import { useState } from 'react'
import { apiFetch } from './api'

// Экран/модалка смены пароля. forced=true — обязательная смена (временный пароль).
function ChangePassword({ forced, onDone, onCancel }) {
  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError(null)
    if (pw1.length < 8) { setError('Минимум 8 символов'); return }
    if (pw1 !== pw2) { setError('Пароли не совпадают'); return }
    setBusy(true)
    try {
      const res = await apiFetch('/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ new_password: pw1 }),
      })
      if (!res.ok) throw new Error('Не удалось сменить пароль')
      onDone()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="login">
      <h1>Смена пароля</h1>
      {forced && <p className="muted">Вход по временному паролю. Придумайте постоянный пароль.</p>}
      <form className="login-form" onSubmit={submit}>
        <input type="password" placeholder="Новый пароль (мин. 8)" value={pw1}
               onChange={(e) => setPw1(e.target.value)} required />
        <input type="password" placeholder="Повторите пароль" value={pw2}
               onChange={(e) => setPw2(e.target.value)} required />
        <button type="submit" disabled={busy}>{busy ? '…' : 'Сохранить пароль'}</button>
        {!forced && <button type="button" className="btn-ghost" onClick={onCancel}>Отмена</button>}
      </form>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

export default ChangePassword
