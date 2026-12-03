// 在调用 Django 前统一解析文章与项目列表的查询参数。
import { publicSlug } from '~/lib/django-public/client'
import {
  maxDjangoSearchLength,
  maxDjangoTagSlugLength,
} from '~/lib/django-public/types'

export type PublicationListQuery = Record<string, string | string[] | undefined>

export interface PublicationListFilters {
  q: string
  tag: string
  page: number
  source?: 'digest'
}

function first(value: PublicationListQuery[string]) {
  if (typeof value === 'string') return value
  return value?.[0] ?? ''
}

/** Parse one value per control and reject filters Django cannot read. */
export function readPublicationListQuery(query: PublicationListQuery) {
  const q = first(query.q).trim()
  const tag = first(query.tag).trim()
  const pageText = first(query.page)
  const page = /^[1-9]\d*$/.test(pageText) ? Number(pageText) : 1
  const queryTooLong = Array.from(q).length > maxDjangoSearchLength
  const badTag = Boolean(
    tag && (tag.length > maxDjangoTagSlugLength || !publicSlug.test(tag)),
  )
  const filters: PublicationListFilters = {
    q: queryTooLong ? '' : q,
    tag: badTag ? '' : tag,
    page: Number.isSafeInteger(page) ? page : 1,
  }
  return { filters, queryTooLong, badTag }
}

/** Keep filters in links without copying DRF's internal URLs. */
export function publicationListHref(
  path: string,
  filters: PublicationListFilters,
) {
  const query = new URLSearchParams()
  if (filters.q) query.set('q', filters.q)
  if (filters.tag) query.set('tag', filters.tag)
  if (filters.source) query.set('source', filters.source)
  if (filters.page > 1) query.set('page', String(filters.page))
  const suffix = query.toString()
  return suffix ? `${path}?${suffix}` : path
}
