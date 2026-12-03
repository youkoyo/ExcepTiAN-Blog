'use client'

import { StyledButton } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { FormMenuSelect } from '~/components/ui/select/FormMenuSelect'
import { SearchTopics } from '~/features/recommendations/SearchTopics'
import { Link } from '~/i18n/navigation'
import type { DjangoTag } from '~/lib/django-public'
import type { PublicationListFilters } from '~/lib/django-public/list-query'

import { ArchiveFilterBar } from './ArchiveFilterBar'

type ControlLabels = {
  search: string
  submit: string
  tag: string
  allTags: string
  clear: string
  tagsFailed: string
}

/** 文章和项目使用同一组 GET 筛选控件。 */
export function PublicationListControls({
  filters,
  tags,
  tagsFailed,
  labels,
  maxSearchLength,
  formAction,
  clearHref,
  matchedIds,
}: {
  filters: PublicationListFilters
  tags: DjangoTag[]
  tagsFailed: boolean
  labels: ControlLabels
  maxSearchLength: number
  formAction: string
  clearHref?: string
  matchedIds?: number[]
}) {
  const selectedTagMissing =
    filters.tag && !tags.some((tag) => tag.slug === filters.tag)
  const tagOptions = [
    { value: '', label: labels.allTags },
    ...(selectedTagMissing ? [{ value: filters.tag, label: filters.tag }] : []),
    ...tags.map(({ slug, name }) => ({ value: slug, label: name })),
  ]

  return (
    <ArchiveFilterBar
      action={formAction}
      notice={
        tagsFailed && (
          <p className="mt-2 text-xs opacity-70">{labels.tagsFailed}</p>
        )
      }
      footer={
        clearHref && (
          <Link href={clearHref} className="shiro-link--underline text-sm">
            {labels.clear}
          </Link>
        )
      }
    >
      {filters.source && (
        <input type="hidden" name="source" value={filters.source} />
      )}
      {filters.page === 1 &&
        [...filters.q].length >= 2 &&
        !!matchedIds?.length && (
          <SearchTopics
            key={JSON.stringify([
              formAction,
              filters.source,
              filters.q,
              filters.tag,
            ])}
            contentIds={matchedIds.slice(0, 3)}
          />
        )}
      <label className="grid min-w-36 flex-1 gap-1.5 text-sm">
        {labels.search}
        <Input
          key={filters.q}
          name="q"
          type="search"
          defaultValue={filters.q}
          maxLength={maxSearchLength}
        />
      </label>
      <FormMenuSelect
        label={labels.tag}
        name="tag"
        value={filters.tag}
        options={tagOptions}
      />
      <StyledButton type="submit">
        <i className="i-mingcute-search-line" aria-hidden="true" />
        {labels.submit}
      </StyledButton>
    </ArchiveFilterBar>
  )
}
