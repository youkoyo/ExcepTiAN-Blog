import { getTranslations } from 'next-intl/server'

import { NormalContainer } from '~/components/layout/container/Normal'
import { LibraryList } from '~/features/library/LibraryList'
import { readLibraryFilters } from '~/features/library/paths'

export async function generateMetadata() {
  const t = await getTranslations('library')
  return { title: t('title'), robots: { index: false, follow: false } }
}

/** Render the archive shell on the server and read personal entries after sign-in. */
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [query, t] = await Promise.all([
    searchParams,
    getTranslations('library'),
  ])
  return (
    <NormalContainer className="pb-10 sm:pb-16">
      <header className="mb-5">
        <h1 className="text-3xl font-medium tracking-tight">{t('title')}</h1>
      </header>
      <LibraryList filters={readLibraryFilters(query)} />
    </NormalContainer>
  )
}
