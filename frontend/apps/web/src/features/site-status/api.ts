// Normalize the public statistics and weather responses at the browser boundary.
import { isRecord, requestJson } from '~/lib/django-browser'

const statusPath = '/api/v1/site/status'
const weatherCityPreference = 'blog-weather-city'

/** Read the same optional city preference for the navigation and assistant. */
export function readWeatherCity() {
  try {
    return (localStorage.getItem(weatherCityPreference) ?? '')
      .trim()
      .slice(0, 80)
  } catch {
    return ''
  }
}

export function saveWeatherCity(city: string) {
  if (city) localStorage.setItem(weatherCityPreference, city)
  else localStorage.removeItem(weatherCityPreference)
}
export const siteStatusKey = ['site-status'] as const
export const heartbeatInterval = 45_000

export async function pingSite(browserId: string, signal: AbortSignal) {
  if (!/(?:^|;\s*)csrftoken=/.test(document.cookie))
    await requestJson(statusPath, { signal })
  return readStatistics(
    await requestJson(statusPath, {
      method: 'POST',
      body: { browser_id: browserId },
      signal,
    }),
  )
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function readStatistics(value: unknown) {
  if (
    !isRecord(value) ||
    !isCount(value.visitors) ||
    !isCount(value.users) ||
    (value.days_online !== null && !isCount(value.days_online))
  )
    throw new Error('Invalid site statistics response')
  return {
    visitors: value.visitors,
    users: value.users,
    days: value.days_online,
  }
}

export async function getStatistics(signal: AbortSignal) {
  return readStatistics(await requestJson(statusPath, { signal }))
}

export const weatherKey = (locale: string, city: string) =>
  ['local-weather', locale, city] as const

export async function getLocalWeather(
  locale: string,
  signal?: AbortSignal,
  city = '',
) {
  const params = new URLSearchParams({ lang: locale })
  if (city) params.set('city', city)
  const value = await requestJson(`/api/v1/site/weather?${params}`, { signal })
  if (!isRecord(value) || typeof value.city !== 'string') return null
  const { conditions } = value
  return {
    city: value.city,
    timeZone: typeof value.timezone === 'string' ? value.timezone : undefined,
    conditions:
      isRecord(conditions) &&
      isCount(conditions.code) &&
      typeof conditions.temperature === 'number' &&
      typeof conditions.is_day === 'boolean'
        ? {
            code: conditions.code,
            temperature: conditions.temperature,
            isDay: conditions.is_day,
          }
        : undefined,
  }
}
