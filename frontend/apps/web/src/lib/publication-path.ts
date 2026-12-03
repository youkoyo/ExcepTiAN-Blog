import type { DjangoContent, DjangoContentKind } from './django-public/types'

// 路径规则和 Django RSS、站点地图中的公开路径一致。
export const publicationLists: Record<DjangoContentKind, string> = {
  article: '/blog',
  project: '/projects',
}

export function publicationPath(entry: Pick<DjangoContent, 'kind' | 'slug'>) {
  return `${publicationLists[entry.kind]}/${encodeURIComponent(entry.slug)}`
}
