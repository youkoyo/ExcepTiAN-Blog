'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Suspense, useEffect, useRef, useState } from 'react'

import { AuthorAvatar } from '~/components/modules/author/AuthorAvatar'
import { AuthorLink } from '~/components/modules/author/AuthorLink'
import { StyledButton } from '~/components/ui/button'
import { LOGIN_PATH } from '~/features/account/paths'
import { sessionQuery } from '~/features/account/session-query'
import { Link } from '~/i18n/navigation'
import { HttpError } from '~/lib/django-browser'
import { clsxm } from '~/lib/helper'

import { type CommentWrite, readComments, writeComment } from './comment-api'
import { commentAnchor, commentHref, readFocusedComment } from './comment-links'
import { CommentComposer as Composer } from './CommentComposer'

type CommentAction = 'reply' | 'edit' | 'delete'
const actionId = (id: number, action: CommentAction) =>
  `${commentAnchor(id)}-${action}`

function focusComment(id: number) {
  const row = document.getElementById(commentAnchor(id))
  row?.scrollIntoView({ block: 'center' })
  row?.focus({ preventScroll: true })
}

// 沿用 Shiro 评论的气泡和铅笔，以及站内已有的删除图标。
const actionIcons = {
  reply: 'i-mingcute-comment-line',
  edit: 'i-mingcute-edit-2-line',
  delete: 'i-mingcute-delete-2-line',
} satisfies Record<CommentAction, string>

function CommentActionButton({
  action,
  id,
  expanded,
  disabled,
  onClick,
}: {
  action: CommentAction
  id: number
  expanded: boolean
  disabled: boolean
  onClick: () => void
}) {
  const t = useTranslations('common.django_comments')
  const label = t(action)
  const isDelete = action === 'delete'
  return (
    <button
      id={actionId(id, action)}
      type="button"
      aria-label={label}
      aria-expanded={expanded}
      title={label}
      disabled={disabled}
      data-cursor-intent={isDelete ? 'warning' : undefined}
      className={clsxm(
        'grid size-9 place-items-center rounded-md text-base-content/65 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none sm:size-8 disabled:opacity-50',
        isDelete
          ? 'hover:bg-error/10 hover:text-error aria-expanded:bg-error/10 aria-expanded:text-error'
          : 'hover:bg-base-content/5 hover:text-base-content aria-expanded:bg-base-content/5 aria-expanded:text-base-content',
      )}
      onClick={onClick}
    >
      <i aria-hidden="true" className={clsxm(actionIcons[action], 'size-4')} />
    </button>
  )
}

/** 和文章共用 Shiro 阅读容器，写操作走同源的 Django 会话。 */
export function PublicationComments({ slug }: { slug: string }) {
  const t = useTranslations('common.django_comments')
  const session = useQuery(sessionQuery)
  const identity = session.data?.email ?? null
  return (
    <section
      id="comments"
      aria-labelledby="article-comments-title"
      className="mt-12 scroll-mt-24 border-t border-border pt-6 sm:mt-16"
    >
      <h2 id="article-comments-title" className="mb-5 text-lg font-semibold">
        {t('title')}
      </h2>
      {session.isError ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="alert">{t('failed')}</p>
          <StyledButton
            type="button"
            variant="secondary"
            onClick={() => void session.refetch()}
          >
            {t('retry')}
          </StyledButton>
        </div>
      ) : session.isSuccess ? (
        <Suspense
          fallback={
            <p role="status" className="text-sm">
              {t('loading')}
            </p>
          }
        >
          <CommentLocation slug={slug} identity={identity} />
        </Suspense>
      ) : (
        <p role="status" className="text-sm">
          {t('loading')}
        </p>
      )}
    </section>
  )
}

function CommentLocation({
  slug,
  identity,
}: {
  slug: string
  identity: string | null
}) {
  const focus = readFocusedComment(useSearchParams().get('comment'))
  return (
    <CommentPanel
      key={`${slug}:${identity ?? ''}:${focus ?? ''}`}
      slug={slug}
      identity={identity}
      focus={focus}
    />
  )
}

