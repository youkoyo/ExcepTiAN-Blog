import { useTranslations } from 'next-intl'
import { type ComponentProps, type ReactNode, useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { clsxm } from '~/lib/helper'

type AccountFieldProps = ComponentProps<typeof Input> & {
  // 页面提供固定 ID，让服务端和浏览器使用相同的标签关联。
  id: string
  label: string
  trailing?: ReactNode
}

/** 统一账号表单的标签与输入框。显示密码等操作放在标签之外。 */
export function AccountField({
  label,
  trailing,
  id,
  className,
  onInvalid,
  onInput,
  ...props
}: AccountFieldProps) {
  const t = useTranslations('account.errors')
  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <Input
          {...props}
          id={id}
          className={clsxm('block h-[44px] w-full text-[16px]', className)}
          onInvalid={(event) => {
            // 保留浏览器的聚焦和校验行为，提示文字跟随站点语言。
            const input = event.currentTarget
            if (input.validity.valueMissing) {
              input.setCustomValidity(t('required'))
            } else if (input.type === 'email' && input.validity.typeMismatch) {
              input.setCustomValidity(t('emailInvalid'))
            }
            onInvalid?.(event)
          }}
          onInput={(event) => {
            event.currentTarget.setCustomValidity('')
            onInput?.(event)
          }}
        />
        {trailing}
      </div>
    </div>
  )
}

/** 密码默认遮盖。所有账号表单共用眼睛按钮，键盘与读屏都能操作。 */
export function AccountPasswordField({
  id,
  className,
  ...props
}: Omit<AccountFieldProps, 'type' | 'trailing'>) {
  const t = useTranslations('account')
  const [visible, setVisible] = useState(false)

  return (
    <AccountField
      {...props}
      id={id}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      className={clsxm('pr-[44px]', className)}
      trailing={
        <button
          type="button"
          aria-controls={id}
          aria-label={t(visible ? 'hidePassword' : 'showPassword')}
          className="absolute inset-y-0 right-0 grid w-[44px] place-items-center rounded-r-lg text-base-content/65 hover:text-base-content focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
          onClick={() => setVisible((current) => !current)}
        >
          <i
            aria-hidden="true"
            className={clsxm(
              'size-[18px]',
              visible ? 'i-mingcute-eye-close-line' : 'i-mingcute-eye-2-line',
            )}
          />
        </button>
      }
    />
  )
}

/** 用 Shiro 按钮承载整列表单操作，浅色主题下为明亮底色配深色文字。 */
export function AccountAction({
  variant = 'primary',
  className,
  ...props
}: ComponentProps<typeof StyledButton>) {
  return (
    <StyledButton
      {...props}
      variant={variant}
      className={clsxm(
        'min-h-[44px] w-full focus-visible:ring-2 focus-visible:ring-accent',
        variant === 'primary' && 'text-zinc-950 dark:text-zinc-950',
        className,
      )}
    />
  )
}
