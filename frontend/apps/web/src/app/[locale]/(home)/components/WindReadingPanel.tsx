'use client'

import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { Link } from '~/i18n/navigation'
import { requestJson } from '~/lib/django-browser'
import { readDjangoCard, readDjangoPage } from '~/lib/django-public/wire'
import { publicationPath } from '~/lib/publication-path'

import {
  recentPublicationLimit,
  sortHomePublications,
  useHomeQueryData,
} from '../query'

/** Pick from the public catalogue and skip all items shown in the recent widgets. */
export function WindReadingPanel() {
  const t = useTranslations('home.windsock')
  const locale = useLocale()
  const home = useHomeQueryData()
  const [pick, setPick] = useState(0)
  const pool = useQuery({
    queryKey: [
      'windsock-reading',
      home.articles.map(({ id }) => id),
      home.projects.map(({ id }) => id),
    ],
    queryFn: async ({ signal }) => {
      // The public article filter keeps scheduled AI digests out of the draw.
      const publicArticles = readDjangoPage(
        await requestJson(
          '/api/v1/contents?type=article&source=community&page_size=30',
          { signal },
        ),
        readDjangoCard,
      )
      const visible = new Set(
        [
          ...home.articles.slice(0, recentPublicationLimit),
          ...home.projects.slice(0, recentPublicationLimit),
          ...sortHomePublications(home).slice(0, recentPublicationLimit * 2),
        ].map(({ id }) => id),
      )
      const entries = [...publicArticles.entries, ...home.projects].filter(
        ({ id }) => !visible.has(id),
      )
      // Shuffle once per refresh, so sequential draws do not repeat within the pool.
      for (let index = entries.length - 1; index > 0; index--) {
        const other = Math.floor(Math.random() * (index + 1))
        const entry = entries[index]
        entries[index] = entries[other]
        entries[other] = entry
      }
      return entries
    },
    staleTime: 5 * 60_000,
    meta: { persist: false },
    retry: false,
  })

  if (pool.isPending)
    return (
      <p role="status" className="py-6 text-sm text-base-content/70">
        {t('readingLoading')}
      </p>
    )
  if (pool.isError)
    return (
      <div className="flex flex-wrap items-center gap-3 py-6">
        <p role="alert" className="text-sm text-base-content/75">
          {t('readingError')}
        </p>
        <StyledButton
          type="button"
          variant="secondary"
          onClick={() => void pool.refetch()}
        >
          {t('retry')}
        </StyledButton>
      </div>
    )
  if (pool.data.length === 0)
    return (
      <p className="py-6 text-sm text-base-content/70">{t('readingEmpty')}</p>
    )

  const entry = pool.data[pick % pool.data.length]
  const date = entry.publishedAt ? new Date(entry.publishedAt) : null

  return (
    <div className="max-w-2xl space-y-4 py-4 sm:py-6">
      <div aria-live="polite" className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-base-content/70">
          <span>{t(entry.kind)}</span>
          {date && Number.isFinite(date.getTime()) && (
            <time dateTime={entry.publishedAt ?? undefined}>
              {new Intl.DateTimeFormat(locale, {
                dateStyle: 'medium',
                timeZone: 'Asia/Shanghai',
              }).format(date)}
            </time>
          )}
        </div>
        <h3 className="text-xl font-medium wrap-anywhere">{entry.title}</h3>
        {entry.summary && (
          <p className="text-sm leading-relaxed wrap-anywhere text-base-content/75">
            {entry.summary}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Link
          className="shiro-link--underline text-sm font-medium"
          href={publicationPath(entry)}
        >
          {t('openReading')}
        </Link>
        <StyledButton
          type="button"
          variant="secondary"
          disabled={pool.data.length < 2}
          onClick={() => setPick((current) => current + 1)}
        >
          {t('anotherReading')}
        </StyledButton>
      </div>
    </div>
  )
}
