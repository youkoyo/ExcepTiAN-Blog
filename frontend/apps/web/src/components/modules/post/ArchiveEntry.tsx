import type { PropsWithChildren, ReactNode } from 'react'

import { Link } from '~/i18n/navigation'
import { clsxm } from '~/lib/helper'

/** Public articles and private drafts share the archive's title and summary layout. */
export function ArchiveEntry({
  title,
  titleHref,
  summary,
  preview,
  media,
  className,
  children,
}: PropsWithChildren<{
  title: string
  titleHref?: string
  summary?: string
  preview: boolean
  media?: ReactNode
  className?: string
}>) {
  const text = (
    <>
      <h2 className="relative break-words text-2xl font-medium">
        {titleHref ? (
          <Link
            href={titleHref}
            className="hover:text-accent focus-visible:underline"
          >
            {title}
          </Link>
        ) : (
          title
        )}
      </h2>
      {summary && (
        <p
          className={clsxm(
            'leading-loose wrap-anywhere text-zinc-800/90 dark:text-zinc-200/90',
            preview
              ? 'mt-8 rounded-md px-4 py-2 text-sm ring-1 ring-accent/10'
              : 'mt-4',
          )}
        >
          {summary}
        </p>
      )}
      {children}
    </>
  )

  return (
    <article className={clsxm('relative flex flex-col py-8', className)}>
      {media ? (
        <>
          <div className="min-w-0">{text}</div>
          {media}
        </>
      ) : (
        text
      )}
    </article>
  )
}

/** Keep labels, dates, and links in the same wrapping metadata row. */
export function ArchiveEntryMeta({
  children,
  className,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <div
      className={clsxm(
        'post-meta-bar mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-base-content/60',
        className,
      )}
    >
      {children}
    </div>
  )
}
