import { getTranslations } from 'next-intl/server'

import { NormalContainer } from '~/components/layout/container/Normal'
import { AccountSettings } from '~/features/account/AccountSettings'

export async function generateMetadata() {
  const t = await getTranslations('account.settings')
  return { title: t('title'), robots: { index: false, follow: false } }
}

/** The localized page is rendered without embedding session or profile data. */
export default async function SettingsPage() {
  const t = await getTranslations('account.settings')
  return (
    <NormalContainer className="space-y-5 pb-10 sm:pb-16">
      <header>
        <h1 className="text-3xl font-medium tracking-tight">{t('title')}</h1>
      </header>
      <AccountSettings />
    </NormalContainer>
  )
}
