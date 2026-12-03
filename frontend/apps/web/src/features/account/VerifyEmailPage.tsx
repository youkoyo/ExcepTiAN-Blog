'use client'

// Inspect the credential on arrival and only consume it after explicit confirmation.

import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

import { Link } from '~/i18n/navigation'
import { HttpError } from '~/lib/django-browser'

import { AccountAction } from './AccountControls'
import { AccountFrame } from './AccountFrame'
import {
  confirmEmailVerification,
  inspectEmailVerification,
} from './browser-auth'
import { LOGIN_PATH } from './paths'
import { useEmailCredential } from './useEmailCredential'

type VerificationStep =
  | { kind: 'missing' | 'checking' | 'invalid' | 'retry' }
  | { kind: 'complete'; signedIn: boolean }
  | { kind: 'ready' | 'submitting'; email: string }

const emailKeyPattern = /^[\w:-]{1,256}$/

function failureStep(error: unknown): VerificationStep {
  // allauth uses the same response for invalid, expired and already used keys.
  if (error instanceof HttpError && [400, 409, 410].includes(error.status)) {
    return { kind: 'invalid' }
  }
  return { kind: 'retry' }
}

function VerificationContent({ credential }: { credential: string | null }) {
  const t = useTranslations('account')
  // Restrict the key to allauth's URL-safe format before using it in a header.
  const validFormat = credential !== null && emailKeyPattern.test(credential)
  const [step, setStep] = useState<VerificationStep>(() => ({
    kind:
      credential === null ? 'missing' : validFormat ? 'checking' : 'invalid',
  }))
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (credential === null || !validFormat) return
    const controller = new AbortController()
    const { signal } = controller
    void inspectEmailVerification(credential, signal).then(
      (email) => {
        if (!signal.aborted) setStep({ kind: 'ready', email })
      },
      (error) => {
        if (!signal.aborted) setStep(failureStep(error))
      },
    )
    return () => controller.abort()
  }, [credential, validFormat, attempt])

  async function confirm() {
    if (credential === null || step.kind !== 'ready') return
    setStep({ kind: 'submitting', email: step.email })
    try {
      const result = await confirmEmailVerification(credential)
      setStep({ kind: 'complete', signedIn: result.signedIn })
    } catch (error) {
      setStep(failureStep(error))
    }
  }

  if (step.kind === 'checking') {
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-sm text-base-content/70"
      >
        <span
          className="loading loading-spinner loading-xs"
          aria-hidden="true"
        />
        {t('verify.checking')}
      </p>
    )
  }

  if (step.kind === 'ready' || step.kind === 'submitting') {
    return (
      <>
        <p className="text-sm leading-6 text-base-content/70">
          {t('verify.prompt')}
          <strong
            className="mt-1 block font-semibold wrap-anywhere text-foreground"
            dir="ltr"
          >
            {step.email}
          </strong>
        </p>
        <AccountAction
          type="button"
          disabled={step.kind === 'submitting'}
          onClick={() => void confirm()}
        >
          {step.kind === 'submitting' ? (
            <>
              <span
                className="loading loading-spinner loading-xs"
                aria-hidden="true"
              />
              {t('verify.submitting')}
            </>
          ) : (
            t('verify.action')
          )}
        </AccountAction>
      </>
    )
  }

  if (step.kind === 'retry') {
    return (
      <>
        <p role="alert" className="text-sm leading-6 text-base-content/70">
          {t('verify.failed')}
        </p>
        <AccountAction
          type="button"
          variant="secondary"
          onClick={() => {
            setStep({ kind: 'checking' })
            setAttempt((previous) => previous + 1)
          }}
        >
          {t('retry')}
        </AccountAction>
      </>
    )
  }

  const complete = step.kind === 'complete'
  const returnHome = complete && step.signedIn
  const result = complete
    ? 'complete'
    : step.kind === 'missing'
      ? 'missing'
      : 'invalid'
  return (
    <>
      <div className="space-y-2" role={complete ? 'status' : 'alert'}>
        <h2 className="font-semibold">{t(`verify.${result}Title`)}</h2>
        <p className="text-sm leading-6 text-base-content/70">
          {t(`verify.${result}Description`)}
        </p>
      </div>
      <Link
        className="shiro-link--underline inline-block"
        href={returnHome ? '/' : LOGIN_PATH}
      >
        {t(
          returnHome
            ? 'verify.home'
            : complete
              ? 'verify.signIn'
              : 'backToLogin',
        )}
      </Link>
    </>
  )
}

export default function VerifyEmailPage() {
  const t = useTranslations('account.verify')
  const key = useEmailCredential()
  return (
    <AccountFrame title={t('title')}>
      <div className="space-y-5">
        {key === undefined ? (
          <p role="status">{t('checking')}</p>
        ) : (
          <VerificationContent key={key} credential={key} />
        )}
      </div>
    </AccountFrame>
  )
}
