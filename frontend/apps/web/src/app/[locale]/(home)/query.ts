import { skipToken, useQuery } from '@tanstack/react-query'

import type { getDjangoHome } from '~/lib/django-public'

type HomeData = Awaited<ReturnType<typeof getDjangoHome>>

export const queryKey = ['django-home'] as const
export const recentPublicationLimit = 5
const emptyHome: HomeData = { articles: [], projects: [] }

// Server hydration fills the home query so widgets never request the old API.
export function useHomeQueryData(): HomeData {
  return useQuery<HomeData>({ queryKey, queryFn: skipToken }).data ?? emptyHome
}

export function sortHomePublications({ articles, projects }: HomeData) {
  return [...articles, ...projects].sort(
    (a, b) =>
      (b.publishedAt ? Date.parse(b.publishedAt) : 0) -
      (a.publishedAt ? Date.parse(a.publishedAt) : 0),
  )
}
