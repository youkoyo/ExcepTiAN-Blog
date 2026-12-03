'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { Select } from '~/components/ui/select'
import type { DjangoContentKind } from '~/lib/django-public/types'

import { profileWorksQuery } from './settings-api'

/** Paginate public choices so long-running accounts can still pin older work. */
export function ProfilePinField({
  authorId,
  kind,
  selected,
  disabled,
  onChange,
}: {
  authorId: string
  kind: DjangoContentKind
  selected: number | null
  disabled: boolean
  onChange: (id: number | null) => void
}) {
  const t = useTranslations('account.settings.profile')
  const [page, setPage] = useState(1)
  const works = useQuery(profileWorksQuery(authorId, kind, page))
  const selectId = `profile-pin-${kind}`
  const entries = works.data?.entries ?? []
  const options = [
    { value: 'none', label: t('noPin') },
    ...entries.map((item) => ({ value: String(item.id), label: item.title })),
  ]
  if (selected && !options.some(({ value }) => value === String(selected))) {
    options.splice(1, 0, { value: String(selected), label: t('currentPin') })
  }

  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={selectId} className="block text-sm font-medium">
        {t(kind === 'article' ? 'pinArticle' : 'pinProject')}
      </label>
      <Select
        id={selectId}
        values={options}
        value={selected ? String(selected) : 'none'}
        disabled={disabled || works.isPending}
        isLoading={works.isFetching}
        className="min-h-10 bg-base-100"
        onChange={(value) => onChange(value === 'none' ? null : Number(value))}
      />
      {works.isError && (
        <StyledButton
          type="button"
          variant="secondary"
          onClick={() => void works.refetch()}
        >
          {t('retryWorks')}
        </StyledButton>
      )}
      {works.data && !entries.length && (
        <p className="text-xs text-base-content/70">{t('noWorks')}</p>
      )}
      {(page > 1 || works.data?.hasNext) && (
        <div className="flex flex-wrap gap-2">
          <StyledButton
            type="button"
            variant="secondary"
            disabled={disabled || page === 1}
            onClick={() => setPage(page - 1)}
          >
            {t('previousWorks')}
          </StyledButton>
          <StyledButton
            type="button"
            variant="secondary"
            disabled={disabled || !works.data?.hasNext}
            onClick={() => setPage(page + 1)}
          >
            {t('nextWorks')}
          </StyledButton>
        </div>
      )}
    </div>
  )
}
