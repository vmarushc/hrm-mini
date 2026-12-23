// Тонкий слой над fetch: токен, заголовок Authorization, обработка 401.

const API = '/api'

export const getToken = () => localStorage.getItem('token')
export const setToken = (t: string) => localStorage.setItem('token', t)
export const clearToken = () => localStorage.removeItem('token')

export class UnauthorizedError extends Error {
  constructor() { super('UNAUTHORIZED') }
}

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers)
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(`${API}${path}`, { ...options, headers })
  if (res.status === 401) {
    clearToken()
    throw new UnauthorizedError()
  }
  return res
}

// Удобные обёртки JSON-запросов.
export async function apiGet<T>(path: string): Promise<T> {
  const res = await apiFetch(path)
  if (!res.ok) throw new Error(`Ошибка запроса: ${res.status}`)
  return res.json() as Promise<T>
}

export async function apiSend<T>(path: string, method: string, body: unknown): Promise<T> {
  const res = await apiFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Ошибка запроса: ${res.status}`)
  return res.json() as Promise<T>
}

export async function login(email: string, password: string): Promise<void> {
  const body = new URLSearchParams({ username: email.trim().toLowerCase(), password })
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) throw new Error('Неверный email или пароль')
  const data = (await res.json()) as { access_token: string }
  setToken(data.access_token)
}
