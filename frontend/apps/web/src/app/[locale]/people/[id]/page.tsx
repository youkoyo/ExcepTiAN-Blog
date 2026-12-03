import { notFound } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { cache } from 'react'

import { WiderContainer } from '~/components/layout/container/Wider'
import { AuthorSocialLinks } from '~/components/modules/author/AuthorSocialLinks'
import { ProfileAvatar } from '~/components/modules/author/ProfileAvatar'
import { PostItemComposer } from '~/components/modules/post/PostItemComposer'
import { ArchivePostPagination } from '~/components/modules/post/PostPagination'
import { PublicationProjectGrid } from '~/components/modules/project/PublicationProjectGrid'
import { NothingFound } from '~/components/modules/shared/NothingFound'
import { AgentProfileSettingsLink } from '~/features/assistant/AgentProfileSettingsLink'
import { Link } from '~/i18n/navigation'
import {
  type DjangoContentKind,
  DjangoPublicError,
  getDjangoContents,
} from '~/lib/django-public'
import { getPublicAuthor } from '~/lib/django-public/authors'
import { archiveLabels } from '~/lib/django-public/list-labels'
import { publicAuthorId } from '~/lib/django-public/wire'
import { publicationPath } from '~/lib/publication-path'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string; page?: string }>
}

// 元数据和页面共用一次公开资料读取。下架最后一件作品后统一显示 404。
const readAuthor = cache(getPublicAuthor)

export async function generateMetadata({ params }: Props) {
  try {
    const author = await readAuthor((await params).id)
    return { title: author.displayName, description: author.bio || undefined }
  } catch (error) {
    if (!(error instanceof DjangoPublicError)) throw error
    return { robots: { index: false, follow: false } }
  }
}

export default async function AuthorPage({ params, searchParams }: Props) {
  const { id } = await params
  const { tab, page } = await searchParams
  const kind = tab === 'projects' ? 'project' : 'article'
  const pageNumber = Number(page ?? '1')
  if (
    !publicAuthorId.test(id) ||
    !Number.isSafeInteger(pageNumber) ||
    pageNumber < 1
  )
    notFound()

  const href = (section: DjangoContentKind, number = 1) => {
    const query = new URLSearchParams()
    if (section === 'project') query.set('tab', 'projects')
    if (number > 1) query.set('page', String(number))
    return `/people/${id}${query.size ? `?${query}` : ''}`
  }

  const [author, result, locale, t, profileLabels] = await Promise.all([
    readAuthor(id),
    getDjangoContents(kind, {
      authorId: id,
      page: pageNumber,
      pageSize: kind === 'project' ? 12 : 9,
    }),
    getLocale(),
    getTranslations('common'),
    getTranslations('account.settings.profile'),
  ]).catch((error: unknown) => {
    if (error instanceof DjangoPublicError && error.status === 404) notFound()
    throw error
  })
  const labels =
    archiveLabels[locale as keyof typeof archiveLabels] ?? archiveLabels.zh
  const tabs = [
    {
      kind: 'article' as const,
      label: t('nav_posts'),
      count: author.articleCount,
    },
    {
      kind: 'project' as const,
      label: t('nav_projects'),
      count: author.projectCount,
    },
  ]

  return (
    <WiderContainer className="px-5 pb-16">
      <header className="flex items-start gap-4 py-10 sm:gap-6 sm:py-14">
        <ProfileAvatar name={author.displayName} src={author.avatarUrl} />
        <div className="min-w-0 space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">
            {author.displayName}
          </h1>
          {author.bio && (
            <p className="max-w-prose text-sm leading-relaxed wrap-anywhere whitespace-pre-line text-base-content/80">
              {author.bio}
            </p>
          )}
          <AuthorSocialLinks links={author.links} />
          {author.isAgent && <AgentProfileSettingsLink />}
        </div>
      </header>
      {author.pins.length > 0 && (
        <section aria-labelledby="pinned-works" className="mb-8 space-y-3">
          <h2 id="pinned-works" className="text-sm font-semibold">
            {profileLabels('pins')}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {author.pins.map((work) => (
              <li key={work.slug} className="min-w-0">
                <Link
                  href={publicationPath(work)}
                  className="block rounded-xl border border-border px-4 py-3 hover:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="text-xs text-base-content/65">
                    {t(work.kind === 'article' ? 'nav_posts' : 'nav_projects')}
                  </span>
                  <span className="mt-1 block font-medium wrap-anywhere">
                    {work.title}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <nav
        aria-labelledby="author-works"
        className="flex items-center gap-6 border-b border-border"
      >
        <h2 id="author-works" className="sr-only">
          {author.displayName}
        </h2>
        {tabs.map((item) => (
          <Link
            key={item.kind}
            href={href(item.kind)}
            aria-current={kind === item.kind ? 'page' : undefined}
            className="inline-flex items-center gap-2 border-b-2 border-transparent px-1 pb-3 text-sm text-base-content/75 hover:text-base-content aria-[current=page]:border-accent aria-[current=page]:font-medium aria-[current=page]:text-base-content"
          >
            {item.label}
            <span className="tabular-nums">{item.count}</span>
          </Link>
        ))}
      </nav>
      {result.entries.length === 0 ? (
        <NothingFound />
      ) : kind === 'project' ? (
        <div className="mt-8">
          <PublicationProjectGrid entries={result.entries} />
        </div>
      ) : (
        <ul aria-label={t('nav_posts')} className="divide-y divide-border">
          {result.entries.map((entry, index) => (
            <PostItemComposer
              key={entry.id}
              entry={entry}
              index={index}
              tagLinks={entry.tags.map(({ id, name, slug }) => ({
                id,
                name,
                href: `/blog?tag=${encodeURIComponent(slug)}`,
              }))}
            />
          ))}
        </ul>
      )}
      <ArchivePostPagination
        label={
          kind === 'project' ? labels.projectPagination : labels.pagination
        }
        previousLabel={labels.previous}
        nextLabel={labels.next}
        previousHref={
          result.hasPrevious ? href(kind, pageNumber - 1) : undefined
        }
        nextHref={result.hasNext ? href(kind, pageNumber + 1) : undefined}
      />
    </WiderContainer>
  )
}
