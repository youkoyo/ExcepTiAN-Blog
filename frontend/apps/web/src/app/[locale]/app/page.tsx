import { getTranslations } from 'next-intl/server'

import { NormalContainer } from '~/components/layout/container/Normal'
import { Recommendations } from '~/features/recommendations/Recommendations'

export async function generateMetadata() {
  const t = await getTranslations('recommendations')
  return { title: t('title'), robots: { index: false, follow: false } }
}

/** Serve a localized shell without embedding the reader's recommendation history. */
export default async function RecommendationsPage() {
  const t = await getTranslations('recommendations')
  return (
    <NormalContainer className="pb-10 sm:pb-16">
      <header>
        <h1 className="text-3xl font-medium tracking-tight">{t('title')}</h1>
      </header>
      <Recommendations />
    </NormalContainer>
  )
}
