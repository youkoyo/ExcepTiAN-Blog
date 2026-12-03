'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'

import { RegularBookmark, SolidBookmark } from '~/components/icons/bookmark'
import { MenuSelect } from '~/components/ui/select/FormMenuSelect'
import { sessionQuery } from '~/features/account/session-query'
import { clsxm } from '~/lib/helper'

import {
  isReadingState,
  libraryEntryQuery,
  libraryListKey,
  type LibraryState,
  updateLibraryEntry,
} from './library-api'

/** The article and its library entry render the same bookmark and reading actions. */
export function LibraryActions({
  email,
  id,
  state,
}: {
  email: string
  id: number
  state: LibraryState
}) {
  const t = useTranslations('library')
  const client = useQueryClient()
  const write = useMutation({
    mutationFn: (change: Parameters<typeof updateLibraryEntry>[1]) =>
      updateLibraryEntry(id, change),
    onSuccess: async (saved) => {
      // A finished request must not restore the old reader's private cache after logout.
      if (client.getQueryData(sessionQuery.queryKey)?.email !== email) return
      const entryKey = libraryEntryQuery(email, id).queryKey
      client.setQueryData(entryKey, saved)
      await client.invalidateQueries({ queryKey: libraryListKey(email) })
    },
  })
  const Bookmark = state.bookmarked ? SolidBookmark : RegularBookmark

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label={t('bookmark')}
          aria-pressed={state.bookmarked}
          data-cursor-intent={state.bookmarked ? undefined : 'positive'}
          disabled={write.isPending}
          className={clsxm(
            'inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm transition-colors hover:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60',
            state.bookmarked && 'border-accent/30 bg-accent/10',
          )}
          onClick={() => {
            if (!write.isPending)
              write.mutate({ bookmarked: !state.bookmarked })
          }}
        >
          <Bookmark
            className={clsxm('size-4', state.bookmarked && 'text-accent')}
            aria-hidden="true"
          />
          {t(state.bookmarked ? 'bookmarked' : 'bookmark')}
        </button>
        <MenuSelect
          label={t('readingLabel')}
          value={state.reading}
          options={[
            { value: '', label: t('notListed') },
            { value: 'later', label: t('readLater') },
            { value: 'finished', label: t('finished') },
          ]}
          hideLabel
          disabled={write.isPending}
          onChange={(reading) => {
            if (
              !write.isPending &&
              isReadingState(reading) &&
              reading !== state.reading
            )
              write.mutate({ reading })
          }}
        />
      </div>
      {write.isPending && (
        <p role="status" className="text-sm text-base-content/70">
          {t('saving')}
        </p>
      )}
      {write.isError && (
        <p role="alert" className="text-sm text-error">
          {t('saveFailed')}
        </p>
      )}
    </div>
  )
}
