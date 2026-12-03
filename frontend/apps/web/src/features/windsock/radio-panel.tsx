'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'

import { StyledButton } from '~/components/ui/button'

// Use provider city links directly. Tuning in stays on Radio Garden after a click.
const cities = [
  {
    city: { zh: '赫尔辛基', en: 'Helsinki', ja: 'ヘルシンキ' },
    country: 'FI',
    href: 'https://radio.garden/visit/helsinki/GB8sO1DW',
  },
  {
    city: { zh: '雷克雅未克', en: 'Reykjavík', ja: 'レイキャビク' },
    country: 'IS',
    href: 'https://radio.garden/visit/reykjavik/82Q3wG81',
  },
  {
    city: { zh: '朗伊尔城', en: 'Longyearbyen', ja: 'ロングイェールビーン' },
    country: 'SJ',
    href: 'https://radio.garden/visit/longyearbyen/K9cxX7Zd',
  },
  {
    city: { zh: '因弗卡吉尔', en: 'Invercargill', ja: 'インバーカーギル' },
    country: 'NZ',
    href: 'https://radio.garden/visit/invercargill/lRnwpay2',
  },
] as const

/** Offer a new city without embedding a player or loading a third-party script. */
export function RadioPanel() {
  const t = useTranslations('home.windsock')
  const locale = useLocale()
  const language = locale === 'zh' ? 'zh' : locale === 'ja' ? 'ja' : 'en'
  const [cityIndex, setCityIndex] = useState(0)
  const { city, country, href } = cities[cityIndex]
  const region = new Intl.DisplayNames(locale, { type: 'region' }).of(country)

  function drawCity() {
    // Offset the old index so rapid repeat clicks always move to another city.
    const offset = 1 + Math.floor(Math.random() * (cities.length - 1))
    setCityIndex((previous) => (previous + offset) % cities.length)
  }

  return (
    <div className="flex max-w-2xl flex-col gap-5 py-4 sm:py-6">
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent sm:size-14"
        >
          <i className="i-mingcute-radio-line size-6" />
        </span>
        <div aria-live="polite" aria-atomic="true" className="min-w-0">
          <p className="text-sm text-base-content/70">{region}</p>
          <h3 className="text-2xl font-medium wrap-anywhere">
            {city[language]}
          </h3>
        </div>
      </div>
      <p className="text-sm text-base-content/70">{t('radioLive')}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="shiro-link--underline inline-flex min-h-10 items-center gap-1.5 text-sm font-medium"
        >
          {t('radioOpen')}
          <i
            aria-hidden="true"
            className="i-mingcute-arrow-right-up-line size-3.5"
          />
        </a>
        <StyledButton type="button" variant="secondary" onClick={drawCity}>
          {t('radioNext')}
        </StyledButton>
      </div>
    </div>
  )
}
