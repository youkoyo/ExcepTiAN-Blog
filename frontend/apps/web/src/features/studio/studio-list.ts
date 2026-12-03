import { isRecord, requestJson } from '~/lib/django-browser'

import { STUDIO_PATH } from './paths'
import type {
  AuthorCard,
  ContentKind,
  ContentState,
  PaginatedAuthorCardList,
} from './schema'

// 状态值取自 Django OpenAPI 的 ContentState。已删除稿件由作者查询排除。
export const studioStates = [
  'draft',
  'pending',
  'published',
  'archived',
] as const satisfies readonly ContentState[]
export const studioKinds = [
  'article',
  'project',
] as const satisfies readonly ContentKind[]

type StudioKind = (typeof studioKinds)[number]
type StudioState = (typeof studioStates)[number]

export type StudioSearchParams = Record<string, string | string[] | undefined>

export type StudioFilters = {
  type?: StudioKind
  status?: StudioState
  page: number
}

/** All filter combinations for one author share the same invalidation key. */
export const studioListKey = (email: string) =>
  ['private', email, 'studio'] as const

type StudioEntry = Pick<AuthorCard, 'id' | 'kind' | 'slug'> & {
  status: StudioState
  title: string
  summary?: string
  updatedAt: string
  hasPublicVersion: boolean
}

type StudioPageResult = Pick<PaginatedAuthorCardList, 'count'> & {
  entries: StudioEntry[]
  hasPrevious: boolean
  hasNext: boolean
}

/** 只保留接口认识的筛选值，翻页以一页为最小值。 */
export function readStudioFilters(query: StudioSearchParams): StudioFilters {
  const type = studioKinds.find((kind) => kind === query.type)
  const status = studioStates.find((state) => state === query.status)
  const page =
    typeof query.page === 'string' && /^[1-9]\d*$/.test(query.page)
      ? Number(query.page)
      : 1
  return { type, status, page: Number.isSafeInteger(page) ? page : 1 }
}

function studioQuery(filters: StudioFilters) {
  const query = new URLSearchParams()
  if (filters.type) query.set('type', filters.type)
  if (filters.status) query.set('status', filters.status)
  if (filters.page > 1) query.set('page', String(filters.page))
  const suffix = query.toString()
  return suffix ? `?${suffix}` : ''
}

export function studioListHref(filters: StudioFilters) {
  return `${STUDIO_PATH}${studioQuery(filters)}`
}

export function readStudioEntry(row: unknown): StudioEntry {
  // AuthorCard 读的是作者工作稿。将响应收窄到列表需要的字段。
  if (!isRecord(row)) throw new Error('Invalid studio entry')
  const kind = studioKinds.find((value) => value === row.kind)
  const status = studioStates.find((value) => value === row.status)
  if (
    !kind ||
    !status ||
    typeof row.id !== 'number' ||
    !Number.isSafeInteger(row.id) ||
    typeof row.slug !== 'string' ||
    !/^[-\w]{1,90}$/.test(row.slug) ||
    typeof row.public !== 'boolean' ||
    typeof row.updated_at !== 'string' ||
    !Number.isFinite(Date.parse(row.updated_at)) ||
    !isRecord(row.revision) ||
    typeof row.revision.title !== 'string'
  ) {
    throw new Error('Invalid studio entry')
  }
  return {
    id: row.id,
    slug: row.slug,
    kind,
    status,
    title: row.revision.title,
    summary:
      typeof row.revision.summary === 'string'
        ? row.revision.summary
        : undefined,
    updatedAt: row.updated_at,
    // 工作稿和公开版可以并存。已下架的内容不再提供公开入口。
    hasPublicVersion: row.public && status !== 'archived',
  }
}

/** 只用当前浏览器会话取资料。分页链接由前端生成，避免转向 Django 内部地址。 */
export async function fetchStudioPage(
  filters: StudioFilters,
  signal: AbortSignal,
): Promise<StudioPageResult> {
  const payload = await requestJson(
    `/api/v1/studio/contents${studioQuery(filters)}`,
    { signal },
  )
  if (
    !isRecord(payload) ||
    typeof payload.count !== 'number' ||
    !Number.isSafeInteger(payload.count) ||
    payload.count < 0 ||
    !Array.isArray(payload.results) ||
    (payload.previous !== null && typeof payload.previous !== 'string') ||
    (payload.next !== null && typeof payload.next !== 'string')
  ) {
    throw new Error('Invalid studio page')
  }
  return {
    count: payload.count,
    entries: payload.results.map(readStudioEntry),
    hasPrevious: Boolean(payload.previous),
    hasNext: Boolean(payload.next),
  }
}
