// Interpret the upstream allauth browser contract at the network boundary.
import { HttpError, isRecord, requestJson } from '~/lib/django-browser'

export const AUTH_BASE = '/_allauth/browser/v1/auth'
const SESSION_URL = `${AUTH_BASE}/session`
const VERIFY_EMAIL_URL = `${AUTH_BASE}/email/verify`

export type SessionUser = {
  email: string
  canAccessAdmin: boolean
  canManageAgent: boolean
}

function parseUser(payload: unknown): SessionUser {
  // 管理入口仅接受后端返回的布尔值，旧会话响应没有该字段时默认隐藏。
  if (isRecord(payload) && isRecord(payload.data)) {
    const { user } = payload.data
    if (isRecord(user) && typeof user.email === 'string') {
      return {
        email: user.email,
        canAccessAdmin:
          isRecord(payload.meta) && payload.meta.can_access_admin === true,
        canManageAgent:
          isRecord(payload.meta) && payload.meta.can_manage_agent === true,
      }
    }
  }
  throw new Error('Invalid allauth session response')
}

function hasAuthenticationState(payload: unknown, authenticated: boolean) {
  return (
    isRecord(payload) &&
    isRecord(payload.meta) &&
    payload.meta.is_authenticated === authenticated
  )
}

export function isAnonymousSession(error: unknown) {
  // 只有状态码和 allauth 的 meta 一致时，才把 401 视为正常的匿名状态。
  return (
    error instanceof HttpError &&
    error.status === 401 &&
    hasAuthenticationState(error.payload, false)
  )
}

export async function fetchSession(signal?: AbortSignal) {
  try {
    return parseUser(await requestJson(SESSION_URL, { signal }))
  } catch (error) {
    // allauth sends 401 for an anonymous session and still issues the CSRF cookie.
    if (isAnonymousSession(error)) return null
    throw error
  }
}

export async function signIn(email: string, password: string) {
  try {
    return parseUser(
      await requestJson(`${AUTH_BASE}/login`, {
        method: 'POST',
        body: { email, password },
      }),
    )
  } catch (error) {
    // Another same-origin tab may have established a session before this submission.
    if (error instanceof HttpError && error.status === 409) {
      const user = await fetchSession()
      if (user) return user
    }
    throw error
  }
}

export async function signOut() {
  try {
    await requestJson(SESSION_URL, { method: 'DELETE' })
  } catch (error) {
    // A successful logout returns the same anonymous 401 as GET /auth/session.
    if (isAnonymousSession(error)) return
    throw error
  }
  throw new Error('Expected the allauth session to end')
}

export async function inspectEmailVerification(
  key: string,
  signal: AbortSignal,
) {
  // The read-only check supplies both the address for confirmation and the CSRF cookie.
  const payload = await requestJson(VERIFY_EMAIL_URL, {
    headers: { 'X-Email-Verification-Key': key },
    signal,
  })
  if (
    isRecord(payload) &&
    isRecord(payload.data) &&
    typeof payload.data.email === 'string'
  ) {
    return payload.data.email
  }
  throw new Error('Invalid allauth email verification response')
}

export async function confirmEmailVerification(key: string) {
  try {
    const payload = await requestJson(VERIFY_EMAIL_URL, {
      method: 'POST',
      body: { key },
    })
    if (hasAuthenticationState(payload, true)) return { signedIn: true }
  } catch (error) {
    // allauth returns 401 after a successful confirmation if the browser remains signed out.
    if (isAnonymousSession(error)) return { signedIn: false }
    throw error
  }
  throw new Error('Invalid allauth email confirmation response')
}
