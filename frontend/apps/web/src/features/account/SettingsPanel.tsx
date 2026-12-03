'use client'

import { useTranslations } from 'next-intl'
import type { PropsWithChildren } from 'react'
import { useId } from 'react'

import { StyledButton } from '~/components/ui/button'
import { HttpError } from '~/lib/django-browser'

/** Give each settings group its own heading and failure state within the Shiro layout. */
export function SettingsPanel({
  title,
  description,
  children,
}: PropsWithChildren<{
  title: string
  description: string
}>) {
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-5 rounded-2xl border border-border bg-base-100 px-4 py-5 sm:p-6"
    >
      <header className="space-y-1.5">
        <h2 id={headingId} className="text-xl font-medium tracking-tight">
          {title}
        </h2>
        <p className="text-sm leading-6 text-base-content/70">{description}</p>
      </header>
      {children}
    </section>
  )
}

export function SettingsReadError({
  error,
  retry,
  pending,
}: {
  error: unknown
  retry: () => void
  pending: boolean
}) {
  const t = useTranslations('account')
  const denied =
    error instanceof HttpError && (error.status === 401 || error.status === 403)
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <p role="alert" className="text-error">
        {t(denied ? 'settings.accessDenied' : 'settings.loadFailed')}
      </p>
      <StyledButton
        type="button"
        variant="secondary"
        disabled={pending}
        onClick={retry}
      >
        {t('retry')}
      </StyledButton>
    </div>
  )
}
