import { useState } from 'react'
import { login } from './api'

function Login({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await login(email, password)
      onLogin()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="login">
      <h1>Mini HRM — Вход</h1>
      <form className="login-form" onSubmit={handleSubmit}>
        <input type="email" placeholder="Email" value={email}
               onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Пароль" value={password}
               onChange={(e) => setPassword(e.target.value)} required />
        <button type="submit">Войти</button>
      </form>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

export default Login
