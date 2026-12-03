// Django 的 OpenAPI 字段在服务器边界统一转成 Shiro 可直接消费的结构。

export type DjangoContentKind = 'article' | 'project'
export type DjangoArticleSource = 'community' | 'digest'

// 取自 Django PublicFilters，同时供无服务器依赖的表单配置使用。
export const maxDjangoSearchLength = 120
export const maxDjangoTagSlugLength = 60

export interface DjangoContentOptions {
  page?: number
  pageSize?: number
  q?: string
  tag?: string
  authorId?: string
  source?: DjangoArticleSource
}

export interface DjangoSite {
  name: string
  owner: string
  contact: string
  github: string
  copy?: {
    welcome: string
    quotes: string[]
    aboutTitle: string
    about: string
  }
}

export interface DjangoTag {
  id: number
  name: string
  slug: string
}

export interface DjangoContent {
  id: number
  slug: string
  kind: DjangoContentKind
  author: string
  authorId?: string
  authorAvatarUrl?: string
  featured: boolean
  publishedAt: string | null
  title: string
  summary: string
  coverUrl?: string
  inlineImageUrl?: string
  tags: DjangoTag[]
}

export interface DjangoPage<T> {
  count: number
  hasNext: boolean
  hasPrevious: boolean
  entries: T[]
}

export type DjangoContentPage = DjangoPage<DjangoContent>

export interface DjangoHeading {
  id: string
  title: string
  level: number
}

export interface DjangoContentDetail extends DjangoContent {
  /** Django 内容渲染器生成并经过 HTML 允许列表的公开正文。 */
  html: string
  headings: DjangoHeading[]
  demoUrl?: string
  sourceUrl?: string
}
