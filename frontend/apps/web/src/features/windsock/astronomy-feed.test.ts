import { describe, expect, it, vi } from 'vitest'

import {
  createAstronomyLoader,
  readApodEntries,
  readEpicImage,
} from './astronomy-feed'
import { readAstronomyFeed } from './astronomy-wire'

vi.mock('server-only', () => ({}))

const previewUrl =
  'https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/2026/earth.jpg?w=5120&h=2880&fit=clip'
const nasaEntry = {
  date: '2026-12-02',
  title: 'Earth &amp; Moon',
  credit: '<b>Image Credit: </b><a href="https://www.nasa.gov/">NASA</a>',
  copyright: 'NASA',
  permalink: 'https://science.nasa.gov/image-article/apod-2026-earth/',
  media_type: 'image',
  hdurl: previewUrl,
}
const epicEntry = {
  date: '2026-12-01 12:00:00',
  image: 'epic_1b_20261201120000',
}

describe('Windsock astronomy sources', () => {
  it('uses NASA credit as text and suppresses third-party image reuse', () => {
    const photographer = {
      ...nasaEntry,
      date: '2026-12-01',
      credit: '<a href="https://example.com">Photographer &#x263d;</a>',
      copyright: 'Photographer',
    }
    const [nasa, external] = readApodEntries([photographer, nasaEntry])
    expect(nasa).toMatchObject({
      date: nasaEntry.date,
      title: 'Earth & Moon',
      credit: 'NASA',
      imageUrl: previewUrl.replace('w=5120&h=2880', 'w=1280&h=720'),
    })
    expect(external).toMatchObject({
      date: photographer.date,
      credit: 'Photographer ☽',
      imageUrl: null,
    })
  })

  it('blocks invalid dates, unsafe originals and non-NASA media', () => {
    expect(readApodEntries([{ ...nasaEntry, date: '2026-02-30' }])).toEqual([])
    expect(
      readApodEntries([
        {
          ...nasaEntry,
          permalink: 'https://science.nasa.gov.example.com/apod',
        },
      ]),
    ).toEqual([])
    expect(
      readApodEntries([
        { ...nasaEntry, hdurl: 'https://example.com/earth.jpg' },
      ])[0]?.imageUrl,
    ).toBeNull()
    const entry = readApodEntries([nasaEntry])[0]
    expect(
      readAstronomyFeed({
        entries: [{ ...entry, imageUrl: 'javascript:alert(1)' }],
        fallback: {
          date: '2026-12-01',
          imageUrl: 'https://example.com/earth.jpg',
        },
      }),
    ).toEqual({ entries: [{ ...entry, imageUrl: null }], fallback: null })
  })

  it('uses a dated NASA EPIC archive photo as a separately labeled fallback', () => {
    const entry = readEpicImage([epicEntry, { date: 'invalid', image: 'bad' }])
    expect(entry).toEqual({
      date: '2026-12-01',
      imageUrl:
        'https://epic.gsfc.nasa.gov/archive/natural/2026/12/01/jpg/epic_1b_20261201120000.jpg',
      sourceUrl: 'https://epic.gsfc.nasa.gov/?date=2026-12-01',
    })
  })

  it('shares refreshes and independently expires stale upstream data', async () => {
    let time = 0
    let apodAvailable = true
    const fetcher = vi.fn<typeof fetch>(
      async (input: Parameters<typeof fetch>[0]) => {
        if (String(input).includes('science.nasa.gov'))
          return Response.json(apodAvailable ? [nasaEntry] : null, {
            status: apodAvailable ? 200 : 503,
          })
        return Response.json([epicEntry])
      },
    )
    const load = createAstronomyLoader(fetcher, () => time)
    const [one, two] = await Promise.all([load(), load()])
    expect(one).toEqual(two)
    expect(fetcher).toHaveBeenCalledTimes(2)
    await load()
    expect(fetcher).toHaveBeenCalledTimes(2)

    apodAvailable = false
    time = 31 * 60 * 1000
    expect((await load()).entries[0]?.date).toBe(nasaEntry.date)
    time = 37 * 60 * 60 * 1000
    expect(await load()).toEqual({
      entries: [],
      fallback: readEpicImage([epicEntry]),
    })
  })
})
