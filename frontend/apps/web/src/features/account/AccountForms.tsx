'use client'

// Account email forms use allauth's existing validation and CSRF lifecycle.
import { useTranslations } from 'next-intl'
import { type FormEvent, useEffect, useState } from 'react'

import { Link } from '~/i18n/navigation'
import { HttpError, requestJson } from '~/lib/django-browser'

import {
  type AccountErrorKey,
  authErrorDetails,
  formErrorKeys,
} from './account-errors'
import {
  AccountAction,
  AccountField,
  AccountPasswordField,
} from './AccountControls'
import { AccountFrame } from './AccountFrame'
import { AUTH_BASE, fetchSession, isAnonymousSession } from './browser-auth'
import { FORGOT_PATH, LOGIN_PATH } from './paths'
import { useEmailCredential } from './useEmailCredential'

const endpoints = {
  register: 'signup',
  forgot: 'password/request',
  reset: 'password/reset',
} as const

function AccountForm({
  kind,
  credential,
}: {
  kind: keyof typeof endpoints
  credential?: string
}) {
  const t = useTranslations('account')
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'invalid' | 'offline' | 'submitting' | 'done'
  >('loading')
  const [errors, setErrors] = useState<AccountErrorKey[]>([])
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const browser = new AbortController()
    const check =
      kind === 'reset'
        ? credential && /^[\w-]{1,256}$/.test(credential)
          ? requestJson(`${AUTH_BASE}/password/reset`, {
              signal: browser.signal,
              headers: { 'X-Password-Reset-Key': credential },
            })
          : Promise.reject(new HttpError(400))
        : fetchSession(browser.signal)
    void check.then(
      () => {
        if (!browser.signal.aborted) setStatus('ready')
      },
      (error) => {
        if (!browser.signal.aborted)
          setStatus(
            error instanceof HttpError && error.status === 400
              ? 'invalid'
              : 'offline',
          )
      },
    )
    return () => browser.abort()
  }, [kind, credential, attempt])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status !== 'ready') return
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '').trim()
    const password = String(fields.get('password') ?? '')
    if (kind === 'reset' && password !== fields.get('confirm')) {
      setErrors(['passwordMismatch'])
      return
    }
    setErrors([])
    setStatus('submitting')
    const body =
      kind === 'reset'
        ? { key: credential, password }
        : kind === 'register'
          ? { email, password }
          : { email }
    try {
      await requestJson(`${AUTH_BASE}/${endpoints[kind]}`, {
        method: 'POST',
        body,
      })
      setStatus('done')
    } catch (error) {
      if (kind !== 'forgot' && isAnonymousSession(error)) {
        setStatus('done')
        return
      }
      if (
        kind === 'reset' &&
        error instanceof HttpError &&
        error.status === 400 &&
        authErrorDetails(error.payload).some(({ param }) => param === 'key')
      ) {
        setStatus('invalid')
        return
      }
      if (error instanceof HttpError && error.status === 403) {
        setStatus('offline')
        return
      }
      setErrors(formErrorKeys(error))
      setStatus('ready')
    }
  }

  function retry() {
    setStatus('loading')
    setAttempt((previous) => previous + 1)
  }

  return (
    <AccountFrame
      title={t(`${kind}.title`)}
      description={kind === 'reset' ? undefined : t(`${kind}.description`)}
      footer={
        kind === 'register' ? (
          <p>
            <span className="mr-2 text-base-content/70">
              {t('register.existingAccount')}
            </span>
            <Link
              href={LOGIN_PATH}
              className="shiro-link--underline font-medium"
            >
              {t('login.title')}
            </Link>
          </p>
        ) : (
          <Link href={LOGIN_PATH} className="shiro-link--underline font-medium">
            {t('backToLogin')}
          </Link>
        )
      }
    >
      <div className="space-y-5">
        {status === 'invalid' && (
          <p role="alert">
            {t('reset.invalid')}
            <Link className="ml-2 underline" href={FORGOT_PATH}>
              {t('reset.resend')}
            </Link>
          </p>
        )}
        {status === 'offline' && (
          <div className="space-y-4">
            <p role="alert">{t('errors.checkFailed')}</p>
            <AccountAction type="button" variant="secondary" onClick={retry}>
              {t('retry')}
            </AccountAction>
          </div>
        )}
        {status === 'loading' && (
          <p role="status" className="flex items-center gap-2">
            <span
              className="loading loading-spinner loading-xs"
              aria-hidden="true"
            />
            {t('checking')}
          </p>
        )}
        {status === 'done' && (
          <p role="status" className="leading-7 text-base-content/70">
            {t(`${kind}.done`)}
          </p>
        )}
        {(status === 'ready' || status === 'submitting') && (
          <form className="space-y-5" onSubmit={submit}>
            {kind !== 'reset' && (
              <AccountField
                id={`${kind}-email`}
                label={t('email')}
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
              />
            )}
            {kind !== 'forgot' && (
              <AccountPasswordField
                id={`${kind}-password`}
                label={t(kind === 'reset' ? 'reset.label' : 'password')}
                name="password"
                autoComplete="new-password"
                required
              />
            )}
            {kind === 'reset' && (
              <AccountPasswordField
                id="reset-confirm-password"
                label={t('reset.confirmLabel')}
                name="confirm"
                autoComplete="new-password"
                required
              />
            )}
            {errors.length > 0 && (
              <p role="alert" className="text-sm text-error">
                {errors.map((key) => t(`errors.${key}`)).join(' ')}
              </p>
            )}
            <AccountAction type="submit" disabled={status === 'submitting'}>
              {status === 'submitting' && (
                <span
                  className="loading loading-spinner loading-xs"
                  aria-hidden="true"
                />
              )}
              <span>{t(`${kind}.action`)}</span>
            </AccountAction>
          </form>
        )}
      </div>
    </AccountFrame>
  )
}

export function RegisterPage() {
  return <AccountForm kind="register" />
}
export function ForgotPage() {
  return <AccountForm kind="forgot" />
}
export function ResetPage() {
  const t = useTranslations('account')
  const key = useEmailCredential()
  if (key === undefined) {
    return (
      <AccountFrame title={t('reset.title')}>
        <p role="status">{t('checking')}</p>
      </AccountFrame>
    )
  }
  return <AccountForm key={key} kind="reset" credential={key ?? ''} />
}
