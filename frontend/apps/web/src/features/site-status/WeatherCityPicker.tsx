'use client'

import { Popover } from '@base-ui/react/popover'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { type FormEvent, type ReactNode, useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { popoverSurfaceClassName } from '~/components/ui/popover-surface'
import { clsxm } from '~/lib/helper'

import { getLocalWeather, weatherKey } from './api'
import styles from './HeaderReaderConditions.module.css'

/** A manual city preference covers loopback and networks with ambiguous IP locations. */
export function WeatherCityPicker({
  city,
  onChange,
  children,
}: {
  city: string
  onChange: (city: string) => void
  children: ReactNode
}) {
  const t = useTranslations('home.status')
  const locale = useLocale()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(city)
  const lookup = useMutation({
    mutationFn: (name: string) => getLocalWeather(locale, undefined, name),
    onSuccess: (weather, name) => {
      if (!weather) return
      client.setQueryData(weatherKey(locale, name), weather)
      onChange(name)
      setOpen(false)
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.trim()
    if (name.length >= 2 && !lookup.isPending) lookup.mutate(name)
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (nextOpen) {
          setDraft(city)
          lookup.reset()
        }
      }}
    >
      <Popover.Trigger className={styles.weather} title={t('chooseCity')}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-50"
        >
          <Popover.Popup
            className={clsxm(
              popoverSurfaceClassName,
              'w-[min(18rem,calc(100vw-1.5rem))] bg-base-100 p-4 text-base-content outline-none',
            )}
          >
            <Popover.Title className="mb-3 text-sm font-semibold">
              {t('chooseCity')}
            </Popover.Title>
            <form onSubmit={submit}>
              <label className="grid gap-1 text-sm">
                {t('cityField')}
                <Input
                  value={draft}
                  maxLength={80}
                  onChange={(event) => {
                    setDraft(event.target.value)
                    if (!lookup.isPending) lookup.reset()
                  }}
                  disabled={lookup.isPending}
                  required
                />
              </label>
              {(lookup.isError || (lookup.isSuccess && !lookup.data)) && (
                <p role="alert" className="mt-2 text-xs text-base-content/75">
                  {lookup.isError ? t('weatherUnavailable') : t('cityNotFound')}
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                {city && (
                  <StyledButton
                    type="button"
                    variant="secondary"
                    disabled={lookup.isPending}
                    onClick={() => {
                      onChange('')
                      setOpen(false)
                    }}
                  >
                    {t('autoCity')}
                  </StyledButton>
                )}
                <StyledButton
                  type="submit"
                  disabled={draft.trim().length < 2 || lookup.isPending}
                >
                  {lookup.isPending ? t('locating') : t('applyCity')}
                </StyledButton>
              </div>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
