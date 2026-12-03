import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

import { clsxm } from '~/lib/helper'

export const HeaderActionButton = ({
  ref,
  children,
  className,
  'aria-label': label,
  ...rest
}: JSX.IntrinsicElements['button'] & {
  ref?: React.RefObject<HTMLButtonElement | null>
}) => {
  const t = useTranslations('common')
  // 使用原生按钮保留键盘激活行为，并让抽屉触发器传入自己的名称。
  return (
    <button
      type="button"
      className={clsxm(
        'group size-10 rounded-full bg-base-100',
        'px-3 text-sm ring-1 ring-zinc-900/5 transition dark:ring-white/10 dark:hover:ring-white/20',

        'center flex',
        className,
      )}
      {...rest}
      ref={ref}
      aria-label={label ?? t('aria_header_action')}
    >
      {children}
    </button>
  )
}

HeaderActionButton.displayName = 'HeaderActionButton'
