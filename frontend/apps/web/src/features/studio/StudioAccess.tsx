'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { AccountAccess } from '~/features/account/AccountAccess'

export { AccountLoading as StudioLoading } from '~/features/account/AccountAccess'

/** A confirmed browser session is required before mounting a private studio view. */
export function StudioAccess({
  destination,
  children,
}: {
  destination: string
  children: (email: string) => ReactNode
}) {
  const t = useTranslations('studio')
  return (
    <AccountAccess
      destination={destination}
      signedOutMessage={t('signInRequired')}
    >
      {children}
    </AccountAccess>
  )
}
