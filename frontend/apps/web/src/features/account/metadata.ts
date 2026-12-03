import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

type AccountTitleKey =
  `${'login' | 'register' | 'forgot' | 'reset' | 'verify'}.title`

/** 浏览器标签页与表单标题用同一个翻译键。 */
export function accountMetadata(title: AccountTitleKey) {
  return async (): Promise<Metadata> => {
    const t = await getTranslations('account')
    return { title: t(title) }
  }
}
