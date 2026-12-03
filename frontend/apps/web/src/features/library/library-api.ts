// Read the existing Django LibraryRow and LibraryFields shapes with the site's CSRF client.
import { queryOptions } from '@tanstack/react-query'

import { isRecord, requestJson } from '~/lib/django-browser'
import type { DjangoContent } from '~/lib/django-public/types'
import { readDjangoCard, readDjangoPage } from '~/lib/django-public/wire'

import type { LibraryFilters } from './paths'

const libraryApi = '/api/v1/me/library'
const readingStates = ['', 'later', 'finished'] as const
export type ReadingState = (typeof readingStates)[number]
export type LibraryState = { bookmarked: boolean; reading: ReadingState }

export function isReadingState(value: unknown): value is ReadingState {
  const allowed: readonly unknown[] = readingStates
  return allowed.includes(value)
}

type LibraryRow = LibraryState & { content: DjangoContent }

function readState(value: unknown): LibraryState {
  if (
    !isRecord(value) ||
    typeof value.bookmarked !== 'boolean' ||
    !isReadingState(value.reading)
  ) {
    throw new Error('Invalid saved reading state')
  }
  return { bookmarked: value.bookmarked, reading: value.reading }
}

function readRow(value: unknown): LibraryRow {
  if (!isRecord(value)) throw new Error('Invalid library entry')
  return { ...readState(value), content: readDjangoCard(value.content) }
}

export const libraryListKey = (email: string) =>
  ['private', email, 'library', 'list'] as const

export const libraryListQuery = (email: string, filters: LibraryFilters) =>
  queryOptions({
    queryKey: [...libraryListKey(email), filters],
    queryFn: async ({ signal }) => {
      const query = new URLSearchParams({
        view: filters.view,
        page: String(filters.page),
      })
      return readDjangoPage(
        await requestJson(`${libraryApi}?${query}`, { signal }),
        readRow,
      )
    },
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  })

export const libraryEntryQuery = (email: string, id: number) =>
  queryOptions({
    queryKey: ['private', email, 'library', 'entry', id],
    queryFn: async ({ signal }) =>
      readState(await requestJson(`${libraryApi}/${id}`, { signal })),
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  })

/** Each interaction sends just the changed field, preserving the other setting. */
export async function updateLibraryEntry(
  id: number,
  change: { bookmarked: boolean } | { reading: ReadingState },
): Promise<LibraryState> {
  return readState(
    await requestJson(`${libraryApi}/${id}`, { method: 'PATCH', body: change }),
  )
}
