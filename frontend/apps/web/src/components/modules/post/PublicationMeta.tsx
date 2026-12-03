import { MdiClockOutline } from '~/components/icons/clock'
import { FeHash } from '~/components/icons/fa-hash'
import { AuthorLink } from '~/components/modules/author/AuthorLink'
import { RelativeTime } from '~/components/ui/relative-time'
import { Link } from '~/i18n/navigation'
import type { DjangoContent } from '~/lib/django-public'

import { ArchiveEntryMeta } from './ArchiveEntry'

export type PublicationTagLink = { id: number; name: string; href: string }

/** 只展示公开 API 提供的日期、作者和标签。 */
export function PublicationMeta({
  entry,
  tagLinks,
  className,
}: {
  entry: Pick<DjangoContent, 'author' | 'authorId' | 'publishedAt'>
  tagLinks: PublicationTagLink[]
  className?: string
}) {
  return (
    <ArchiveEntryMeta className={className}>
      {entry.publishedAt && (
        <time
          className="inline-flex items-center gap-1"
          dateTime={entry.publishedAt}
        >
          <MdiClockOutline aria-hidden="true" />
          <RelativeTime date={entry.publishedAt} />
        </time>
      )}
      {entry.author && <AuthorLink id={entry.authorId} name={entry.author} />}
      {tagLinks.length > 0 && (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <FeHash aria-hidden="true" className="translate-y-[0.5px]" />
          {tagLinks.map(({ id, name, href }) => (
            <Link key={id} href={href} className="shiro-link--underline">
              {name}
            </Link>
          ))}
        </span>
      )}
    </ArchiveEntryMeta>
  )
}
