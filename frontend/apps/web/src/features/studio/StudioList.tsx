'use client'

import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'

import { MdiClockOutline } from '~/components/icons/clock'
import { EmptyIcon } from '~/components/icons/empty'
import {
  ArchiveEntry,
  ArchiveEntryMeta,
} from '~/components/modules/post/ArchiveEntry'
import { ArchivePostPagination } from '~/components/modules/post/PostPagination'
import { StyledButton } from '~/components/ui/button'
import { Link } from '~/i18n/navigation'
import { HttpError } from '~/lib/django-browser'
import { clsxm } from '~/lib/helper'
import { publicationPath } from '~/lib/publication-path'

import { STUDIO_NEW_PATH, STUDIO_PATH, studioEditPath } from './paths'
import {
  fetchStudioPage,
  type StudioFilters,
  studioListHref,
  studioListKey,
} from './studio-list'
import { StudioAccess, StudioLoading } from './StudioAccess'
import { StudioFiltersForm } from './StudioFiltersForm'

const statusDot = {
  draft: 'bg-zinc-500',
  pending: 'bg-amber-500',
  published: 'bg-emerald-500',
  archived: 'bg-zinc-300 dark:bg-zinc-700',
}

/** 先确认当前会话，再读取作者列表。私有缓存绑定账号且只保留在内存。 */
export function StudioList(props: {
  filters: StudioFilters
  formAction: string
}) {
  return (
    <StudioAccess destination={STUDIO_PATH}>
      {(email) => <AuthorStudioList key={email} email={email} {...props} />}
    </StudioAccess>
  )
}

function AuthorStudioList({
  email,
  filters,
  formAction,
}: {
  email: string
  filters: StudioFilters
  formAction: string
}) {
  const t = useTranslations('studio')
  const account = useTranslations('account')
  const locale = useLocale()
  const page = useQuery({
    queryKey: [...studioListKey(email), filters],
    queryFn: ({ signal }) => fetchStudioPage(filters, signal),
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  })

  const { data, error } = page
  const status = error instanceof HttpError ? error.status : undefined
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })

  return (
    <>
      <StudioFiltersForm
        filters={filters}
        formAction={formAction}
        count={page.isError ? undefined : data?.count}
        action={
          <Link
            href={STUDIO_NEW_PATH}
            className="shiro-link--underline ml-auto inline-flex items-center gap-1.5"
          >
            <i className="i-mingcute-add-line" aria-hidden="true" />
            {t('editor.title')}
          </Link>
        }
      />
      {page.isPending && <StudioLoading>{t('loading')}</StudioLoading>}
      {page.isError && (
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <p role="alert">
            {t(
              status === 404
                ? 'missingPage'
                : status === 403 || status === 401
                  ? 'accessDenied'
                  : 'loadFailed',
            )}
          </p>
          {status === 404 ? (
            <Link
              className="shiro-link--underline"
              href={studioListHref({ ...filters, page: 1 })}
            >
              {t('firstPage')}
            </Link>
          ) : (
            <StyledButton
              variant="secondary"
              onClick={() => void page.refetch()}
            >
              {account('retry')}
            </StyledButton>
          )}
        </div>
      )}
      {data &&
        !page.isError &&
        (data.entries.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-12 text-base-content/70">
            <span aria-hidden="true">
              <EmptyIcon />
            </span>
            <p>
              {t(filters.type || filters.status ? 'emptyFiltered' : 'empty')}
            </p>
          </div>
        ) : (
          <>
            <ul aria-label={t('title')} className="divide-y divide-border">
              {data.entries.map((entry) => (
                <li key={entry.id}>
                  <ArchiveEntry
                    title={entry.title}
                    titleHref={studioEditPath(entry.id)}
                    summary={entry.summary}
                    preview
                  >
                    <ArchiveEntryMeta>
                      <span>{t(`kinds.${entry.kind}`)}</span>
                      <span className="inline-flex items-center gap-1.5 text-base-content/80">
                        <span
                          className={clsxm(
                            'size-1.5 shrink-0 rounded-full',
                            statusDot[entry.status],
                          )}
                          aria-hidden="true"
                        />
                        {t(`states.${entry.status}`)}
                      </span>
                      <time
                        dateTime={entry.updatedAt}
                        className="inline-flex items-center gap-1 tabular-nums"
                      >
                        <MdiClockOutline aria-hidden="true" />
                        {date.format(new Date(entry.updatedAt))}
                      </time>
                      {entry.hasPublicVersion && (
                        <Link
                          href={publicationPath(entry)}
                          className="shiro-link--underline inline-flex items-center gap-1 text-base-content/75"
                        >
                          {t('viewPublic')}
                          <i
                            className="i-mingcute-arrow-right-up-line"
                            aria-hidden="true"
                          />
                        </Link>
                      )}
                    </ArchiveEntryMeta>
                  </ArchiveEntry>
                </li>
              ))}
            </ul>
            <ArchivePostPagination
              label={t('pagination')}
              previousLabel={t('previous')}
              nextLabel={t('next')}
              previousHref={
                data.hasPrevious
                  ? studioListHref({ ...filters, page: filters.page - 1 })
                  : undefined
              }
              nextHref={
                data.hasNext
                  ? studioListHref({ ...filters, page: filters.page + 1 })
                  : undefined
              }
            />
          </>
        ))}
    </>
  )
}
