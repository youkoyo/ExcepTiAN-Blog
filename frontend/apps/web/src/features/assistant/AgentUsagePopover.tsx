'use client'

import { Popover } from '@base-ui/react/popover'
import { useQuery } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'

import { popoverSurfaceClassName } from '~/components/ui/popover-surface'
import { HttpError } from '~/lib/django-browser'
import { clsxm } from '~/lib/helper'

import { LoadingState } from './beautiful-ui/LoadingState'
import { type AgentUsage, agentUsageQuery } from './usage-query'

const actionStyle =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full bg-base-100 px-2.5 text-xs font-medium text-base-content/75 ring-1 ring-zinc-900/10 transition-colors hover:bg-base-content/5 hover:text-base-content focus-visible:ring-2 focus-visible:ring-accent sm:px-3 sm:text-sm dark:ring-white/15'

/** An inline account snapshot that leaves the chat and composer in place. */
export function AgentUsagePopover({
  email,
  streaming,
}: {
  email: string
  streaming: boolean
}) {
  const t = useTranslations('assistant')
  const [open, setOpen] = useState(false)
  const usage = useQuery({
    ...agentUsageQuery(email),
    refetchInterval({ state }) {
      // A stopped stream can release its reservation just after the first refresh.
      if (state.status === 'error') return false
      return (open && streaming) || (state.data?.activeReservation ?? 0) > 0
        ? 3000
        : false
    },
  })

  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (nextOpen) void usage.refetch()
      }}
    >
      <Popover.Trigger aria-label={t('usage.title')} className={actionStyle}>
        <span aria-hidden="true" className="i-mingcute-chart-bar-line size-4" />
        <span className="sm:hidden">{t('usage.shortTitle')}</span>
        <span className="hidden sm:inline">{t('usage.title')}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          align="end"
          collisionPadding={10}
          sideOffset={8}
          className="z-50"
        >
          <Popover.Popup
            className={clsxm(
              popoverSurfaceClassName,
              'max-h-[var(--available-height)] w-[min(20rem,calc(100vw-1.25rem))] overflow-y-auto bg-base-100/95 p-4 text-base-content outline-hidden',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <Popover.Title className="text-sm font-semibold">
                {t('usage.title')}
              </Popover.Title>
              <Popover.Close
                aria-label={t('usage.close')}
                className="inline-grid size-8 shrink-0 place-items-center rounded-full text-base-content/65 hover:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span
                  aria-hidden="true"
                  className="i-mingcute-close-line size-4"
                />
              </Popover.Close>
            </div>
            {usage.isPending && (
              <div className="mt-3 text-sm text-base-content/65" role="status">
                <LoadingState label={t('usage.loading')} />
              </div>
            )}
            {usage.isError && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <p className="text-sm text-base-content/75" role="alert">
                  {usage.error instanceof HttpError &&
                  usage.error.status === 403
                    ? t('issue.access')
                    : t('usage.loadFailed')}
                </p>
                <button
                  className={actionStyle}
                  disabled={usage.isFetching}
                  onClick={() => void usage.refetch()}
                  type="button"
                >
                  {t('retry')}
                </button>
              </div>
            )}
            {usage.isSuccess && <UsageTotals snapshot={usage.data} />}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function UsageTotals({ snapshot }: { snapshot: AgentUsage }) {
  const t = useTranslations('assistant.usage')
  const format = useFormatter()
  const day = format.dateTime(new Date(`${snapshot.date}T00:00:00Z`), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
  const cost = formatEstimate(snapshot, (value) =>
    format.number(Number(value), {
      style: 'currency',
      currency: 'CNY',
      currencyDisplay: 'code',
      minimumFractionDigits: 2,
      maximumFractionDigits: 8,
    }),
  )

  return (
    <div className="mt-1 space-y-3">
      {/* Beautiful UI Context Cards (MIT) pairs a compact context row with the live metrics. */}
      <div className="overflow-hidden rounded-xl border border-border">
        <p className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-base-content/3 p-2.5 text-xs text-base-content/65">
          <time
            className="inline-flex items-center gap-1.5"
            dateTime={snapshot.date}
          >
            <span
              aria-hidden="true"
              className="i-mingcute-calendar-line size-3.5"
            />
            {day}
          </time>
          {t('limit', { count: snapshot.limitTokens })}
        </p>
        <dl className="grid grid-cols-2 divide-x divide-border">
          <div className="p-2.5">
            <dt className="text-xs text-base-content/70">{t('used')}</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">
              {format.number(snapshot.usedTokens)}
            </dd>
          </div>
          <div className="p-2.5">
            <dt className="text-xs text-base-content/70">{t('remaining')}</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">
              {format.number(snapshot.remainingTokens)}
            </dd>
          </div>
        </dl>
      </div>
      {snapshot.activeReservation > 0 && (
        <p className="text-xs leading-relaxed text-base-content/70">
          {t('reservation', { count: snapshot.activeReservation })}
        </p>
      )}
      {snapshot.remainingTokens < snapshot.tokensPerRequest && (
        <p className="text-xs leading-relaxed text-base-content/70">
          {t('requestMinimum', { count: snapshot.tokensPerRequest })}
        </p>
      )}
      <div className="border-t border-border pt-3">
        <p className="text-xs text-base-content/70">{t('estimate')}</p>
        <p className="mt-0.5 text-sm font-medium wrap-anywhere tabular-nums">
          {cost === null ? t('noEstimate') : cost}
        </p>
        {cost !== null && (
          <p className="mt-1 text-xs leading-relaxed text-base-content/65">
            {t('estimateHint')}
          </p>
        )}
        {snapshot.unpricedRequests > 0 && (
          <p className="mt-1 text-xs leading-relaxed text-base-content/70">
            {t('unpriced', { count: snapshot.unpricedRequests })}
          </p>
        )}
      </div>
    </div>
  )
}

/** Render one known amount or a range when official price bands differ. */
function formatEstimate(
  snapshot: AgentUsage,
  amount: (value: string) => string,
) {
  if (snapshot.costMin === null || snapshot.costMax === null) return null
  const minimum = amount(snapshot.costMin)
  const maximum = amount(snapshot.costMax)
  return minimum === maximum ? minimum : `${minimum} – ${maximum}`
}
