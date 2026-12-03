import { queryOptions } from '@tanstack/react-query'

import { isRecord, requestJson } from '~/lib/django-browser'
import { publicSlug } from '~/lib/django-public/wire'

const inboxPath = '/api/v1/me/comment-replies'

function readReply(value: unknown) {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    !Number.isSafeInteger(value.id) ||
    value.id < 1 ||
    typeof value.article_slug !== 'string' ||
    !publicSlug.test(value.article_slug) ||
    typeof value.article_title !== 'string' ||
    typeof value.author !== 'string' ||
    typeof value.excerpt !== 'string' ||
    typeof value.read !== 'boolean' ||
    typeof value.created_at !== 'string' ||
    !Number.isFinite(Date.parse(value.created_at))
  )
    throw new Error('Invalid comment reply')
  return {
    id: value.id,
    slug: value.article_slug,
    title: value.article_title,
    author: value.author,
    excerpt: value.excerpt,
    read: value.read,
    createdAt: value.created_at,
  }
}

export const replyInboxKey = (email: string) =>
  ['private', email, 'comment-replies'] as const

/** The avatar badge and inbox share the first page and clear together on logout. */
export function replyInboxQuery(email: string, page = 1) {
  return queryOptions({
    queryKey: [...replyInboxKey(email), page],
    queryFn: async ({ signal }) => {
      const data = await requestJson(`${inboxPath}?page=${page}`, { signal })
      if (
        !isRecord(data) ||
        !Array.isArray(data.results) ||
        typeof data.unread_count !== 'number' ||
        !Number.isSafeInteger(data.unread_count) ||
        data.unread_count < 0
      )
        throw new Error('Invalid comment reply list')
      return {
        entries: data.results.map(readReply),
        unread: data.unread_count,
        previous: typeof data.previous === 'string',
        next: typeof data.next === 'string',
      }
    },
    meta: { persist: false },
    staleTime: 30_000,
    retry: false,
  })
}

export async function markReplyRead(id: number) {
  await requestJson(`${inboxPath}/${id}`, { method: 'PATCH' })
}
