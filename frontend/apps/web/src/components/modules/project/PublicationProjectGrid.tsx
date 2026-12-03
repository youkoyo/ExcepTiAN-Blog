import type { DjangoContent } from '~/lib/django-public'

import { ProjectList } from './ProjectList'

/** Map the public archive cards once for both project discovery and author pages. */
export function PublicationProjectGrid({
  entries,
  showAuthor = false,
}: {
  entries: DjangoContent[]
  showAuthor?: boolean
}) {
  return (
    <ProjectList
      projects={entries.map(
        ({
          slug,
          title,
          summary,
          coverUrl,
          inlineImageUrl,
          author,
          authorId,
        }) => ({
          id: slug,
          name: title,
          description: summary,
          coverUrl,
          inlineImageUrl,
          author: showAuthor ? author : undefined,
          authorId,
        }),
      )}
    />
  )
}
