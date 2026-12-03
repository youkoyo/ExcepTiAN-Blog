// Django uses the same content card and pagination envelope in public and private lists.
import { readArticleImageUrl } from '../article-images'
import { isRecord } from '../django-browser'
import { readProfileLinks } from '../profile-links'
import type { DjangoContent, DjangoPage, DjangoTag } from './types'
import { maxDjangoTagSlugLength } from './types'

export const publicSlug = /^[\w-]{1,90}$/
export const publicAuthorId =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/

export class DjangoPublicError extends Error {
  constructor(
    readonly status: 404 | 502 | 504,
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause })
    this.name = 'DjangoPublicError'
  }
}

export function invalidDjangoResponse() {
  return new DjangoPublicError(502, '站点返回的数据格式异常。')
}

export function isTagSlug(value: string): boolean {
  return value.length <= maxDjangoTagSlugLength && publicSlug.test(value)
}

export function isInteger(value: unknown, min: number): value is number {
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= min
  )
}

/** Both server-rendered profiles and deferred hover previews use this response. */
export function readPublicAuthor(value: unknown, id: string) {
  if (
    !isRecord(value) ||
    value.public_id !== id ||
    typeof value.display_name !== 'string' ||
    !isInteger(value.article_count, 0) ||
    !isInteger(value.project_count, 0) ||
    typeof value.bio !== 'string' ||
    !Array.isArray(value.pins)
  ) {
    throw invalidDjangoResponse()
  }
  return {
    id,
    displayName: value.display_name,
    isAgent: value.is_agent === true,
    articleCount: value.article_count,
    projectCount: value.project_count,
    avatarUrl: readArticleImageUrl(value.avatar_url),
    bio: value.bio,
    links: readProfileLinks(value, true),
    pins: value.pins.map(
      (pin: unknown): Pick<DjangoContent, 'kind' | 'slug' | 'title'> => {
        if (
          !isRecord(pin) ||
          (pin.kind !== 'article' && pin.kind !== 'project') ||
          typeof pin.slug !== 'string' ||
          !publicSlug.test(pin.slug) ||
          typeof pin.title !== 'string'
        ) {
          throw invalidDjangoResponse()
        }
        return { kind: pin.kind, slug: pin.slug, title: pin.title }
      },
    ),
  }
}

export function readDjangoTag(value: unknown): DjangoTag {
  if (!isRecord(value)) throw invalidDjangoResponse()
  const { id, name, slug } = value
  if (
    !isInteger(id, 1) ||
    typeof name !== 'string' ||
    typeof slug !== 'string' ||
    !isTagSlug(slug)
  ) {
    throw invalidDjangoResponse()
  }
  return { id, name, slug }
}

/** Read the existing DRF ContentCard shape without exposing unrelated fields. */
export function readDjangoCard(value: unknown): DjangoContent {
  if (!isRecord(value) || !isRecord(value.revision))
    throw invalidDjangoResponse()
  const { id, slug, kind, author, featured, published_at: publishedAt } = value
  const { title, summary, tags, cover_url: coverUrl } = value.revision
  if (
    !isInteger(id, 1) ||
    typeof slug !== 'string' ||
    !publicSlug.test(slug) ||
    (kind !== 'article' && kind !== 'project') ||
    typeof author !== 'string' ||
    (featured !== undefined && typeof featured !== 'boolean') ||
    (publishedAt != null &&
      (typeof publishedAt !== 'string' ||
        !Number.isFinite(Date.parse(publishedAt)))) ||
    typeof title !== 'string' ||
    (summary !== undefined && typeof summary !== 'string') ||
    !Array.isArray(tags)
  )
    throw invalidDjangoResponse()
  return {
    id,
    slug,
    kind,
    author,
    authorId:
      typeof value.author_id === 'string' &&
      publicAuthorId.test(value.author_id)
        ? value.author_id
        : undefined,
    authorAvatarUrl: readArticleImageUrl(value.author_avatar_url),
    featured: featured ?? false,
    publishedAt: publishedAt ?? null,
    title,
    summary: summary ?? '',
    coverUrl: readArticleImageUrl(coverUrl),
    inlineImageUrl: readArticleImageUrl(value.inline_image_url),
    tags: tags.map(readDjangoTag),
  }
}

/** Keep only pagination flags. The API can return internal hosts in its links. */
export function readDjangoPage<T>(
  value: unknown,
  readRow: (value: unknown) => T,
): DjangoPage<T> {
  if (!isRecord(value)) throw invalidDjangoResponse()
  const { count, next, previous, results } = value
  if (
    !isInteger(count, 0) ||
    (next != null && typeof next !== 'string') ||
    (previous != null && typeof previous !== 'string') ||
    !Array.isArray(results)
  ) {
    throw invalidDjangoResponse()
  }
  return {
    count,
    hasNext: Boolean(next),
    hasPrevious: Boolean(previous),
    entries: results.map(readRow),
  }
}
