import { renderPublication } from '~/components/modules/post/PublicationDetail'
import type { Locale } from '~/i18n/config'
import { publicationMetadata } from '~/lib/django-public/publication'

type PageProps = { params: Promise<{ locale: Locale; slug: string }> }

export async function generateMetadata({ params }: PageProps) {
  const { locale, slug } = await params
  return publicationMetadata('article', slug, locale)
}

/** 公开阅读入口始终由 Django 判断内容是否可见。 */
export default async function ArticlePage({ params }: PageProps) {
  const { locale, slug } = await params
  return renderPublication('article', slug, locale)
}
