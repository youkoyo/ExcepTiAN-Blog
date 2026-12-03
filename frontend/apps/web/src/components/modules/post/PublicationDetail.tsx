import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { Container } from '~/app/[locale]/posts/(post-detail)/Container'
import { ClientOnly } from '~/components/common/ClientOnly'
import {
  ReadIndicator,
  ReadIndicatorForMobile,
} from '~/components/modules/shared/ReadIndicator'
import { TocAside } from '~/components/modules/toc/TocAside'
import { TocFAB } from '~/components/modules/toc/TocFAB'
import { TocHeadingStrategyProvider } from '~/components/modules/toc/TocHeadingStrategy'
import { OnlyMobile } from '~/components/ui/viewport/OnlyMobile'
import { MAIN_CONTENT_ID } from '~/constants/dom-id'
import { PublicationComments } from '~/features/comments/PublicationComments'
import { PublicationLibrary } from '~/features/library/PublicationLibrary'
import type { Locale } from '~/i18n/config'
import { getPathname, Link } from '~/i18n/navigation'
import type { DjangoContentDetail } from '~/lib/django-public'
import { readPublication } from '~/lib/django-public/publication'
import type { DjangoContentKind } from '~/lib/django-public/types'
import { clsxm } from '~/lib/helper'
import { publicationLists, publicationPath } from '~/lib/publication-path'
import { WrappedElementProvider } from '~/providers/shared/WrappedElementProvider'

import { PostHeading } from './PostHeading'
import { ProjectDemoRecording } from './ProjectDemoRecording'
import { PublicationCover } from './PublicationCover'
import styles from './PublicationDetail.module.css'
import { PublicationMeta } from './PublicationMeta'

/** Keep the title, sanitized body and comments on the same reading column. */
async function PublicationDetail({ entry }: { entry: DjangoContentDetail }) {
  const [t, project] = await Promise.all([
    getTranslations('common'),
    getTranslations('projects'),
  ])
  const listHref = publicationLists[entry.kind]
  const headingIds = entry.headings.map(({ id }) => id)
  const tagLinks = entry.tags.map(({ id, name, slug }) => ({
    id,
    name,
    href: `${listHref}?tag=${encodeURIComponent(slug)}`,
  }))

  return (
    <Container className="mt-14 md:mt-20 lg:mt-24">
      <TocHeadingStrategyProvider headingIds={headingIds}>
        <div className={clsxm(styles.layout, 'mx-auto min-w-0 px-2 sm:px-3')}>
          <header className={clsxm(styles.column, styles.header)}>
            <Link
              href={listHref}
              className="shiro-link--underline mb-5 inline-block text-sm text-base-content/70"
            >
              <span aria-hidden="true">← </span>
              {t(entry.kind === 'project' ? 'nav_projects' : 'nav_posts')}
            </Link>
            <PostHeading
              title={entry.title}
              className="mb-3 text-left text-[clamp(2rem,3vw,3rem)] tracking-tight wrap-anywhere"
            />
            <PublicationMeta entry={entry} tagLinks={tagLinks} />
            {entry.summary && <p className={styles.summary}>{entry.summary}</p>}
            {entry.coverUrl && (
              <PublicationCover src={entry.coverUrl} className="mt-6 w-full" />
            )}
            {entry.kind === 'article' && (
              <PublicationLibrary id={entry.id} slug={entry.slug} />
            )}
            {entry.kind === 'project' && (entry.demoUrl || entry.sourceUrl) && (
              <div className="mt-6 flex flex-wrap gap-4 text-sm">
                {entry.demoUrl && (
                  <a
                    className="shiro-link--underline"
                    href={entry.demoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {project('demo_link')}
                  </a>
                )}
                {entry.sourceUrl && (
                  <a
                    className="shiro-link--underline"
                    href={entry.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {project('source_link')}
                  </a>
                )}
              </div>
            )}
          </header>

          {entry.kind === 'project' && entry.slug === 'personal-blog-case' && (
            <div className={styles.column}>
              <ProjectDemoRecording />
            </div>
          )}

          <WrappedElementProvider eoaDetect className="min-w-0">
            {/* 输入仅来自 Django 公开详情接口，正文已在服务端做 HTML 允许列表清洗。 */}
            <article
              id={MAIN_CONTENT_ID}
              className={clsxm('prose min-w-0', styles.column, styles.body)}
              dangerouslySetInnerHTML={{ __html: entry.html }}
            />
            {headingIds.length > 0 && (
              <div className={styles.rail}>
                <div className={styles.toc}>
                  <ClientOnly>
                    <p className="mb-2 text-sm font-semibold text-base-content">
                      {t('toc_title')}
                    </p>
                    <TocAside
                      treeClassName="static max-h-[65dvh] w-full px-0"
                      accessory={<ReadIndicator as="div" />}
                    />
                  </ClientOnly>
                </div>
              </div>
            )}
            <ReadIndicatorForMobile />
          </WrappedElementProvider>
          {headingIds.length > 0 && (
            <OnlyMobile>
              <TocFAB />
            </OnlyMobile>
          )}
          {entry.kind === 'article' && (
            <div className={styles.column}>
              <PublicationComments slug={entry.slug} />
            </div>
          )}
        </div>
      </TocHeadingStrategyProvider>
    </Container>
  )
}

/** 上游暂时不可用时给出可重试的入口。 */
async function PublicationUnavailable({ href }: { href: string }) {
  const t = await getTranslations('error')
  return (
    <Container>
      <p role="alert" className="text-center">
        {t('500_description')}{' '}
        <a href={href} className="shiro-link--underline">
          {t('refresh')}
        </a>
      </p>
    </Container>
  )
}

/** 直接由路由等待公开结果，确保正文发送前已区分 404 和接口故障。 */
export async function renderPublication(
  kind: DjangoContentKind,
  slug: string,
  locale: Locale,
) {
  const result = await readPublication(kind, slug)
  if (result.status === 'missing') notFound()
  if (result.status === 'unavailable') {
    const href = getPathname({ href: publicationPath({ kind, slug }), locale })
    return <PublicationUnavailable href={href} />
  }
  return <PublicationDetail entry={result.entry} />
}
