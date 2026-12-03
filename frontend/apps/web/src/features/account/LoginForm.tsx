'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { type FormEvent, useEffect, useState } from 'react'

import { useRouter } from '~/i18n/navigation'
import { HttpError } from '~/lib/django-browser'

import { type AccountErrorKey, loginErrorKey } from './account-errors'
import {
  AccountAction,
  AccountField,
  AccountPasswordField,
} from './AccountControls'
import { signIn } from './browser-auth'
import { sessionQuery, updateCachedSession } from './session-query'

/** 只提交给 Django，账号信息经会话查询提供给页头。 */
export function LoginForm({ destination }: { destination: string }) {
  const t = useTranslations('account')
  const session = useQuery(sessionQuery)
  const client = useQueryClient()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<AccountErrorKey | null>(null)

  useEffect(() => {
    if (session.data) router.replace(destination)
  }, [destination, router, session.data])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || session.data !== null) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setMessage(null)
    try {
      const user = await signIn(
        String(fields.get('email')).trim(),
        String(fields.get('password')),
      )
      await updateCachedSession(client, user)
    } catch (error) {
      if (error instanceof HttpError && error.status === 403)
        await session.refetch()
      setMessage(loginErrorKey(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <AccountField
        id="login-email"
        label={t('email')}
        name="email"
        type="email"
        autoComplete="username"
        maxLength={254}
        required
        readOnly={busy}
      />
      <AccountPasswordField
        label={t('password')}
        id="login-password"
        name="password"
        autoComplete="current-password"
        required
        readOnly={busy}
      />
      {message && (
        <p role="alert" className="text-sm text-error">
          {t(`errors.${message}`)}
        </p>
      )}
      {session.isError ? (
        <>
          <p role="alert" className="text-sm text-error">
            {t('login.checkFailed')}
          </p>
          <AccountAction
            type="button"
            variant="secondary"
            disabled={session.isFetching}
            onClick={() => void session.refetch()}
          >
            {t('login.reconnect')}
          </AccountAction>
        </>
      ) : (
        <AccountAction type="submit" disabled={busy || session.data !== null}>
          {t(busy ? 'login.submitting' : 'login.title')}
        </AccountAction>
      )}
    </form>
  )
}
