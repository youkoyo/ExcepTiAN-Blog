'use client'

import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'
import { useInView } from 'react-intersection-observer'

import { requestJson } from '~/lib/django-browser'
import { clsxm } from '~/lib/helper'

import { apodHomepage, readAstronomyFeed } from './astronomy-wire'

const smallButton =
  'inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-border px-2.5 text-sm font-medium text-base-content/80 transition-colors duration-150 hover:bg-base-content/5 hover:text-base-content focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-45 motion-reduce:transition-none'

const sourceLink =
  'shiro-link--underline inline-flex items-center gap-1 text-sm font-medium text-base-content focus-visible:outline-2 focus-visible:outline-accent'

/** Read the latest two NASA entries when the reader approaches the footer. */
export function AstronomyPanel() {
  const t = useTranslations('home.windsock')
  const locale = useLocale()
  const formatDate = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  })
  const { ref, inView } = useInView({
    rootMargin: '240px 0px',
    triggerOnce: true,
    fallbackInView: true,
  })
  const [index, setIndex] = useState(0)
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const [failedFallback, setFailedFallback] = useState<string | null>(null)
  const feed = useQuery({
    queryKey: ['windsock', 'astronomy'],
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      readAstronomyFeed(
        await requestJson('/api/windsock/astronomy', { signal }),
      ),
    enabled: inView,
    staleTime: 5 * 60 * 1000,
    retry: false,
    meta: { persist: false },
  })

  const entries = feed.data?.entries ?? []
  const selected = Math.min(index, Math.max(0, entries.length - 1))
  const entry = entries[selected]
  const direct =
    entry?.imageUrl && entry.imageUrl !== failedImage ? entry : null
  const fallback = feed.data?.fallback
  const preview =
    direct ?? (fallback?.imageUrl !== failedFallback ? fallback : null)
  const imageUrl = preview?.imageUrl
  const source = entry?.sourceUrl ?? apodHomepage
  const isVideo = entry?.mediaType === 'video' || entry?.mediaType === 'iframe'
  const dateLabel = (date: string) =>
    formatDate.format(new Date(`${date}T00:00:00Z`))

  return (
    <article
      ref={ref}
      className="grid items-center gap-x-8 gap-y-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-x-12"
    >
      {/* The EPIC preview has its own date and credit next to the image. */}
      <figure className="min-w-0">
        {preview && imageUrl ? (
          <>
            <a
              href={preview.sourceUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={
                direct
                  ? t(isVideo ? 'apodWatch' : 'apodSource')
                  : t('apodFallbackSource')
              }
              className={clsxm(
                'relative block w-full overflow-hidden rounded-xl border border-border bg-base-content/5 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent',
                direct ? 'aspect-[16/10]' : 'aspect-square',
              )}
            >
              <img
                src={imageUrl}
                alt={direct ? direct.title : t('apodPreviewAlt')}
                className="absolute inset-0 size-full object-contain"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() =>
                  (direct ? setFailedImage : setFailedFallback)(imageUrl)
                }
              />
            </a>
            {!direct && (
              <figcaption className="mt-2 flex flex-wrap justify-between gap-x-2 gap-y-1 text-xs leading-relaxed text-base-content/65">
                <span>
                  {t('apodFallbackLabel', { date: dateLabel(preview.date) })}
                </span>
                <span>NASA / DSCOVR EPIC</span>
              </figcaption>
            )}
          </>
        ) : (
          <div className="flex aspect-[16/10] items-center justify-center gap-2.5 rounded-xl border border-border bg-base-content/5 p-4 text-sm text-base-content/75">
            <i
              aria-hidden="true"
              className="i-mingcute-planet-line size-5 shrink-0"
            />
            <p role="status">
              {t(
                feed.isPending
                  ? 'apodLoading'
                  : entry
                    ? 'apodViewOnSource'
                    : 'apodUnavailable',
              )}
            </p>
          </div>
        )}
      </figure>
      <div className="min-w-0 max-w-md space-y-4 md:pb-2">
        <div className="space-y-3">
          {entry ? (
            <div aria-live="polite" className="space-y-2.5">
              <time
                dateTime={entry.date}
                className="block text-sm text-base-content/70 tabular-nums"
              >
                {dateLabel(entry.date)}
              </time>
              <h3 className="text-2xl leading-[1.15] font-semibold tracking-tight wrap-anywhere lg:text-3xl">
                {entry.title}
              </h3>
              {entry.credit && (
                <p className="text-sm leading-relaxed wrap-anywhere text-base-content/75">
                  {t('apodCredit', { credit: entry.credit })}
                </p>
              )}
            </div>
          ) : !feed.isPending && preview ? (
            <p role="status" className="text-sm text-base-content/75">
              {t('apodUnavailable')}
            </p>
          ) : null}
          <a
            href={source}
            target="_blank"
            rel="noreferrer"
            className={sourceLink}
          >
            {t(isVideo ? 'apodWatch' : 'apodSource')}
            <i
              aria-hidden="true"
              className="i-mingcute-arrow-right-up-line size-3.5"
            />
          </a>
        </div>
        {entries.length > 1 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <button
              type="button"
              className={smallButton}
              disabled={selected >= entries.length - 1}
              onClick={() => setIndex(selected + 1)}
            >
              <i aria-hidden="true" className="i-mingcute-left-line size-4" />
              {t('apodPrevious')}
            </button>
            <button
              type="button"
              className={smallButton}
              disabled={selected === 0}
              onClick={() => setIndex(selected - 1)}
            >
              {t('apodNext')}
              <i aria-hidden="true" className="i-mingcute-right-line size-4" />
            </button>
          </div>
        ) : !entries.length && !feed.isPending ? (
          <button
            disabled={feed.isFetching}
            type="button"
            className={smallButton}
            onClick={() => void feed.refetch()}
          >
            {t('retry')}
          </button>
        ) : null}
      </div>
    </article>
  )
}
