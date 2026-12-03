// 将匿名公开端点返回的 unknown 校验后交给 Shiro，各调用者共用同一字段映射。
import 'server-only'

import { cache } from 'react'

import { isRecord } from '~/lib/django-browser'
import { safeWebUrl } from '~/lib/profile-links'

import { getPublicJson } from './client'
import type {
  DjangoContent,
  DjangoContentDetail,
  DjangoContentKind,
  DjangoContentOptions,
  DjangoContentPage,
  DjangoHeading,
  DjangoSite,
  DjangoTag,
} from './types'
import { maxDjangoSearchLength } from './types'
import {
  DjangoPublicError,
  invalidDjangoResponse,
  isInteger,
  isTagSlug,
  publicAuthorId,
  publicSlug,
  readDjangoCard,
  readDjangoPage,
  readDjangoTag,
} from './wire'

const defaultPageSize = 9
const maxPageSize = 30

function readHeading(value: unknown): DjangoHeading {
  if (!isRecord(value)) throw invalidDjangoResponse()
  const { id, title, level } = value
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    !isInteger(level, 1) ||
    level > 6
  ) {
    throw invalidDjangoResponse()
  }
  return { id, title, level }
}

/** 获取首页公开身份，不向 Django 发送会话或认证凭据。 */
export const getDjangoSite = cache(
  async (locale: string): Promise<DjangoSite> => {
    const value = await getPublicJson('/site', new URLSearchParams({ locale }))
    if (!isRecord(value)) throw invalidDjangoResponse()
    const { name, owner, contact, github } = value
    if (
      typeof name !== 'string' ||
      typeof owner !== 'string' ||
      typeof contact !== 'string' ||
      typeof github !== 'string'
    ) {
      throw invalidDjangoResponse()
    }
    const { copy } = value
    const localizedCopy =
      isRecord(copy) &&
      typeof copy.welcome === 'string' &&
      typeof copy.about === 'string' &&
      typeof copy.about_title === 'string' &&
      Array.isArray(copy.quotes) &&
      copy.quotes.every((line: unknown) => typeof line === 'string')
        ? {
            welcome: copy.welcome,
            about: copy.about,
            aboutTitle: copy.about_title,
            quotes: copy.quotes,
          }
        : undefined
    return { name, owner, contact, github, copy: localizedCopy }
  },
)

/** 读取 Django 管理的标签与稳定 slug，供分类筛选使用。 */
export async function getDjangoTags(): Promise<DjangoTag[]> {
  const value = await getPublicJson('/tags')
  if (!Array.isArray(value)) throw invalidDjangoResponse()
  return value.map(readDjangoTag)
}

/** 读取指定种类的一页公开内容，排序由 Django 负责。 */
export async function getDjangoContents(
  kind: DjangoContentKind,
  {
    page = 1,
    pageSize = defaultPageSize,
    q = '',
    tag = '',
    authorId,
    source,
  }: DjangoContentOptions = {},
): Promise<DjangoContentPage> {
  if (
    (kind !== 'article' && kind !== 'project') ||
    !isInteger(page, 1) ||
    !isInteger(pageSize, 1) ||
    typeof q !== 'string' ||
    typeof tag !== 'string' ||
    (authorId !== undefined && !publicAuthorId.test(authorId))
  ) {
    throw new RangeError('无效的公开内容列表参数。')
  }
  const search = q.trim()
  const tagSlug = tag.trim()
  // Python 的 len 按 Unicode 码点计数，JS 的 string.length 会把部分字符算成两位。
  if (
    [...search].length > maxDjangoSearchLength ||
    (tagSlug && !isTagSlug(tagSlug))
  ) {
    throw new RangeError('无效的关键词或标签。')
  }
  const params = new URLSearchParams({
    type: kind,
    page: String(page),
    page_size: String(Math.min(pageSize, maxPageSize)),
  })
  if (search) params.set('q', search)
  if (tagSlug) params.set('tag', tagSlug)
  if (authorId) params.set('author', authorId)
  if (source) params.set('source', source)
  const result = readDjangoPage(
    await getPublicJson('/contents', params),
    readDjangoCard,
  )
  if (
    result.entries.some(
      (entry) =>
        entry.kind !== kind || (authorId && entry.authorId !== authorId),
    )
  )
    throw invalidDjangoResponse()
  return result
}

/** 首页在两个有上限的请求内读取公开文章和项目，沿用原有内容种类。 */
export async function getDjangoHome(): Promise<{
  articles: DjangoContent[]
  projects: DjangoContent[]
}> {
  const [articles, projects] = await Promise.all([
    getDjangoContents('article', { pageSize: maxPageSize }),
    getDjangoContents('project', { pageSize: maxPageSize }),
  ])
  return { articles: articles.entries, projects: projects.entries }
}

/** 读取公开详情，保留 Django 已清洗的正文 HTML 和目录。 */
export async function getDjangoContent(
  slug: string,
): Promise<DjangoContentDetail> {
  if (!publicSlug.test(slug))
    throw new DjangoPublicError(404, '找不到该公开内容。')
  const value = await getPublicJson(`/contents/${slug}`)
  if (!isRecord(value) || !isRecord(value.revision) || value.slug !== slug)
    throw invalidDjangoResponse()
  const { revision } = value
  const { html, headings, demo_url: demoUrl, source_url: sourceUrl } = revision
  if (typeof html !== 'string' || !Array.isArray(headings))
    throw invalidDjangoResponse()
  return {
    ...readDjangoCard(value),
    html,
    headings: headings.map(readHeading),
    demoUrl: safeWebUrl(demoUrl),
    sourceUrl: safeWebUrl(sourceUrl),
  }
}