function CommentPanel({
  slug,
  identity,
  focus,
}: {
  slug: string
  identity: string | null
  focus?: number
}) {
  const t = useTranslations('common.django_comments')
  const locale = useLocale()
  // 评论在浏览器加载，使用站点语言和读者设备的时区显示发表时间。
  const publishedTime = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const client = useQueryClient()
  const [page, setPage] = useState<number | null>(null)
  const [target, setTarget] = useState<{
    id: number
    action: CommentAction
  } | null>(null)
  // 自己的待审评论只保留在该会话的内存缓存里，注销时和工作台一起清除。
  const scope = ['private', identity, 'comments', slug] as const
  const comments = useQuery({
    queryKey: [...scope, page, focus],
    queryFn: ({ signal }) => readComments(slug, page, focus, signal),
    meta: { persist: false },
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  })
  const write = useMutation({
    mutationFn: (change: CommentWrite) => writeComment(slug, change),
    onSuccess: async (_, change) => {
      setTarget(null)
      if (change.action === 'create') setPage(1)
      if (change.action === 'delete' && comments.data?.entries.length === 1) {
        setPage(Math.max((comments.data?.page ?? 1) - 1, 1))
      }
      await client.invalidateQueries({ queryKey: scope })
    },
  })
  const pending = write.isPending
  const entries = comments.data?.entries ?? []
  const visibleIds = new Set(entries.map(({ id }) => id))
  const replyWrite =
    write.variables?.action === 'create' &&
    write.variables.replyToId !== undefined
  const sentReplyId = replyWrite && write.isSuccess ? write.data?.id : undefined
  const sentReplyVisible =
    sentReplyId !== undefined && visibleIds.has(sentReplyId)
  const focusedComment =
    page === null && focus !== undefined && visibleIds.has(focus)
  const lastFocusedRef = useRef<number>(undefined)
  useEffect(() => {
    // 提交后回到第一页，等新回复进入列表再把键盘焦点移到它。
    if (sentReplyVisible && sentReplyId !== undefined)
      document.getElementById(commentAnchor(sentReplyId))?.focus()
  }, [sentReplyId, sentReplyVisible])
  useEffect(() => {
    if (
      focus === undefined ||
      !focusedComment ||
      lastFocusedRef.current === focus
    )
      return
    lastFocusedRef.current = focus
    focusComment(focus)
  }, [focus, focusedComment])

  const toggleAction = (id: number, action: CommentAction) => {
    write.reset()
    setTarget((current) =>
      current?.id === id && current.action === action ? null : { id, action },
    )
  }
  const cancelAction = (id: number, action: CommentAction) => {
    write.reset()
    setTarget(null)
    document.getElementById(actionId(id, action))?.focus()
  }

  return (
    <div className="space-y-4">
      {identity ? (
        <Composer
          busy={pending}
          onSubmit={async (body) =>
            write.mutateAsync({ action: 'create', body })
          }
        />
      ) : (
        <Link
          href={{
            pathname: LOGIN_PATH,
            query: { next: `/blog/${slug}#comments` },
          }}
          className="shiro-link--underline text-sm"
        >
          {t('sign_in')}
        </Link>
      )}
      {write.isError && !replyWrite && (
        <p role="alert" className="text-sm text-error">
          {t('write_failed')}
        </p>
      )}
      {comments.isPending && (
        <p role="status" className="text-sm">
          {t('loading')}
        </p>
      )}
      {comments.isError && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="alert">{t('failed')}</p>
          <StyledButton
            type="button"
            variant="secondary"
            onClick={() => void comments.refetch()}
          >
            {t('retry')}
          </StyledButton>
        </div>
      )}
      {comments.data?.entries.length === 0 && (
        <p className="text-sm text-base-content/70">{t('empty')}</p>
      )}
      {page === null &&
        focus !== undefined &&
        comments.isSuccess &&
        !focusedComment && (
          <p role="status" className="text-sm text-base-content/70">
            {t('comment_unavailable')}
          </p>
        )}
      <ul className="divide-y divide-border">
        {entries.map((entry) => (
          <li
            id={commentAnchor(entry.id)}
            key={entry.id}
            tabIndex={-1}
            data-focused={focusedComment && focus === entry.id ? '' : undefined}
            className="flex scroll-mt-24 items-start gap-3 py-5 data-focused:bg-accent/5 sm:gap-4"
          >
            <AuthorAvatar
              name={entry.author}
              src={entry.authorAvatarUrl}
              className="size-10 text-sm sm:size-12"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-start justify-between gap-x-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm">
                  <span className="font-semibold wrap-anywhere">
                    <AuthorLink
                      id={entry.authorId}
                      name={entry.author}
                      avatarUrl={entry.authorAvatarUrl}
                    />
                  </span>
                  {entry.createdAt && (
                    <time
                      dateTime={entry.createdAt}
                      className="text-xs text-base-content/65 tabular-nums"
                    >
                      {publishedTime.format(new Date(entry.createdAt))}
                    </time>
                  )}
                  {entry.mine && entry.status !== 'approved' && (
                    <span className="rounded-full bg-base-content/5 px-2 py-0.5 text-xs">
                      {t(entry.status)}
                    </span>
                  )}
                </div>
                {identity && (entry.status === 'approved' || entry.mine) && (
                  <div className="-my-1 flex shrink-0 items-center">
                    {(['reply', 'edit', 'delete'] as const)
                      .filter((action) =>
                        action === 'reply'
                          ? entry.status === 'approved'
                          : entry.mine,
                      )
                      .map((action) => (
                        <CommentActionButton
                          key={action}
                          action={action}
                          id={entry.id}
                          expanded={
                            target?.id === entry.id && target.action === action
                          }
                          disabled={pending}
                          onClick={() => toggleAction(entry.id, action)}
                        />
                      ))}
                  </div>
                )}
              </div>
              {entry.replyTo && (
                <Link
                  className="block rounded-r-md border-l-2 border-accent/35 bg-base-content/5 px-2.5 py-1.5 text-xs wrap-anywhere text-base-content/75 hover:bg-accent/8 focus-visible:outline-2 focus-visible:outline-accent"
                  href={commentHref(slug, entry.replyTo.id)}
                  scroll={false}
                  onClick={(event) => {
                    // 分页后地址可能还是同一条锚点，手动恢复定位查询。
                    if (
                      entry.replyTo?.id !== focus ||
                      focus === undefined ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return
                    if (focusedComment) focusComment(focus)
                    else {
                      lastFocusedRef.current = undefined
                      setPage(null)
                    }
                  }}
                >
                  <span className="block font-medium">
                    {t('reply_to', { author: entry.replyTo.author })}
                  </span>
                  {entry.replyTo.excerpt && (
                    <span className="mt-0.5 line-clamp-2">
                      {entry.replyTo.excerpt}
                    </span>
                  )}
                </Link>
              )}
              {target?.id === entry.id && target.action === 'edit' ? (
                <Composer
                  busy={pending}
                  initial={entry.body}
                  onCancel={() => cancelAction(entry.id, 'edit')}
                  onSubmit={async (body) =>
                    write.mutateAsync({ action: 'edit', id: entry.id, body })
                  }
                />
              ) : (
                <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere sm:text-base">
                  {entry.body}
                </p>
              )}
              {target?.id === entry.id && target.action === 'reply' && (
                <div className="space-y-2 border-l border-border pl-3">
                  {replyWrite && write.isError && (
                    <p role="alert" className="text-sm text-error">
                      {t(
                        write.error instanceof HttpError &&
                          write.error.status === 404
                          ? 'reply_unavailable'
                          : 'write_failed',
                      )}
                    </p>
                  )}
                  <Composer
                    busy={pending}
                    replyTo={entry.author}
                    onCancel={() => cancelAction(entry.id, 'reply')}
                    onSubmit={async (body) => {
                      await write.mutateAsync({
                        action: 'create',
                        body,
                        replyToId: entry.id,
                      })
                    }}
                  />
                </div>
              )}
              {entry.mine &&
                target?.id === entry.id &&
                target.action === 'delete' && (
                  <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
                    <p>{t('confirm')}</p>
                    <div className="flex flex-wrap gap-2">
                      <StyledButton
                        type="button"
                        variant="secondary"
                        disabled={pending}
                        onClick={() => cancelAction(entry.id, 'delete')}
                      >
                        {t('cancel')}
                      </StyledButton>
                      <button
                        type="button"
                        className="rounded-lg px-3 py-2 text-error"
                        disabled={pending}
                        data-cursor-intent="warning"
                        onClick={() =>
                          write.mutate({ action: 'delete', id: entry.id })
                        }
                      >
                        {t('delete_confirm')}
                      </button>
                    </div>
                  </div>
                )}
            </div>
          </li>
        ))}
      </ul>
      {comments.data && (comments.data.next || comments.data.previous) && (
        <nav
          aria-label={t('pagination')}
          className="flex justify-between gap-2"
        >
          <StyledButton
            type="button"
            variant="secondary"
            disabled={!comments.data.previous || pending}
            onClick={() => {
              setTarget(null)
              setPage((comments.data?.page ?? 1) - 1)
            }}
          >
            {t('previous')}
          </StyledButton>
          <StyledButton
            type="button"
            variant="secondary"
            disabled={!comments.data.next || pending}
            onClick={() => {
              setTarget(null)
              setPage((comments.data?.page ?? 1) + 1)
            }}
          >
            {t('next')}
          </StyledButton>
        </nav>
      )}
    </div>
  )
}
