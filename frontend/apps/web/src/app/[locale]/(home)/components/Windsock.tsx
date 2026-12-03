'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import * as Tabs from '~/components/ui/tabs/Tabs'
import { AstronomyPanel } from '~/features/windsock/astronomy-panel'
import { DrawWindPanel } from '~/features/windsock/draw-wind-panel'
import { GeographyPanel } from '~/features/windsock/geography-panel'
import { RadioPanel } from '~/features/windsock/radio-panel'
import { clsxm } from '~/lib/helper'

import { WindReadingPanel } from './WindReadingPanel'

const directions = [
  {
    id: 'astronomy',
    icon: 'i-mingcute-star-line',
    angle: -42,
    Panel: AstronomyPanel,
  },
  {
    id: 'reading',
    icon: 'i-mingcute-book-2-line',
    angle: -21,
    Panel: WindReadingPanel,
  },
  {
    id: 'radio',
    icon: 'i-mingcute-headphone-line',
    angle: 0,
    Panel: RadioPanel,
  },
  {
    id: 'geography',
    icon: 'i-mingcute-location-line',
    angle: 21,
    Panel: GeographyPanel,
  },
  {
    id: 'drawing',
    icon: 'i-mingcute-wind-line',
    angle: 42,
    Panel: DrawWindPanel,
  },
] as const

/** One shared display area keeps the five directions at the original footer location. */
export function Windsock() {
  const t = useTranslations('home.windsock')
  const headingId = useId()
  const [active, setActive] =
    useState<(typeof directions)[number]['id']>('astronomy')
  const [pointerMotion, setPointerMotion] = useState(false)
  const angle = directions.find(({ id }) => id === active)?.angle ?? 0

  return (
    <section
      id="windsock"
      aria-labelledby={headingId}
      className="mt-8 w-full scroll-mt-24 border-t border-border pt-5 sm:mt-10 sm:pt-6"
    >
      <Tabs.Root
        value={active}
        activationMode="manual"
        onValueChange={(value) => {
          const tab = directions.find(({ id }) => id === value)
          if (tab) setActive(tab.id)
        }}
      >
        <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex shrink-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-full border border-border text-accent"
            >
              <i
                className={clsxm(
                  'i-mingcute-navigation-line size-4',
                  pointerMotion &&
                    'motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)]',
                )}
                style={{ transform: `rotate(${angle}deg)` }}
              />
            </span>
            <h2
              id={headingId}
              className="text-xl font-medium tracking-tight sm:text-2xl"
            >
              {t('title')}
            </h2>
          </div>
          <Tabs.List
            aria-labelledby={headingId}
            className="grid grid-cols-5 gap-1 rounded-2xl border border-border bg-base-content/3 p-1 sm:rounded-full md:w-auto"
          >
            {directions.map(({ id, icon }) => (
              <Tabs.Trigger
                key={id}
                value={id}
                raw
                aria-label={t(id)}
                onPointerDown={() => setPointerMotion(true)}
                onKeyDown={() => setPointerMotion(false)}
                className="group flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-0 px-0.5 py-1.5 text-center text-xs leading-tight text-base-content/70 transition-colors duration-150 hover:bg-base-content/5 hover:text-base-content focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-accent motion-reduce:transition-none data-[state=active]:bg-base-100 data-[state=active]:text-base-content data-[state=active]:shadow-xs data-[state=active]:ring-1 data-[state=active]:ring-border data-[state=active]:ring-inset sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-2.5 md:min-h-10"
              >
                <i
                  aria-hidden="true"
                  className={clsxm(
                    icon,
                    'size-4 shrink-0 group-data-[state=active]:text-accent',
                  )}
                />
                <span className="whitespace-nowrap sm:hidden">
                  {t(`compact.${id}`)}
                </span>
                <span className="hidden break-words sm:inline">{t(id)}</span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </header>
        {directions.map(({ id, Panel }) => (
          <Tabs.Content
            key={id}
            value={id}
            className="min-h-[17rem] pt-4 outline-offset-4 focus-visible:outline-accent sm:min-h-[20rem] sm:pt-5"
          >
            <Panel />
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </section>
  )
}
