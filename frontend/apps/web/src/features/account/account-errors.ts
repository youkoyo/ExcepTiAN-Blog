import { HttpError, isRecord } from '~/lib/django-browser'

export type AccountErrorKey = keyof IntlMessages['account']['errors']

const fieldErrors = {
  email_taken: 'emailTaken',
  required: 'required',
  password_too_short: 'passwordShort',
  password_too_common: 'passwordCommon',
  password_entirely_numeric: 'passwordNumeric',
  password_too_similar: 'passwordSimilar',
} as const satisfies Record<string, AccountErrorKey>

/** allauth 的响应先检查形状，再按错误码选取站点翻译。 */
export function authErrorDetails(payload: unknown) {
  return isRecord(payload) && Array.isArray(payload.errors)
    ? payload.errors.filter(isRecord)
    : []
}

export function formErrorKeys(error: unknown): AccountErrorKey[] {
  if (error instanceof HttpError) {
    if (error.status === 429) return ['tooManyRequests']
    if (error.status === 409) return ['alreadySignedIn']
    if (error.status === 400) {
      const keys = new Set<AccountErrorKey>()
      for (const { code, param } of authErrorDetails(error.payload)) {
        if (code === 'invalid' && param === 'email') keys.add('emailInvalid')
        if (typeof code === 'string' && Object.hasOwn(fieldErrors, code)) {
          keys.add(fieldErrors[code as keyof typeof fieldErrors])
        }
      }
      if (keys.size) return [...keys]
    }
  }
  return ['submitFailed']
}

export function loginErrorKey(error: unknown): AccountErrorKey {
  if (error instanceof HttpError) {
    const { status, payload } = error
    const data = isRecord(payload) && isRecord(payload.data) ? payload.data : {}
    const isRateLimited = authErrorDetails(payload).some(
      ({ code }) => code === 'too_many_login_attempts',
    )
    if (status === 429 || isRateLimited) return 'tooManyLoginAttempts'
    if (
      status === 401 &&
      Array.isArray(data.flows) &&
      data.flows.some(
        (flow) =>
          isRecord(flow) &&
          flow.id === 'verify_email' &&
          flow.is_pending === true,
      )
    ) {
      return 'emailUnverified'
    }
    if (status === 400 || status === 401) return 'credentialsInvalid'
    if (status === 403) return 'signinExpired'
  }
  return 'signinFailed'
}
