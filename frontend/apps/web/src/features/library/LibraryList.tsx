'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'

import { ArchiveEntry } from '~/components/modules/post/ArchiveEntry'
import { ArchivePostPagination } from '~/components/modules/post/PostPagination'
import { PublicationMeta } from '~/components/modules/post/PublicationMeta'
import { StyledButton } from '~/components/ui/button'
import { AccountAccess, AccountLoading } from '~/features/account/AccountAccess'
import { Link } from '~/i18n/navigation'
import { HttpError } from '~/lib/django-browser'
import { clsxm } from '~/lib/helper'
import { publicationPath } from '~/lib/publication-path'

import { libraryListQuery } from './library-api'
import { LibraryActions } from './LibraryActions'
import { type LibraryFilters, libraryHref, libraryViews } from './paths'

/** URL-backed views preserve the selected tab and page on refresh or sign-in. */
export function LibraryList({ filters }: { filters: LibraryFilters }) {
  const t = useTranslations('library')
  return (
    <AccountAccess
      destination={libraryHref(filters.view, filters.page)}
      signedOutMessage={t('signIn')}
    >
      {(email) => <ReaderLibrary key={email} email={email} filters={filters} />}
    </AccountAccess>
  )
}

function ReaderLibrary({
  email,
  filters,
}: {
  email: string
  filters: LibraryFilters
}) {
  const t = useTranslations('library')
  const account = useTranslations('account')
  const { view, page } = filters
  const query = useQuery(libraryListQuery(email, filters))
  const missingPage =
    page > 1 && query.error instanceof HttpError && query.error.status === 404

  return (
    <>
      <nav
        aria-label={t('views')}
        className="flex flex-wrap gap-2 border-b border-border pb-3"
      >
        {libraryViews.map((choice) => (
          <Link
            key={choice}
            href={libraryHref(choice)}
            aria-current={view === choice ? 'page' : undefined}
            className={clsxm(
              'inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-accent',
              view === choice
                ? 'bg-accent/10 text-base-content'
                : 'text-base-content/70 hover:bg-base-content/5',
            )}
          >
            {choice === 'bookmarks' && (
              <i
                className="i-mingcute-bookmark-line size-4"
                aria-hidden="true"
              />
            )}
            {choice === 'reading' && (
              <i className="i-mingcute-book-2-line size-4" aria-hidden="true" />
            )}
            <span>{t(choice)}</span>
          </Link>
        ))}
      </nav>
      {query.isPending && <AccountLoading>{t('loading')}</AccountLoading>}
      {query.isError && (
        <div className="flex flex-wrap items-center gap-3 py-6">
          <p role="alert" className="text-sm text-error">
            {t(missingPage ? 'missingPage' : 'loadFailed')}
          </p>
          {missingPage ? (
            <Link
              href={libraryHref(view)}
              className="shiro-link--underline text-sm"
            >
              {t('firstPage')}
            </Link>
          ) : (
            <StyledButton
              type="button"
              variant="secondary"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {account('retry')}
            </StyledButton>
          )}
        </div>
      )}
      {query.isSuccess &&
        (query.data.entries.length === 0 ? (
          <div className="space-y-3 py-10 text-sm text-base-content/70">
            <p role="status">
              {t(view === 'bookmarks' ? 'emptyBookmarks' : 'emptyReading')}
            </p>
            <Link
              href="/blog"
              className="shiro-link--underline text-base-content"
            >
              {t('browseArticles')}
            </Link>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border" aria-label={t(view)}>
              {query.data.entries.map((entry) => (
                <li key={entry.content.id}>
                  <ArchiveEntry
                    title={entry.content.title}
                    titleHref={publicationPath(entry.content)}
                    summary={entry.content.summary}
                    preview={false}
                  >
                    <PublicationMeta entry={entry.content} tagLinks={[]} />
                    <div className="mt-4">
                      <LibraryActions
                        email={email}
                        id={entry.content.id}
                        state={entry}
                      />
                    </div>
                  </ArchiveEntry>
                </li>
              ))}
            </ul>
            <ArchivePostPagination
              label={t('pagination')}
              previousLabel={t('previousPage')}
              nextLabel={t('nextPage')}
              previousHref={
                query.data.hasPrevious && page > 1
                  ? libraryHref(view, page - 1)
                  : undefined
              }
              nextHref={
                query.data.hasNext ? libraryHref(view, page + 1) : undefined
              }
            />
          </>
        ))}
    </>
  )
}
