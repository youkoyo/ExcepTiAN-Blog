import { readArticleImageUrl } from '~/lib/article-images'
import { isRecord, requestJson } from '~/lib/django-browser'
import { publicAuthorId } from '~/lib/django-public/wire'

const commentStates = ['pending', 'approved', 'hidden'] as const
type Status = (typeof commentStates)[number]
export type ArticleComment = {
  id: number
  body: string
  author: string
  authorId?: string
  authorAvatarUrl?: string
  createdAt?: string
  replyTo?: { id: number; author: string; excerpt?: string }
  status: Status
  mine: boolean
}

function readComment(value: unknown): ArticleComment {
  const status = isRecord(value)
    ? commentStates.find((state) => state === value.status)
    : undefined
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    !Number.isSafeInteger(value.id) ||
    typeof value.body !== 'string' ||
    typeof value.author !== 'string' ||
    typeof value.mine !== 'boolean' ||
    !status
  )
    throw new Error('Invalid article comment')

  const replyTo = value.reply_to
  return {
    id: value.id,
    body: value.body,
    author: value.author,
    authorId:
      typeof value.author_id === 'string' &&
      publicAuthorId.test(value.author_id)
        ? value.author_id
        : undefined,
    authorAvatarUrl: readArticleImageUrl(value.author_avatar_url),
    createdAt:
      typeof value.created_at === 'string' &&
      Number.isFinite(Date.parse(value.created_at))
        ? value.created_at
        : undefined,
    mine: value.mine,
    replyTo:
      isRecord(replyTo) &&
      typeof replyTo.id === 'number' &&
      Number.isSafeInteger(replyTo.id) &&
      replyTo.id > 0 &&
      typeof replyTo.author === 'string'
        ? {
            id: replyTo.id,
            author: replyTo.author,
            excerpt:
              typeof replyTo.excerpt === 'string' ? replyTo.excerpt : undefined,
          }
        : undefined,
    status,
  }
}

const articleCommentsPath = (slug: string) =>
  `/api/v1/contents/${encodeURIComponent(slug)}/comments` as const

/** 每一页都从 Django 读取当前会话可见的评论，分页地址不由接口响应决定。 */
export async function readComments(
  slug: string,
  page: number | null,
  focus: number | undefined,
  signal: AbortSignal,
) {
  const response = await requestJson(
    `${articleCommentsPath(slug)}?${page === null && focus ? `focus=${focus}` : `page=${page ?? 1}`}`,
    { signal },
  )
  if (!isRecord(response) || !Array.isArray(response.results))
    throw new Error('Invalid comment list')
  return {
    entries: response.results.map(readComment),
    page:
      typeof response.page === 'number' &&
      Number.isSafeInteger(response.page) &&
      response.page >= 1
        ? response.page
        : (page ?? 1),
    next: typeof response.next === 'string',
    previous: typeof response.previous === 'string',
  }
}

export type CommentWrite =
  | { action: 'create'; body: string; replyToId?: number }
  | { action: 'edit'; id: number; body: string }
  | { action: 'delete'; id: number }

export async function writeComment(slug: string, change: CommentWrite) {
  if (change.action === 'delete') {
    await requestJson(`/api/v1/comments/${change.id}`, { method: 'DELETE' })
    return
  }
  const path =
    change.action === 'create'
      ? articleCommentsPath(slug)
      : (`/api/v1/comments/${change.id}` as const)
  return readComment(
    await requestJson(path, {
      method: change.action === 'create' ? 'POST' : 'PATCH',
      body:
        change.action === 'create' && change.replyToId !== undefined
          ? { body: change.body, reply_to_id: change.replyToId }
          : { body: change.body },
    }),
  )
}
