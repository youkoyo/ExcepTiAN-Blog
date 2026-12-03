import { ASSISTANT_PATH } from '../assistant/types'
import { libraryReturnPath } from '../library/paths'
import { studioReturnPath } from '../studio/paths'

// Define the implemented account route once for router and navigation links.
export const LOGIN_PATH = '/auth/login'
export const VERIFY_EMAIL_PATH = '/auth/verify-email'
export const REGISTER_PATH = '/auth/register'
export const FORGOT_PATH = '/auth/password/forgot'
export const RESET_PATH = '/auth/password/reset'
export const SETTINGS_PATH = '/app/settings'
export const RECOMMENDATIONS_PATH = '/app'
export const REPLY_INBOX_PATH = '/app/notifications'

/** 登录仅接受实现过的站内回跳目标。 */
export function loginReturnPath(value: unknown) {
  if (value === SETTINGS_PATH) return SETTINGS_PATH
  if (value === RECOMMENDATIONS_PATH) return RECOMMENDATIONS_PATH
  if (value === REPLY_INBOX_PATH) return REPLY_INBOX_PATH
  if (value === ASSISTANT_PATH) return ASSISTANT_PATH
  return (
    studioReturnPath(value) ??
    libraryReturnPath(value) ??
    (typeof value === 'string' && /^\/blog\/[\w-]{1,90}#comments$/.test(value)
      ? value
      : undefined)
  )
}
