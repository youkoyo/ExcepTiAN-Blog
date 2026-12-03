import type { PropsWithChildren, ReactNode } from 'react'

/** Archive filters share one form layout and an optional row for secondary actions. */
export function ArchiveFilterBar({
  action,
  children,
  notice,
  footer,
}: PropsWithChildren<{
  action: string
  notice?: ReactNode
  footer?: ReactNode
}>) {
  return (
    <div className="border-b border-border pb-5">
      {/* The form omits page, so changing any filter starts on the first page. */}
      <form
        action={action}
        method="get"
        className="flex flex-wrap items-end gap-3"
      >
        {children}
      </form>
      {notice}
      {footer && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {footer}
        </div>
      )}
    </div>
  )
}
