'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useMemo } from 'react'

import { LOGIN_PATH, loginReturnPath } from '~/features/account/paths'
import { LIBRARY_PATH } from '~/features/library/paths'
import { STUDIO_PATH } from '~/features/studio/paths'
import { useBeforeUnload } from '~/hooks/common/use-before-unload'
import type { Locale } from '~/i18n/config'
import { locales } from '~/i18n/config'
import { usePathname, useRouter } from '~/i18n/navigation'

import { LanguageSelector } from '../../ui/language-selector'

export const LocaleSwitcher = () => {
  const t = useTranslations('common')
  const locale = useLocale()
  const router = useRouter()
  const pathname = usePathname()

  const localeLabels: Record<Locale, string> = useMemo(
    () => ({
      zh: t('locale_zh'),
      en: t('locale_en'),
      ja: t('locale_ja'),
    }),
    [t],
  )

  const languages = useMemo(
    () =>
      locales.map((l) => ({
        code: l,
        label: localeLabels[l],
      })),
    [localeLabels],
  )

  const handleLocaleChange = useCallback(
    (newLocale: string) => {
      // 工作台和阅读清单保留当前筛选。认证页的邮件凭据仍只随 fragment 传递。
      const { search, hash } = window.location
      const loginDestination =
        pathname === LOGIN_PATH &&
        loginReturnPath(new URLSearchParams(search).get('next'))
      const query =
        pathname === STUDIO_PATH || pathname === LIBRARY_PATH
          ? search
          : loginDestination
            ? `?${new URLSearchParams({ next: loginDestination })}`
            : ''
      useBeforeUnload.ensureSafeNavigation(() => {
        router.push(`${pathname}${query}${hash}`, { locale: newLocale })
      })
    },
    [pathname, router],
  )

  return (
    <LanguageSelector
      triggerId="footer-language-trigger"
      languages={languages}
      currentLanguage={locale}
      onLanguageChange={handleLocaleChange}
    />
  )
}
