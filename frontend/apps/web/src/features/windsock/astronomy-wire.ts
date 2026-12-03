import { isRecord } from '~/lib/django-browser'

export const apodHomepage = 'https://science.nasa.gov/apod/'

type MediaType = 'image' | 'video' | 'iframe'

export type AstronomyEntry = {
  date: string
  title: string
  sourceUrl: string
  credit: string | null
  mediaType: MediaType
  imageUrl: string | null
}

export type AstronomyFallback = {
  date: string
  imageUrl: string
  sourceUrl: string
}

export type AstronomyFeed = {
  entries: AstronomyEntry[]
  fallback: AstronomyFallback | null
}

export function isAstronomyDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const date = new Date(`${value}T00:00:00Z`)
  return (
    !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  )
}

function nasaUrl(value: unknown) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port
    )
      return url
  } catch {
    // A missing or malformed link has no preview.
  }
  return null
}

export function readApodSourceUrl(value: unknown): string | null {
  const url = nasaUrl(value)
  return url?.hostname === 'science.nasa.gov' &&
    /^\/image-article\/apod-[a-z\d-]+\/?$/.test(url.pathname)
    ? `${url.origin}${url.pathname}`
    : null
}

export function readApodImageUrl(value: unknown): string | null {
  const url = nasaUrl(value)
  if (!url || !/\.(?:jpe?g|png|webp)$/i.test(url.pathname)) return null
  if (
    url.hostname === 'assets.science.nasa.gov' &&
    url.pathname.startsWith('/dynamicimage/assets/science/cds/apod/')
  )
    return url.href
  if (
    url.hostname === 'apod.nasa.gov' &&
    url.pathname.startsWith('/apod/image/')
  )
    return url.href
  return null
}

export function readEpicFallback(value: unknown): AstronomyFallback | null {
  if (!isRecord(value) || !isAstronomyDate(value.date)) return null
  const url = nasaUrl(value.imageUrl)
  const archive = value.date.replaceAll('-', '/')
  if (
    url?.hostname !== 'epic.gsfc.nasa.gov' ||
    !url.pathname.startsWith(`/archive/natural/${archive}/jpg/`) ||
    !/\/epic_1b_\d{14}\.jpg$/.test(url.pathname)
  )
    return null
  return {
    date: value.date,
    imageUrl: `${url.origin}${url.pathname}`,
    sourceUrl: `https://epic.gsfc.nasa.gov/?date=${value.date}`,
  }
}

export function readApodMediaType(value: unknown): MediaType {
  if (value === 'video' || value === 'iframe') return value
  return 'image'
}

/** Check the same-origin JSON before using it in links and image requests. */
export function readAstronomyFeed(value: unknown): AstronomyFeed {
  if (!isRecord(value) || !Array.isArray(value.entries))
    throw new Error('Invalid astronomy feed')
  const entries: AstronomyEntry[] = value.entries
    .slice(0, 2)
    .flatMap((item) => {
      if (
        !isRecord(item) ||
        !isAstronomyDate(item.date) ||
        typeof item.title !== 'string' ||
        !item.title.trim()
      )
        return []
      const sourceUrl = readApodSourceUrl(item.sourceUrl)
      if (!sourceUrl) return []
      return [
        {
          date: item.date,
          title: item.title,
          sourceUrl,
          credit: typeof item.credit === 'string' ? item.credit : null,
          mediaType: readApodMediaType(item.mediaType),
          imageUrl: readApodImageUrl(item.imageUrl),
        },
      ]
    })
  return { entries, fallback: readEpicFallback(value.fallback) }
}
