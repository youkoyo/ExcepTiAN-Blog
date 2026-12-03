// Use the existing content card contract and keep recommendation data in per-account memory.
import { queryOptions } from '@tanstack/react-query'

import {
  HttpError,
  isRecord,
  requestJson,
  requestSameOrigin,
} from '~/lib/django-browser'
import { readDjangoCard } from '~/lib/django-public/wire'

export const recommendationsKey = (email: string) =>
  ['private', email, 'recommendations'] as const

function readRecommendations(payload: unknown) {
  if (!Array.isArray(payload))
    throw new Error('Invalid recommendations response')
  return payload.map((row: unknown) => {
    if (
      !isRecord(row) ||
      !Array.isArray(row.topics) ||
      !row.topics.every((topic: unknown) => typeof topic === 'string')
    ) {
      throw new Error('Invalid recommendation topics')
    }
    return { content: readDjangoCard(row.content), topics: row.topics }
  })
}

export const recommendationsQuery = (email: string) =>
  queryOptions({
    queryKey: recommendationsKey(email),
    queryFn: async ({ signal }) =>
      readRecommendations(
        await requestJson('/api/v1/me/recommendations', { signal }),
      ),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    meta: { persist: false },
  })

/** Record only displayed public result IDs. The server resolves topics and consent. */
export async function reportSearchTopics(contentIds: number[]): Promise<void> {
  const response = await requestSameOrigin('/api/v1/me/interests/search', {
    method: 'POST',
    body: { content_ids: contentIds },
  })
  if (response.status !== 204) throw new HttpError(response.status)
}
