import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'

import { NormalContainer } from '~/components/layout/container/Normal'
import { ArticleSectionNav } from '~/components/modules/post/ArticleSectionNav'
import { PostItemComposer } from '~/components/modules/post/PostItemComposer'
import { ArchivePostPagination } from '~/components/modules/post/PostPagination'
import { PublicationListControls } from '~/components/modules/post/PublicationListControls'
import { NothingFound } from '~/components/modules/shared/NothingFound'
import { BackToTopFAB } from '~/components/ui/fab'
import { OnlyDesktop } from '~/components/ui/viewport'
import { getPathname, Link } from '~/i18n/navigation'
import {
  DjangoPublicError,
  getDjangoContents,
  getDjangoTags,
  maxDjangoSearchLength,
} from '~/lib/django-public'
import { archiveLabels } from '~/lib/django-public/list-labels'
import {
  type PublicationListFilters,
  publicationListHref,
  type PublicationListQuery,
  readPublicationListQuery,
} from '~/lib/django-public/list-query'

const articlePageSize = 10
const articleListHref = (filters: PublicationListFilters) =>
  publicationListHref('/blog', filters)

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t] = await Promise.all([
    getLocale(),
    getTranslations('common'),
  ])
  return {
    title: t('page_title_posts'),
    alternates: { canonical: getPathname({ href: '/blog', locale }) },
  }
}

export default async function ArticleListPage({
  searchParams,
}: {
  searchParams: Promise<PublicationListQuery>
}) {
  const query = await searchParams
  const parsed = readPublicationListQuery(query)
  const digest = query.source === 'digest'
  const filters: PublicationListFilters = {
    ...parsed.filters,
    source: digest ? 'digest' : undefined,
  }
  const { queryTooLong, badTag } = parsed
  const invalidFilters = queryTooLong || badTag
  // A tags outage must not take down the publication list or its search box.
  const [list, tags, locale, t, tError] = await Promise.all([
    invalidFilters
      ? null
      : getDjangoContents('article', {
          page: filters.page,
          pageSize: articlePageSize,
          q: filters.q,
          tag: filters.tag,
          source: digest ? 'digest' : 'community',
        }).catch((error: unknown) => ({ error })),
    getDjangoTags().catch(() => null),
    getLocale(),
    getTranslations('common'),
    getTranslations('error'),
  ])

  const title = t('page_title_posts')
  const activeHref = articleListHref(filters)
  const retryHref = getPathname({ href: activeHref, locale })
  const firstPageHref = articleListHref({ ...filters, page: 1 })
  const labels =
    archiveLabels[locale as keyof typeof archiveLabels] ?? archiveLabels.zh
  const sectionTitle = digest ? labels.aiDigests : labels.communityArticles
  const page = list && 'entries' in list ? list : null
  const failed = list !== null && 'error' in list
  const error = failed ? list.error : null
  const pageMissing = error instanceof DjangoPublicError && error.status === 404

  return (
    <NormalContainer>
      <header className="mb-5">
        <h1 className="text-3xl font-medium">{title}</h1>
      </header>

      <ArticleSectionNav
        label={labels.articleSections}
        active={digest ? 1 : 0}
        sections={[
          {
            label: labels.communityArticles,
            href: articleListHref({ ...filters, source: undefined, page: 1 }),
          },
          {
            label: labels.aiDigests,
            href: articleListHref({ ...filters, source: 'digest', page: 1 }),
          },
        ]}
      />

      <PublicationListControls
        filters={filters}
        matchedIds={page?.entries.map(({ id }) => id)}
        tags={tags ?? []}
        tagsFailed={tags === null}
        labels={labels}
        maxSearchLength={maxDjangoSearchLength}
        formAction={getPathname({ href: '/blog', locale })}
        clearHref={
          filters.q || filters.tag || invalidFilters
            ? articleListHref({ ...filters, q: '', tag: '', page: 1 })
            : undefined
        }
      />

      {invalidFilters && (
        <p role="alert" className="mt-6 text-sm text-error">
          {queryTooLong ? labels.queryTooLong : labels.badTag}
        </p>
      )}

      {failed && (
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-error">
            {pageMissing ? labels.pageMissing : tError('500_description')}
          </p>
          {pageMissing ? (
            <Link href={firstPageHref} className="shiro-link--underline">
              {labels.firstPage}
            </Link>
          ) : (
            <a href={retryHref} className="shiro-link--underline">
              {tError('refresh')}
            </a>
          )}
        </div>
      )}

      {page && (
        <>
          {page.entries.length > 0 ? (
            <ul aria-label={sectionTitle} className="divide-y divide-border">
              {page.entries.map((entry, index) => (
                <PostItemComposer
                  key={entry.id}
                  entry={entry}
                  index={index}
                  tagLinks={entry.tags.map(({ id, name, slug }) => ({
                    id,
                    name,
                    href: articleListHref({ ...filters, tag: slug, page: 1 }),
                  }))}
                />
              ))}
            </ul>
          ) : filters.q || filters.tag ? (
            <NothingFound />
          ) : (
            <p className="mt-8 text-sm text-base-content/70">
              {digest ? labels.emptyAiDigests : labels.emptyCommunityArticles}
            </p>
          )}
          <ArchivePostPagination
            label={labels.pagination}
            previousLabel={labels.previous}
            nextLabel={labels.next}
            previousHref={
              page.hasPrevious && filters.page > 1
                ? articleListHref({ ...filters, page: filters.page - 1 })
                : undefined
            }
            nextHref={
              page.hasNext
                ? articleListHref({ ...filters, page: filters.page + 1 })
                : undefined
            }
          />
        </>
      )}

      <OnlyDesktop>
        <BackToTopFAB />
      </OnlyDesktop>
    </NormalContainer>
  )
}
