import { getLocale, getTranslations } from 'next-intl/server'

import { NormalContainer } from '~/components/layout/container/Normal'
import { STUDIO_PATH } from '~/features/studio/paths'
import {
  readStudioFilters,
  type StudioSearchParams,
} from '~/features/studio/studio-list'
import { StudioList } from '~/features/studio/StudioList'
import { getPathname } from '~/i18n/navigation'

export async function generateMetadata() {
  const t = await getTranslations('studio')
  return { title: t('title'), robots: { index: false, follow: false } }
}

/** 服务端渲染工作台框架，账号确认后由浏览器同源请求私有稿件。 */
export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<StudioSearchParams>
}) {
  const [query, locale, t] = await Promise.all([
    searchParams,
    getLocale(),
    getTranslations('studio'),
  ])

  return (
    <NormalContainer>
      <header className="mb-5">
        <h1 className="text-3xl font-medium">{t('title')}</h1>
      </header>
      <StudioList
        filters={readStudioFilters(query)}
        formAction={getPathname({ href: STUDIO_PATH, locale })}
      />
    </NormalContainer>
  )
}
