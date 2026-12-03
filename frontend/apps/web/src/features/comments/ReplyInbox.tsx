'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { AccountAccess, AccountLoading } from '~/features/account/AccountAccess'
import { REPLY_INBOX_PATH } from '~/features/account/paths'
import { Link } from '~/i18n/navigation'

import { commentHref } from './comment-links'
import {
  markReplyRead,
  replyInboxKey,
  replyInboxQuery,
} from './reply-inbox-api'

/** Fetch private notifications only after the account session is established. */
export function ReplyInbox() {
  const t = useTranslations('common.reply_inbox')
  return (
    <AccountAccess
      destination={REPLY_INBOX_PATH}
      signedOutMessage={t('sign_in')}
    >
      {(email) => <ReaderReplyInbox key={email} email={email} />}
    </AccountAccess>
  )
}

function ReaderReplyInbox({ email }: { email: string }) {
  const t = useTranslations('common.reply_inbox')
  const comments = useTranslations('common.django_comments')
  const locale = useLocale()
  const [page, setPage] = useState(1)
  const inbox = useQuery(replyInboxQuery(email, page))
  const client = useQueryClient()
  const acknowledge = useMutation({
    mutationFn: markReplyRead,
    onSuccess: () =>
      client.invalidateQueries({ queryKey: replyInboxKey(email) }),
  })
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

  if (inbox.isPending) return <AccountLoading>{t('loading')}</AccountLoading>
  if (inbox.isError)
    return (
      <div className="flex items-center gap-3 py-4">
        <p role="alert" className="text-sm">
          {t('load_failed')}
        </p>
        <StyledButton
          type="button"
          variant="secondary"
          onClick={() => void inbox.refetch()}
        >
          {comments('retry')}
        </StyledButton>
      </div>
    )
  const { entries, previous, next } = inbox.data
  return (
    <>
      {acknowledge.isError && (
        <p role="alert" className="mt-4 text-sm text-error">
          {t('read_failed')}
        </p>
      )}
      {entries.length === 0 && (
        <p className="mt-6 text-sm text-base-content/70">{t('empty')}</p>
      )}
      <ul aria-label={t('title')} className="mt-4 divide-y divide-border">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-start gap-3 py-4">
            <span
              className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-base-content/5"
              aria-hidden="true"
            >
              <i className="i-mingcute-comment-line size-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-base-content/70">
                <span>{t('from', { author: entry.author })}</span>
                {!entry.read && (
                  <span className="rounded-full bg-accent/10 px-2 py-0.5 text-base-content">
                    {t('unread')}
                  </span>
                )}
                <time dateTime={entry.createdAt}>
                  {date.format(new Date(entry.createdAt))}
                </time>
              </div>
              <Link
                href={commentHref(entry.slug, entry.id)}
                className="shiro-link--underline font-semibold wrap-anywhere"
                onClick={() => {
                  if (!entry.read) acknowledge.mutate(entry.id)
                }}
              >
                {entry.title}
              </Link>
              <p className="text-sm break-words text-base-content/75">
                {entry.excerpt}
              </p>
            </div>
            {!entry.read && (
              <button
                type="button"
                className="shiro-link--underline shrink-0 text-xs text-base-content/75"
                disabled={acknowledge.isPending}
                onClick={() => acknowledge.mutate(entry.id)}
              >
                {t('mark_read')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {(previous || next || page > 1) && (
        <nav
          aria-label={t('title')}
          className="mt-4 flex justify-between gap-2"
        >
          <StyledButton
            type="button"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            {comments('previous')}
          </StyledButton>
          <StyledButton
            type="button"
            variant="secondary"
            disabled={!next}
            onClick={() => setPage(page + 1)}
          >
            {comments('next')}
          </StyledButton>
        </nav>
      )}
    </>
  )
}
