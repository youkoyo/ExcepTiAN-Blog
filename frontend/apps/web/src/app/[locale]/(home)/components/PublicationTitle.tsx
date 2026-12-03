import { Link } from '~/i18n/navigation'
import type { DjangoContent } from '~/lib/django-public'
import { publicationPath } from '~/lib/publication-path'

/** 动态区、最近文章和时间线共用公开阅读链接。 */
export function PublicationTitle({
  entry,
  className,
}: {
  entry: Pick<DjangoContent, 'kind' | 'slug' | 'title'>
  className?: string
}) {
  return (
    <Link href={publicationPath(entry)} className={className} prefetch={false}>
      {entry.title}
    </Link>
  )
}
