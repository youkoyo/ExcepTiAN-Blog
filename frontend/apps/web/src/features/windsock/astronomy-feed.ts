import 'server-only'

import { isRecord } from '~/lib/django-browser'

import {
  type AstronomyEntry,
  type AstronomyFallback,
  type AstronomyFeed,
  isAstronomyDate,
  readApodImageUrl,
  readApodMediaType,
  readApodSourceUrl,
  readEpicFallback,
} from './astronomy-wire'

const apodFeedUrl =
  'https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=2'
const epicFeedUrl = 'https://epic.gsfc.nasa.gov/api/natural'
const freshnessMs = 30 * 60 * 1000
const retryMs = 60 * 1000
const maxStaleMs = 36 * 60 * 60 * 1000
const fetchTimeoutMs = 4000

const textEntities: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
}

// WordPress sends captions with source links. Keep only plain text for rendering.
function captionText(value: unknown) {
  if (typeof value !== 'string') return ''
  return value
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll(
      /&(#x?[a-f\d]+|amp|apos|gt|lt|nbsp|quot);/gi,
      (entity, code: string) => {
        const named = textEntities[code.toLowerCase()]
        if (named) return named
        const hex = code.toLowerCase().startsWith('#x')
        const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10)
        return point >= 32 &&
          point <= 0x10ffff &&
          !(point >= 0xd800 && point <= 0xdfff)
          ? String.fromCodePoint(point)
          : entity
      },
    )
    .replaceAll(/\s+/g, ' ')
    .trim()
    .slice(0, 300)
}

function sizedPreview(imageUrl: string) {
  const url = new URL(imageUrl)
  if (url.hostname !== 'assets.science.nasa.gov') return imageUrl
  const width = Number(url.searchParams.get('w'))
  const height = Number(url.searchParams.get('h'))
  // Keep NASA's aspect ratio when reducing the resolution of a featured image.
  if (width > 1280 && height > 0) {
    url.searchParams.set('w', '1280')
    url.searchParams.set(
      'h',
      String(Math.max(1, Math.round((height * 1280) / width))),
    )
  }
  return url.href
}

const agencyCredit = /^(?:image credit:\s*)?NASA(?:\s*[/·–-]\s*(?:GSFC|JSC))?$/i

export function readApodEntries(payload: unknown): AstronomyEntry[] {
  if (!Array.isArray(payload)) return []
  const entries = new Map<string, AstronomyEntry>()
  for (const data of payload.slice(0, 2)) {
    if (!isRecord(data) || !isAstronomyDate(data.date)) continue
    const title = captionText(data.title)
    const sourceUrl = readApodSourceUrl(data.permalink ?? data.url)
    if (!title || !sourceUrl) continue
    const credit = captionText(data.credit)
    const rights = captionText(data.copyright)
    // NASA duplicates the credit in both fields on some APODs. A NASA-hosted
    // URL alone does not establish reuse rights for third-party submissions.
    const image =
      agencyCredit.test(credit) && (!rights || agencyCredit.test(rights))
        ? readApodImageUrl(data.hdurl)
        : null
    entries.set(data.date, {
      date: data.date,
      title,
      sourceUrl,
      credit:
        (credit || rights || '').replace(/^image credit:\s*/i, '') || null,
      mediaType: readApodMediaType(data.media_type),
      imageUrl: image ? sizedPreview(image) : null,
    })
  }
  return [...entries.values()].sort((a, b) => b.date.localeCompare(a.date))
}

export function readEpicImage(payload: unknown): AstronomyFallback | null {
  if (!Array.isArray(payload)) return null
  // The EPIC feed is ordered by capture time. Prefer the final valid frame.
  for (const data of payload.slice(0, 36).reverse()) {
    if (
      !isRecord(data) ||
      typeof data.date !== 'string' ||
      typeof data.image !== 'string' ||
      !/^epic_1b_\d{14}$/.test(data.image)
    )
      continue
    const date = data.date.slice(0, 10)
    if (!isAstronomyDate(date)) continue
    const archive = date.replaceAll('-', '/')
    return readEpicFallback({
      date,
      imageUrl: `https://epic.gsfc.nasa.gov/archive/natural/${archive}/jpg/${data.image}.jpg`,
    })
  }
  return null
}

async function requestFeed(
  fetcher: typeof fetch,
  url: string,
  signal: AbortSignal,
) {
  const response = await fetcher(url, {
    cache: 'no-store',
    redirect: 'error',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (
    !response.ok ||
    !response.headers.get('content-type')?.includes('application/json')
  )
    throw new Error('NASA astronomy feed unavailable')
  return (await response.json()) as unknown
}

/** Keep concurrent visitor requests on one bounded refresh per server process. */
export function createAstronomyLoader(fetcher = fetch, now = Date.now) {
  let memo: {
    data: AstronomyFeed
    apodFetchedAt?: number
    epicFetchedAt?: number
    refreshAt: number
  } | null = null
  let pending: Promise<AstronomyFeed> | undefined

  async function refresh() {
    const previous = memo
    const signal = AbortSignal.timeout(fetchTimeoutMs)
    const [apod, epic] = await Promise.allSettled([
      requestFeed(fetcher, apodFeedUrl, signal).then(readApodEntries),
      requestFeed(fetcher, epicFeedUrl, signal).then(readEpicImage),
    ])
    const entries = apod.status === 'fulfilled' ? apod.value : []
    const epicImage = epic.status === 'fulfilled' ? epic.value : null
    const checkedAt = now()
    const freshEnough = (fetchedAt: number | undefined) =>
      fetchedAt !== undefined && checkedAt - fetchedAt <= maxStaleMs
    // Let the two feeds go stale separately so one healthy feed never keeps
    // obsolete results from the other around indefinitely.
    const data = {
      entries: entries.length
        ? entries
        : freshEnough(previous?.apodFetchedAt)
          ? (previous?.data.entries ?? [])
          : [],
      fallback:
        epicImage ??
        (freshEnough(previous?.epicFetchedAt)
          ? (previous?.data.fallback ?? null)
          : null),
    }
    memo = {
      data,
      apodFetchedAt: entries.length ? checkedAt : previous?.apodFetchedAt,
      epicFetchedAt: epicImage ? checkedAt : previous?.epicFetchedAt,
      refreshAt: checkedAt + (entries.length ? freshnessMs : retryMs),
    }
    return data
  }

  return async () => {
    if (memo && now() < memo.refreshAt) return memo.data
    pending ??= refresh().finally(() => {
      pending = undefined
    })
    return pending
  }
}

export const getAstronomy = createAstronomyLoader()
