'use client'

import { useTranslations } from 'next-intl'

import { AuthorLink } from '~/components/modules/author/AuthorLink'
import type { DjangoContent } from '~/lib/django-public'

import { PublicationTitle } from './PublicationTitle'

/** 译文决定作者、发布动作和作品链接的顺序。 */
export const ActivityCard = ({ activity }: { activity: DjangoContent }) => {
  const t = useTranslations('home')

  return (
    <p className="min-w-0 py-2 text-base leading-relaxed text-base-content/75">
      {t.rich(
        activity.kind === 'project'
          ? 'activity_published_project'
          : 'activity_published_article',
        {
          author: () => (
            <AuthorLink
              id={activity.authorId}
              name={activity.author}
              avatarUrl={activity.authorAvatarUrl}
              showAvatar
            />
          ),
          title: () => (
            <PublicationTitle
              entry={activity}
              className="font-semibold wrap-anywhere text-base-content"
            />
          ),
        },
      )}
    </p>
  )
}
