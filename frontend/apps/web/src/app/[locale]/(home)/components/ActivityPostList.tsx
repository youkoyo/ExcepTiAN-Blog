'use client'

import { m } from 'motion/react'
import { useTranslations } from 'next-intl'

import { AuthorLink } from '~/components/modules/author/AuthorLink'
import { Divider } from '~/components/ui/divider'
import { RelativeTime } from '~/components/ui/relative-time'
import { Spring } from '~/constants/spring'
import type { DjangoContent } from '~/lib/django-public'

import { recentPublicationLimit, useHomeQueryData } from '../query'
import { PublicationTitle } from './PublicationTitle'

export const ActivityPostList = () => {
  const t = useTranslations('post')
  const common = useTranslations('common')
  const { articles, projects } = useHomeQueryData()

  return (
    <m.section
      initial={{ opacity: 0.0001, y: 50 }}
      whileInView={{ opacity: 1, y: 0 }}
      transition={Spring.presets.snappy}
      className="mt-8 flex flex-col gap-4 lg:mt-0"
      viewport={{ once: true }}
    >
      <PublicationList
        id="articles"
        title={t('recent_posts')}
        emptyMessage={common('empty_nothing')}
        entries={articles}
      />
      <Divider />
      <PublicationList
        id="projects"
        title={common('nav_projects')}
        emptyMessage={common('empty_nothing')}
        entries={projects}
      />
    </m.section>
  )
}

function PublicationList({
  id,
  title,
  entries,
  emptyMessage,
}: {
  id: string
  title: string
  entries: DjangoContent[]
  emptyMessage: string
}) {
  return (
    <section id={id} className="scroll-mt-28">
      <h2 className="text-2xl font-medium leading-loose">{title}</h2>
      {entries.length > 0 ? (
        <ul className="shiro-timeline mt-4">
          {entries.slice(0, recentPublicationLimit).map((entry) => (
            <li key={entry.id} className="min-w-0">
              <PublicationTitle entry={entry} className="wrap-anywhere" />
              {/* 作者与时间共用次要信息行，窄屏可换行且两个链接互相独立。 */}
              <div className="mb-1 mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-base-content/75">
                <AuthorLink
                  id={entry.authorId}
                  name={entry.author}
                  avatarUrl={entry.authorAvatarUrl}
                  showAvatar
                />
                {entry.publishedAt && (
                  <time dateTime={entry.publishedAt} className="text-xs">
                    <RelativeTime
                      date={entry.publishedAt}
                      displayAbsoluteTimeAfterDay={180}
                    />
                  </time>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm opacity-70">{emptyMessage}</p>
      )}
    </section>
  )
}
