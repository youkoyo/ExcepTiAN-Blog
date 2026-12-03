// 浏览器统一处理 Django 的同源请求、CSRF 和错误响应。
type JsonRequest = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: Record<string, unknown> | FormData
  headers?: HeadersInit
  signal?: AbortSignal
  timeout?: number
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly payload: unknown = null,
  ) {
    super(`HTTP ${status}`)
    this.name = 'HttpError'
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function requestSameOrigin(
  path: `/${string}`,
  options: JsonRequest = {},
) {
  const { method = 'GET', body, signal, timeout = 8000 } = options
  const headers = new Headers(options.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  // multipart 的 boundary 由浏览器写入，JSON 才需要手动指定 Content-Type。
  const payload = body instanceof FormData ? body : JSON.stringify(body)
  if (typeof payload === 'string')
    headers.set('Content-Type', 'application/json')
  if (method !== 'GET') {
    // Read at request time because Django rotates the token after login.
    const csrfToken = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1]
    if (!csrfToken) throw new HttpError(403)
    headers.set('X-CSRFToken', csrfToken)
  }

  // 请求可被页面主动取消，也会在超时后自动结束。JSON 和 SSE 走同一同源策略。
  const deadline = AbortSignal.timeout(timeout)
  return fetch(path, {
    method,
    headers,
    body: payload,
    credentials: 'same-origin',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  })
}

export async function requestJson(
  path: `/${string}`,
  options: JsonRequest = {},
) {
  return readJsonResponse(await requestSameOrigin(path, options))
}

/** Decode Django JSON responses, including HTTP errors returned before a stream starts. */
export async function readJsonResponse(response: Response) {
  // 204 等响应可能没有 JSON。保留 unknown，让调用方根据自己的接口契约检查数据。
  const payload: unknown = response.headers
    .get('content-type')
    ?.includes('application/json')
    ? await response.json()
    : null
  if (!response.ok) throw new HttpError(response.status, payload)
  return payload
}
