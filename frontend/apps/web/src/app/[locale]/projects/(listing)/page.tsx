import { getLocale, getTranslations } from 'next-intl/server'

import { GitHubBrandIcon } from '~/components/icons/platform/GitHubBrandIcon'
import { WiderContainer } from '~/components/layout/container/Wider'
import { ArchivePostPagination } from '~/components/modules/post/PostPagination'
import { PublicationListControls } from '~/components/modules/post/PublicationListControls'
import { PublicationProjectGrid } from '~/components/modules/project/PublicationProjectGrid'
import { NothingFound } from '~/components/modules/shared/NothingFound'
import { BottomToUpTransitionView } from '~/components/ui/transition'
import { getPathname, Link } from '~/i18n/navigation'
import {
  DjangoPublicError,
  getDjangoAggregate,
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

const projectListHref = (filters: PublicationListFilters) =>
  publicationListHref('/projects', filters)

export async function generateMetadata() {
  const locale = await getLocale()
  return {
    alternates: { canonical: getPathname({ href: '/projects', locale }) },
  }
}

/** 保留 Shiro 的项目网格，项目 ID 使用 Django 公开详情的 slug。 */
export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<PublicationListQuery>
}) {
  const { filters, queryTooLong, badTag } = readPublicationListQuery(
    await searchParams,
  )
  const invalid = queryTooLong || badTag
  const [result, tags, site, locale, t, tError] = await Promise.all([
    invalid
      ? null
      : getDjangoContents('project', { ...filters, pageSize: 12 }).catch(
          (error: unknown) => ({ error }),
        ),
    getDjangoTags().catch(() => null),
    getDjangoAggregate().catch(() => null),
    getLocale(),
    getTranslations('common'),
    getTranslations('error'),
  ])
  const labels =
    archiveLabels[locale as keyof typeof archiveLabels] ?? archiveLabels.zh
  const github = site?.user.socialIds?.github
  const page = result && 'entries' in result ? result : null
  const failed = result !== null && 'error' in result
  const missing =
    failed &&
    result.error instanceof DjangoPublicError &&
    result.error.status === 404

  return (
    <WiderContainer>
      <div className="mt-10">
        <header className="prose my-12 flex items-center">
          <h1 className="flex items-center">
            {t('nav_projects')}
            {github && (
              <a
                href={`https://github.com/${github}`}
                className="ml-2 inline-flex text-inherit!"
                target="_blank"
                aria-label={t('aria_view_on_github')}
                rel="noopener noreferrer"
              >
                <GitHubBrandIcon />
              </a>
            )}
          </h1>
        </header>
        <PublicationListControls
          filters={filters}
          matchedIds={page?.entries.map(({ id }) => id)}
          tags={tags ?? []}
          tagsFailed={tags === null}
          labels={{ ...labels, search: labels.projectSearch }}
          maxSearchLength={maxDjangoSearchLength}
          formAction={getPathname({ href: '/projects', locale })}
          clearHref={
            invalid || filters.q || filters.tag ? '/projects' : undefined
          }
        />
        {invalid && (
          <p role="alert" className="mt-6 text-sm text-error">
            {queryTooLong ? labels.queryTooLong : labels.badTag}
          </p>
        )}
        {failed && (
          <p role="alert" className="mt-6 text-sm text-error">
            <span>
              {missing ? labels.pageMissing : tError('500_description')}
            </span>{' '}
            {missing ? (
              <Link
                href={projectListHref({ ...filters, page: 1 })}
                className="shiro-link--underline"
              >
                {labels.firstPage}
              </Link>
            ) : (
              <a
                className="shiro-link--underline"
                href={getPathname({ href: projectListHref(filters), locale })}
              >
                {tError('refresh')}
              </a>
            )}
          </p>
        )}
        {page && (
          <BottomToUpTransitionView lcpOptimization className="mt-10">
            {page.entries.length ? (
              <PublicationProjectGrid entries={page.entries} showAuthor />
            ) : (
              <NothingFound />
            )}
            <ArchivePostPagination
              label={labels.projectPagination}
              previousLabel={labels.previous}
              nextLabel={labels.next}
              previousHref={
                page.hasPrevious
                  ? projectListHref({ ...filters, page: filters.page - 1 })
                  : undefined
              }
              nextHref={
                page.hasNext
                  ? projectListHref({ ...filters, page: filters.page + 1 })
                  : undefined
              }
            />
          </BottomToUpTransitionView>
        )}
      </div>
    </WiderContainer>
  )
}
