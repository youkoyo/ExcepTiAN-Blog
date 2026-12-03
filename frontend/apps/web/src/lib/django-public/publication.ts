import 'server-only'

import type { Metadata } from 'next'
import { cache } from 'react'

import type { Locale } from '~/i18n/config'
import { getPathname } from '~/i18n/navigation'
import { publicationPath } from '~/lib/publication-path'

import { DjangoPublicError } from './client'
import { getDjangoContent } from './content'
import type { DjangoContentDetail, DjangoContentKind } from './types'

export type PublicationResult =
  | { status: 'found'; entry: DjangoContentDetail }
  | { status: 'missing' }
  | { status: 'unavailable' }

/** 页面和元数据在同一次渲染共用公开结果。类型不匹配的 URL 一律当作不存在。 */
export const readPublication = cache(
  async (kind: DjangoContentKind, slug: string): Promise<PublicationResult> => {
    try {
      const entry = await getDjangoContent(slug)
      return entry.kind === kind
        ? { status: 'found', entry }
        : { status: 'missing' }
    } catch (error) {
      if (!(error instanceof DjangoPublicError)) throw error
      return { status: error.status === 404 ? 'missing' : 'unavailable' }
    }
  },
)

export async function publicationMetadata(
  kind: DjangoContentKind,
  slug: string,
  locale: Locale,
): Promise<Metadata> {
  const result = await readPublication(kind, slug)
  if (result.status !== 'found') {
    return { robots: { index: false, follow: false } }
  }
  const { entry } = result
  return {
    title: entry.title,
    description: entry.summary,
    alternates: {
      canonical: getPathname({ href: publicationPath(entry), locale }),
    },
    openGraph: {
      type: entry.kind === 'article' ? 'article' : 'website',
      title: entry.title,
      description: entry.summary,
    },
  }
}
