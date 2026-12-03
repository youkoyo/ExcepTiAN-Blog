import { clsxm } from '~/lib/helper'

/** Share the responsive reading frame while letting each detail page set its top spacing. */
export const Container: Component = ({ children, className }) => (
  <div
    className={clsxm(
      'container m-auto mt-[120px] max-w-7xl px-2 md:px-6 lg:px-4 xl:px-0',
      className,
    )}
  >
    {children}
  </div>
)
