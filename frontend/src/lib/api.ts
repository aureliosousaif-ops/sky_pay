/**
 * Cliente HTTP da API SKY TECH PAY.
 * - Access token só em memória; refresh token em cookie httpOnly (inacessível ao JS).
 * - Em 401, tenta renovar a sessão uma vez e repete a requisição.
 */
export class ApiError extends Error {
  status: number
  code?: string
  fields?: Record<string, string[]>

  constructor(status: number, message: string, code?: string, fields?: Record<string, string[]>) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

const BASE = import.meta.env.VITE_API_URL ?? ''

let accessToken: string | null = null
let refreshing: Promise<string | null> | null = null
const listeners = new Set<(token: string | null) => void>()

export function setAccessToken(token: string | null) {
  accessToken = token
  listeners.forEach((fn) => fn(token))
}

export function onTokenChange(fn: (token: string | null) => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function refreshSession(): Promise<string | null> {
  if (!refreshing) {
    refreshing = fetch(`${BASE}/api/auth/refresh/`, { method: 'POST', credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return null
        const data = await res.json()
        return data.access as string
      })
      .catch(() => null)
      .finally(() => {
        setTimeout(() => (refreshing = null), 0)
      })
  }
  const token = await refreshing
  setAccessToken(token)
  return token
}

export function flattenErrors(data: unknown): { message: string; fields?: Record<string, string[]> } {
  if (!data || typeof data !== 'object') return { message: 'Erro inesperado.' }
  const obj = data as Record<string, unknown>
  if (typeof obj.detail === 'string') return { message: obj.detail }
  if (Array.isArray(obj.detail)) return { message: String(obj.detail[0]) }
  const fields: Record<string, string[]> = {}
  const walk = (value: unknown, prefix: string) => {
    if (Array.isArray(value)) fields[prefix] = value.map(String)
    else if (value && typeof value === 'object')
      Object.entries(value).forEach(([k, v]) => walk(v, prefix ? `${prefix}.${k}` : k))
    else if (value != null) fields[prefix] = [String(value)]
  }
  walk(obj, '')
  const first = Object.entries(fields)[0]
  const label = first && first[0] && first[0] !== 'non_field_errors' ? `${first[0]}: ` : ''
  return { message: first ? `${label}${first[1][0]}` : 'Dados inválidos.', fields }
}

type Options = Omit<RequestInit, 'body'> & { body?: unknown; auth?: boolean; raw?: boolean }

export async function api<T = unknown>(path: string, options: Options = {}, retry = true): Promise<T> {
  const { body, auth = true, raw, headers, ...rest } = options
  const h = new Headers(headers)
  if (body !== undefined && !(body instanceof FormData)) h.set('Content-Type', 'application/json')
  if (auth && accessToken) h.set('Authorization', `Bearer ${accessToken}`)
  const res = await fetch(`${BASE}${path}`, {
    ...rest,
    headers: h,
    credentials: 'include',
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  })
  if (res.status === 401 && auth && retry && !path.startsWith('/api/auth/')) {
    const token = await refreshSession()
    if (token) return api<T>(path, options, false)
  }
  if (!res.ok) {
    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      /* resposta sem corpo */
    }
    const { message, fields } = flattenErrors(data)
    const code = data && typeof data === 'object' ? ((data as Record<string, unknown>).code as string | undefined) : undefined
    throw new ApiError(res.status, res.status >= 500 && !data ? 'Servidor indisponível. Tente novamente.' : message, code, fields)
  }
  if (raw) return res as unknown as T
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/** Download autenticado (CSV, PDF). */
export async function download(path: string, filename: string) {
  const res = await api<Response>(path, { raw: true })
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export type Paginated<T> = { count: number; next: string | null; previous: string | null; results: T[] }

export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') search.set(k, String(v))
  })
  const s = search.toString()
  return s ? `?${s}` : ''
}
