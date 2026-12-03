import { clsxm } from '~/lib/helper'

/** Use a readable default in profile previews. Inline bylines can opt into a smaller circle. */
export function AuthorAvatar({
  name,
  className,
  src,
}: {
  name: string
  className?: string
  src?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={clsxm(
        'relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-base-content/5 text-base',
        className,
      )}
    >
      {Array.from(name.trim())[0]?.toUpperCase()}
      {src && (
        <img
          src={src}
          alt=""
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  )
}
