import { renderPublication } from '~/components/modules/post/PublicationDetail'
import type { Locale } from '~/i18n/config'
import { publicationMetadata } from '~/lib/django-public/publication'

type PageProps = { params: Promise<{ locale: Locale; id: string }> }

export async function generateMetadata({ params }: PageProps) {
  const { locale, id } = await params
  return publicationMetadata('project', id, locale)
}

/** 原 Shiro 的项目卡片现在打开站内公开详情。 */
export default async function ProjectPage({ params }: PageProps) {
  const { locale, id } = await params
  return renderPublication('project', id, locale)
}
