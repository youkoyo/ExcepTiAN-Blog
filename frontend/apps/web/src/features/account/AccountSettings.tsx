'use client'

import { useTranslations } from 'next-intl'

import { AccountAccess } from './AccountAccess'
import { SETTINGS_PATH } from './paths'
import { PersonalizationSettings } from './PersonalizationSettings'
import { ProfileSettings } from './ProfileSettings'

/** The server supplies only a page shell. Each account gets a fresh form and private queries. */
export function AccountSettings() {
  const t = useTranslations('account.settings')
  return (
    <AccountAccess
      destination={SETTINGS_PATH}
      signedOutMessage={t('signInRequired')}
    >
      {(email) => (
        <div key={email} className="space-y-4">
          <p className="w-fit max-w-full rounded-full border border-border px-3 py-1.5 text-sm text-base-content/75 wrap-anywhere">
            <bdi>{email}</bdi>
          </p>
          <ProfileSettings email={email} />
          <PersonalizationSettings email={email} />
        </div>
      )}
    </AccountAccess>
  )
}
