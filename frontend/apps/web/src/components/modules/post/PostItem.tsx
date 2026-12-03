import type { PostListItem } from '@mx-space/api-client'
import clsx from 'clsx'
import { memo } from 'react'
import RemoveMarkdown from 'remove-markdown'

import { useIsOwnerLogged } from '~/atoms/hooks/owner'
import { PostPinIcon } from '~/components/modules/post/PostPinIcon'
import { MagneticHoverEffect } from '~/components/ui/effect/MagneticHoverEffect'
import { Link } from '~/i18n/navigation'
import type { DjangoContent } from '~/lib/django-public'
import { publicationPath } from '~/lib/publication-path'

import { ArchiveEntry } from './ArchiveEntry'
import styles from './ArchivePostItem.module.css'
import { PostMetaBar } from './PostMetaBar'
import { PublicationCover } from './PublicationCover'
import { PublicationMeta, type PublicationTagLink } from './PublicationMeta'

type ArchivePostProps = {
  entry: Pick<
    DjangoContent,
    | 'title'
    | 'summary'
    | 'author'
    | 'authorId'
    | 'publishedAt'
    | 'slug'
    | 'kind'
    | 'coverUrl'
    | 'inlineImageUrl'
  >
  tagLinks: PublicationTagLink[]
}

export type PostItemProps = { data: PostListItem } | ArchivePostProps

export const PostLooseItem = memo<PostItemProps>(function PostLooseItem(props) {
  const isLogged = useIsOwnerLogged()
  if ('entry' in props) return <ArchivePostItem {...props} />

  const { data } = props
  const text = data.text ?? ''
  const displayText =
    text.length > 300 ? `${RemoveMarkdown(text.slice(0, 300))}...` : text
  const hasImage = data.images?.length > 0 && data.images[0].src
  const categorySlug = data.category?.slug
  const postLink = `/posts/${categorySlug}/${data.slug}`

  return (
    <MagneticHoverEffect
      as={Link}
      href={postLink}
      className="relative flex cursor-pointer! flex-col py-8 before:-inset-x-6 focus-visible:shadow-none!"
    >
      <h2 className="relative break-words text-2xl font-medium">
        <div
          className={clsx(
            'flex items-baseline gap-2',
            isLogged || data.pin ? 'w-[calc(100%-2rem)]' : 'w-full',
          )}
        >
          <span>{data.title}</span>
        </div>

        <PostPinIcon pin={!!data.pin} id={data.id} />
      </h2>
      <div className="relative mt-8 space-y-2">
        {!!data.summary && (
          <p className="mb-4 break-all rounded-md px-4 py-2 text-sm leading-relaxed text-zinc-900 ring-1 ring-accent/10 dark:text-zinc-50">
            摘要： {data.summary}
          </p>
        )}
        <div className="relative overflow-hidden text-justify">
          {hasImage && (
            <div
              className={clsx(
                'float-right mb-2 ml-3 size-[5.5rem] overflow-hidden rounded-md',
                'bg-cover bg-center bg-no-repeat',
              )}
              style={{ backgroundImage: `url(${hasImage})` }}
            />
          )}
          <p className="break-all leading-loose text-zinc-800/90 dark:text-zinc-200/90">
            {displayText}
          </p>
        </div>
      </div>

      <div className="mt-2 flex select-none flex-wrap items-center justify-end gap-4 text-base-content/60">
        <PostMetaBar meta={data} />
        <span className="flex shrink-0 select-none items-center space-x-1 text-right text-accent hover:text-accent [&>svg]:hover:ml-2">
          <span>阅读全文</span>
          <i className="i-mingcute-arrow-right-line text-lg transition-[margin]" />
        </span>
      </div>
    </MagneticHoverEffect>
  )
})

export const PostCompactItem = memo<PostItemProps>(
  function PostCompactItem(props) {
    const isLogged = useIsOwnerLogged()
    if ('entry' in props) return <ArchivePostItem {...props} />

    const { data } = props
    const categorySlug = data.category?.slug
    const postLink = `/posts/${categorySlug}/${data.slug}`

    return (
      <MagneticHoverEffect
        as={Link}
        href={postLink}
        className="relative flex cursor-pointer! flex-col py-8 before:-inset-x-6 focus-visible:shadow-none!"
      >
        <h2 className="relative break-words text-2xl font-medium">
          <div
            className={clsx(
              'flex items-baseline gap-2',
              isLogged || data.pin ? 'w-[calc(100%-2rem)]' : 'w-full',
            )}
          >
            <span>{data.title}</span>
          </div>

          <PostPinIcon pin={!!data.pin} id={data.id} />
        </h2>
        <div className="relative mt-4 space-y-2">
          <div className="relative overflow-hidden text-justify">
            {data.summary && (
              <p className="mb-2 break-all leading-loose text-zinc-800/90 dark:text-zinc-200/90">
                {data.summary}
              </p>
            )}
          </div>
        </div>

        <div className="post-meta-bar flex select-none flex-wrap items-center justify-end gap-4 text-base-content/60">
          <PostMetaBar meta={data} />
        </div>
      </MagneticHoverEffect>
    )
  },
)

// 文章链接与标签链接各自独立，避免一个链接包住另一个链接。
function ArchivePostItem({ entry, tagLinks }: ArchivePostProps) {
  const thumbnail = entry.coverUrl || entry.inlineImageUrl
  return (
    <ArchiveEntry
      className={styles.row}
      title={entry.title}
      titleHref={publicationPath(entry)}
      summary={entry.summary}
      preview={false}
      media={
        thumbnail && (
          <div
            className={styles.media}
            data-archive-image={entry.coverUrl ? 'cover' : 'inline'}
          >
            <PublicationCover src={thumbnail} className={styles.thumbnail} />
          </div>
        )
      }
    >
      <PublicationMeta
        className={styles.meta}
        entry={entry}
        tagLinks={tagLinks}
      />
    </ArchiveEntry>
  )
}
