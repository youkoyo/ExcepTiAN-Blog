'use client'

import { useQuery } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'

import { getStatistics, heartbeatInterval, siteStatusKey } from './api'

/** Share heartbeat updates while still loading statistics if a reader arrives directly. */
export function AboutSiteStats() {
  const t = useTranslations('home.status')
  const format = useFormatter()
  const { data } = useQuery({
    queryKey: siteStatusKey,
    queryFn: ({ signal }) => getStatistics(signal),
    staleTime: 30_000,
    refetchInterval: heartbeatInterval,
    retry: false,
    meta: { persist: false },
  })

  return (
    <section aria-labelledby="about-site-statistics">
      <h2 id="about-site-statistics">{t('statsHeading')}</h2>
      <dl className="not-prose flex flex-wrap gap-x-6 gap-y-2 text-sm leading-relaxed">
        {(['visitors', 'users', 'days'] as const).map((metric) => (
          <div key={metric} className="inline-flex items-baseline gap-2">
            <dt className="text-base-content/70">{t(metric)}</dt>
            <dd className="font-medium text-base-content tabular-nums">
              {data?.[metric] != null ? format.number(data[metric]) : '—'}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
