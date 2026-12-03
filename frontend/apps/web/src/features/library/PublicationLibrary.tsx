'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'

import { StyledButton } from '~/components/ui/button'
import { AccountAccess } from '~/features/account/AccountAccess'
import { Link } from '~/i18n/navigation'
import { HttpError } from '~/lib/django-browser'

import { libraryEntryQuery } from './library-api'
import { LibraryActions } from './LibraryActions'
import { ARTICLE_LIBRARY_ID, LIBRARY_PATH } from './paths'

/** Fetch the reader's state independently of the public page and article HTML. */
export function PublicationLibrary({ id, slug }: { id: number; slug: string }) {
  const t = useTranslations('library')
  const destination = `/blog/${slug}#${ARTICLE_LIBRARY_ID}`
  return (
    <section
      id={ARTICLE_LIBRARY_ID}
      aria-label={t('articleActions')}
      className="mt-6 scroll-mt-24 border-b border-border pb-4"
    >
      <AccountAccess
        destination={destination}
        signedOutMessage={t('articleSignIn')}
      >
        {(email) => <ArticleActions key={email} id={id} email={email} />}
      </AccountAccess>
    </section>
  )
}

function ArticleActions({ id, email }: { id: number; email: string }) {
  const t = useTranslations('library')
  const common = useTranslations('account')
  const entry = useQuery(libraryEntryQuery(email, id))
  if (entry.isPending)
    return (
      <p role="status" className="text-sm text-base-content/65">
        {t('loading')}
      </p>
    )
  if (entry.isError) {
    const unavailable =
      entry.error instanceof HttpError && entry.error.status === 404
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm text-error">
          {t(unavailable ? 'articleUnavailable' : 'loadFailed')}
        </p>
        {!unavailable && (
          <StyledButton
            type="button"
            variant="secondary"
            disabled={entry.isFetching}
            onClick={() => void entry.refetch()}
          >
            {common('retry')}
          </StyledButton>
        )}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <LibraryActions id={id} email={email} state={entry.data} />
      <Link href={LIBRARY_PATH} className="shiro-link--underline mt-2 text-sm">
        {t('title')}
      </Link>
    </div>
  )
}
