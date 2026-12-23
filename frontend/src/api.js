// Обёртка над fetch: хранит токен, добавляет заголовок Authorization,
// обрабатывает истёкший/битый токен (401).

const API = '/api'

export const getToken = () => localStorage.getItem('token')
export const setToken = (t) => localStorage.setItem('token', t)
export const clearToken = () => localStorage.removeItem('token')

// Основной запрос к API. Автоматически подставляет Bearer-токен.
// При 401 чистит токен и бросает ошибку — App покажет экран логина.
export async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) }
  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(`${API}${path}`, { ...options, headers })
  if (res.status === 401) {
    clearToken()
    throw new Error('UNAUTHORIZED')
  }
  return res
}

// Логин: OAuth2 требует form-data (не JSON) с полями username/password.
export async function login(email, password) {
  // Нормализуем email (регистр/пробелы), пароль оставляем как есть.
  const body = new URLSearchParams({ username: email.trim().toLowerCase(), password })
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) throw new Error('Неверный email или пароль')
  const data = await res.json()
  setToken(data.access_token)
  return data
}
