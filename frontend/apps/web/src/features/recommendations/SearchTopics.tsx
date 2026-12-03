'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { sessionQuery } from '~/features/account/session-query'

import { recommendationsKey, reportSearchTopics } from './recommendation-api'

/** Count the first visible results once per view, after the browser session has resolved. */
export function SearchTopics({ contentIds }: { contentIds: number[] }) {
  const session = useQuery(sessionQuery)
  const client = useQueryClient()
  const reportedRef = useRef(false)

  useEffect(() => {
    // Server rendering and link prefetches never run this effect. Keep the record out of SSR.
    if (!session.isSuccess || session.isFetching || reportedRef.current) return
    reportedRef.current = true
    const email = session.data?.email
    if (!email) return

    void reportSearchTopics(contentIds)
      .then(() =>
        client.invalidateQueries({ queryKey: recommendationsKey(email) }),
      )
      .catch(() => {
        // An unavailable interest update must not interrupt public search.
      })
  }, [client, contentIds, session.data, session.isFetching, session.isSuccess])

  return null
}
