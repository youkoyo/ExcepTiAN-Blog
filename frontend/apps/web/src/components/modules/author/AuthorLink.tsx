'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'

import { HoverPreview } from '~/components/ui/HoverPreview'
import { Link } from '~/i18n/navigation'
import { requestJson } from '~/lib/django-browser'
import { readPublicAuthor } from '~/lib/django-public/wire'

import { AuthorAvatar } from './AuthorAvatar'
import styles from './AuthorLink.module.css'

type AuthorLinkProps = {
  id?: string
  name: string
  avatarUrl?: string
  showAvatar?: boolean
}

/** 作者姓名可独立链接。列表开启头像后，无照片时照常显示首字。 */
export function AuthorLink({
  id,
  name,
  avatarUrl,
  showAvatar = false,
}: AuthorLinkProps) {
  const label = (
    <span className={`min-w-0 wrap-anywhere ${id ? styles.name : ''}`}>
      {name}
    </span>
  )
  const content = showAvatar ? (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle">
      <AuthorAvatar name={name} src={avatarUrl} className="size-8 text-sm" />
      {label}
    </span>
  ) : (
    label
  )

  if (!id) return <span className="wrap-anywhere">{content}</span>

  return (
    <HoverPreview
      className="w-64 p-4"
      trigger={(triggerProps) => (
        <Link
          {...triggerProps}
          href={`/people/${id}`}
          prefetch={false}
          className={`${styles.link} wrap-anywhere focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-accent`}
          data-author-link
        >
          {content}
        </Link>
      )}
    >
      <AuthorPreview id={id} name={name} avatarUrl={avatarUrl} />
    </HoverPreview>
  )
}

function AuthorPreview({
  id,
  name,
  avatarUrl,
}: {
  id: string
  name: string
  avatarUrl?: string
}) {
  const t = useTranslations('common')
  const preview = useQuery({
    queryKey: ['public-author', id],
    queryFn: async ({ signal }) =>
      readPublicAuthor(
        await requestJson(`/api/v1/authors/${id}`, { signal }),
        id,
      ),
    staleTime: 60_000,
    retry: false,
  })
  const displayName = preview.data?.displayName ?? name
  return (
    <div aria-busy={preview.isPending}>
      <div className="flex items-center gap-3">
        <AuthorAvatar
          name={displayName}
          src={preview.data ? preview.data.avatarUrl : avatarUrl}
          className="size-16 text-xl"
        />
        <span className="min-w-0 text-sm font-semibold wrap-anywhere">
          {displayName}
        </span>
      </div>
      {preview.data?.bio && (
        <p className="mt-3 line-clamp-3 text-sm leading-relaxed wrap-anywhere">
          {preview.data.bio}
        </p>
      )}
      {preview.data ? (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/75">
          <span>
            <strong className="tabular-nums text-base-content">
              {preview.data.articleCount}
            </strong>{' '}
            {t('nav_posts')}
          </span>
          <span>
            <strong className="tabular-nums text-base-content">
              {preview.data.projectCount}
            </strong>{' '}
            {t('nav_projects')}
          </span>
        </div>
      ) : preview.isError ? (
        <p className="mt-3 text-xs text-base-content/75">
          {t('loading_failed')}
        </p>
      ) : (
        <div
          aria-hidden="true"
          className="mt-3 h-4 w-28 rounded bg-base-content/10"
        />
      )}
    </div>
  )
}
