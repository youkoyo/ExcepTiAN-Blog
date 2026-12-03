import type { Pager } from '@mx-space/api-client'
import type { FC } from 'react'

import { MotionButtonBase } from '~/components/ui/button'
import { Link } from '~/i18n/navigation'

const className =
  'rounded-md border-[2px] border-accent/50 px-4 py-2 hover:border-accent text-accent transition-colors'

/** Render native archive links while keeping every active filter in the URL. */
export function ArchivePostPagination({
  previousHref,
  nextHref,
  previousLabel,
  nextLabel,
  label,
}: {
  previousHref?: string
  nextHref?: string
  previousLabel: string
  nextLabel: string
  label: string
}) {
  if (!previousHref && !nextHref) return null

  return (
    <nav
      aria-label={label}
      className="mt-4 flex flex-wrap justify-between gap-3"
    >
      {previousHref && (
        <Link href={previousHref} className={className}>
          {previousLabel}
        </Link>
      )}
      {nextHref && (
        <Link href={nextHref} className={`${className} ml-auto`}>
          {nextLabel}
        </Link>
      )}
    </nav>
  )
}

export const PostPagination: FC<{ pagination: Pager }> = ({ pagination }) => (
  <section className="mt-4 flex justify-between">
    {pagination.hasPrevPage ? (
      <Link href={`/posts?page=${pagination.currentPage - 1}`}>
        <MotionButtonBase tabIndex={-1} className={className}>
          上一页
        </MotionButtonBase>
      </Link>
    ) : (
      <div />
    )}
    {pagination.hasNextPage && (
      <Link href={`/posts?page=${pagination.currentPage + 1}`}>
        <MotionButtonBase tabIndex={-1} className={className}>
          下一页
        </MotionButtonBase>
      </Link>
    )}
  </section>
)
