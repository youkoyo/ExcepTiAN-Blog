import { clsxm } from '~/lib/helper'

/** Shiro 阅读页的标题样式，公开文章和项目共用。 */
export function PostHeading({
  title,
  className,
}: {
  title: string
  className?: string
}) {
  return (
    <h1
      className={clsxm(
        'mb-8 text-balance text-center text-4xl font-bold leading-tight',
        className,
      )}
    >
      {title}
    </h1>
  )
}
