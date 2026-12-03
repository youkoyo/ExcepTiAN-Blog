'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { StyledButton } from '~/components/ui/button'
import { Link } from '~/i18n/navigation'

import { LOGIN_PATH } from './paths'
import { sessionQuery } from './session-query'

/** Announce the current operation while its account or page data is loading. */
export function AccountLoading({ children }: { children: string }) {
  return (
    <p
      role="status"
      className="my-8 flex items-center gap-2 text-sm text-base-content/70"
    >
      <span className="loading loading-spinner loading-xs" aria-hidden="true" />
      {children}
    </p>
  )
}

/** Mount private queries only after the shared browser session has resolved. */
export function AccountAccess({
  destination,
  signedOutMessage,
  signedOutPreview,
  children,
}: {
  destination: string
  signedOutMessage: string
  signedOutPreview?: ReactNode
  children: (email: string) => ReactNode
}) {
  const t = useTranslations('account')
  const session = useQuery(sessionQuery)

  if (session.data) return children(session.data.email)
  if (session.isPending) return <AccountLoading>{t('checking')}</AccountLoading>
  if (session.isError) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert">{t('login.checkFailed')}</p>
        <StyledButton
          variant="secondary"
          disabled={session.isFetching}
          onClick={() => void session.refetch()}
        >
          {t('retry')}
        </StyledButton>
      </div>
    )
  }
  return (
    <>
      {signedOutPreview}
      <div className="flex flex-wrap items-center gap-3">
        <p>{signedOutMessage}</p>
        <Link
          href={{ pathname: LOGIN_PATH, query: { next: destination } }}
          className="shiro-link--underline font-medium"
        >
          {t('login.title')}
        </Link>
      </div>
    </>
  )
}
