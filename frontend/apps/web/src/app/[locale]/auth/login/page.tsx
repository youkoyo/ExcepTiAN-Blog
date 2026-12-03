import { getTranslations } from 'next-intl/server'

import { AccountFrame } from '~/features/account/AccountFrame'
import { LoginForm } from '~/features/account/LoginForm'
import { accountMetadata } from '~/features/account/metadata'
import {
  FORGOT_PATH,
  loginReturnPath,
  REGISTER_PATH,
} from '~/features/account/paths'
import { Link } from '~/i18n/navigation'

export const generateMetadata = accountMetadata('login.title')

/** Django 邮箱登录入口。 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const [t, { next }] = await Promise.all([
    getTranslations('account'),
    searchParams,
  ])
  // 回跳只接受已接通的站内入口，避免把查询参数变成任意跳转地址。
  const destination = loginReturnPath(next) ?? '/'

  return (
    <AccountFrame
      title={t('login.title')}
      footer={
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-2">
          <Link href={REGISTER_PATH} className="shiro-link--underline">
            {t('register.title')}
          </Link>
          <Link href={FORGOT_PATH} className="shiro-link--underline">
            {t('forgot.link')}
          </Link>
        </div>
      }
    >
      <LoginForm destination={destination} />
    </AccountFrame>
  )
}
