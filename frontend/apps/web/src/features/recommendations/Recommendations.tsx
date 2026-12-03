'use client'

import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'

import { ArchiveEntry } from '~/components/modules/post/ArchiveEntry'
import { PublicationMeta } from '~/components/modules/post/PublicationMeta'
import { StyledButton } from '~/components/ui/button'
import { AccountAccess, AccountLoading } from '~/features/account/AccountAccess'
import { RECOMMENDATIONS_PATH, SETTINGS_PATH } from '~/features/account/paths'
import { Link } from '~/i18n/navigation'
import { publicationPath } from '~/lib/publication-path'

import { recommendationsQuery } from './recommendation-api'

/** Session and account-specific result rows are fetched only after hydration. */
export function Recommendations() {
  const t = useTranslations('recommendations')
  return (
    <AccountAccess
      destination={RECOMMENDATIONS_PATH}
      signedOutMessage={t('signIn')}
    >
      {(email) => <ReaderRecommendations key={email} email={email} />}
    </AccountAccess>
  )
}

function ReaderRecommendations({ email }: { email: string }) {
  const t = useTranslations('recommendations')
  const account = useTranslations('account')
  const locale = useLocale()
  const picks = useQuery(recommendationsQuery(email))
  const topicList = new Intl.ListFormat(locale)

  return (
    <>
      <div className="flex items-center justify-end border-b border-border pb-3">
        <Link
          href={SETTINGS_PATH}
          className="shiro-link--underline inline-flex items-center gap-1.5 text-sm"
        >
          <i className="i-mingcute-settings-3-line size-4" aria-hidden="true" />
          <span>{t('settings')}</span>
        </Link>
      </div>
      {picks.isPending && <AccountLoading>{t('loading')}</AccountLoading>}
      {picks.isError && (
        <div className="flex flex-wrap items-center gap-3 py-6">
          <p role="alert" className="text-sm text-error">
            {t('loadFailed')}
          </p>
          <StyledButton
            type="button"
            variant="secondary"
            disabled={picks.isFetching}
            onClick={() => void picks.refetch()}
          >
            {account('retry')}
          </StyledButton>
        </div>
      )}
      {picks.isSuccess &&
        (picks.data.length ? (
          <ul className="divide-y divide-border" aria-label={t('title')}>
            {picks.data.map(({ content, topics }) => (
              <li key={content.id}>
                <ArchiveEntry
                  title={content.title}
                  titleHref={publicationPath(content)}
                  summary={content.summary}
                  preview={false}
                >
                  <PublicationMeta entry={content} tagLinks={[]} />
                  <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-base-content/70">
                    <span className="rounded-md bg-base-content/5 px-2 py-0.5">
                      {t(content.kind)}
                    </span>
                    <span className="min-w-0 wrap-anywhere">
                      {topics.length
                        ? t('topicReason', { topics: topicList.format(topics) })
                        : t('recent')}
                    </span>
                  </p>
                </ArchiveEntry>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="py-10 text-sm text-base-content/70">
            {t('empty')}
          </p>
        ))}
    </>
  )
}
