import { clsxm } from '~/lib/helper'

/** Use the same cover crop in Studio and on published pages. */
export function PublicationCover({
  src,
  alt = '',
  className,
}: {
  src: string
  alt?: string
  className?: string
}) {
  // Bypass optimization so unpublished covers can use the browser's session.
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={clsxm(
        'aspect-video rounded-xl border border-border bg-base-content/5 object-cover',
        className,
      )}
    />
  )
}
