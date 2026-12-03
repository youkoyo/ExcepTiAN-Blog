'use client'

import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

import {
  getLocalWeather,
  readWeatherCity,
  saveWeatherCity,
  weatherKey,
} from './api'
import styles from './HeaderReaderConditions.module.css'
import { WeatherCityPicker } from './WeatherCityPicker'

function weatherKind(code: number, day: boolean) {
  if (code === 0)
    return day ? (['☀️', 'clear'] as const) : (['🌙', 'clear'] as const)
  if (code < 3)
    return day ? (['⛅', 'cloud'] as const) : (['☁️', 'cloud'] as const)
  if (code === 3) return ['☁️', 'cloud'] as const
  if (code < 50) return ['🌫️', 'fog'] as const
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return ['❄️', 'snow'] as const
  if (code >= 95) return ['⛈️', 'storm'] as const
  return ['🌧️', 'rain'] as const
}

function formatTime(now: Date, locale: string, timeZone?: string) {
  const options = { dateStyle: 'short', timeStyle: 'short' } as const
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(now)
  } catch {
    return new Intl.DateTimeFormat(locale, options).format(now)
  }
}

/** Keep personal city/weather and the local clock out of the server-rendered HTML. */
export function HeaderReaderConditions() {
  const t = useTranslations('home.status')
  const locale = useLocale()
  const [now, setNow] = useState<Date>()
  const [selectedCity, setSelectedCity] = useState<string>()
  useEffect(() => {
    setSelectedCity(readWeatherCity())
    const tick = () => setNow(new Date())
    tick()
    const timer = window.setInterval(tick, 15_000)
    return () => window.clearInterval(timer)
  }, [])
  const weather = useQuery({
    queryKey: weatherKey(locale, selectedCity ?? ''),
    queryFn: ({ signal }) => getLocalWeather(locale, signal, selectedCity),
    enabled: selectedCity !== undefined,
    staleTime: 600_000,
    refetchInterval: 600_000,
    retry: false,
    meta: { persist: false },
  })
  const conditions = weather.data?.conditions
  const kind = conditions
    ? weatherKind(conditions.code, conditions.isDay)
    : null
  const city = weather.data?.city
  const time = now && formatTime(now, locale, weather.data?.timeZone)
  const weatherLabel = weather.isPending
    ? t('locating')
    : weather.isError
      ? t('weatherUnavailable')
      : t('chooseCity')

  function changeCity(city: string) {
    setSelectedCity(city)
    try {
      saveWeatherCity(city)
    } catch {
      // The in-memory preference still works when browser storage is unavailable.
    }
  }

  return (
    <section aria-label={t('weatherLabel')} className={styles.status}>
      <WeatherCityPicker city={selectedCity ?? ''} onChange={changeCity}>
        {city ? (
          <>
            {kind && (
              <span role="img" aria-label={t(kind[1])} className={styles.icon}>
                {kind[0]}
              </span>
            )}
            <span
              className="min-w-0 truncate"
              title={selectedCity ? city : t('estimatedCity', { city })}
            >
              {city}
            </span>
            <span
              className={styles.temperature}
              title={!conditions ? t('weatherUnavailable') : undefined}
            >
              {conditions ? `${conditions.temperature}°C` : '—°'}
            </span>
          </>
        ) : (
          <span className={styles.unavailable}>{weatherLabel}</span>
        )}
      </WeatherCityPicker>
      {now && (
        <time
          className={styles.clock}
          dateTime={now.toISOString()}
          title={t('localTime')}
        >
          {time}
        </time>
      )}
    </section>
  )
}
