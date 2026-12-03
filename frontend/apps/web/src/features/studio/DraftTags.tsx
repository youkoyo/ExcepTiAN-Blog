'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { useRouter } from '~/i18n/navigation'
import type { DjangoTag } from '~/lib/django-public/types'

import { draftLimits } from './draft-api'

/** Checkboxes keep tag selection keyboard accessible and submit only selected IDs. */
export function DraftTags({
  tags,
  selectedTags,
}: {
  tags: DjangoTag[] | null
  selectedTags?: DjangoTag[]
}) {
  const t = useTranslations('studio.editor')
  const account = useTranslations('account')
  const router = useRouter()
  const [selected, setSelected] = useState(
    () => selectedTags?.map(({ id }) => id) ?? [],
  )

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">{t('tags')}</legend>
      {tags === null ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p role="alert">{t('tagsFailed')}</p>
          <StyledButton
            type="button"
            variant="secondary"
            onClick={() => router.refresh()}
          >
            {account('retry')}
          </StyledButton>
        </div>
      ) : tags.length ? (
        <>
          <p className="text-xs text-base-content/65">
            {t('tagLimit', { limit: draftLimits.tags })}
          </p>
          <div className="flex flex-wrap gap-2">
            {tags.map(({ id, name }) => {
              const checked = selected.includes(id)
              return (
                <label
                  key={id}
                  className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border px-3 text-sm has-checked:border-accent/50 has-checked:bg-accent/10 has-disabled:opacity-50 has-focus-visible:ring-2 has-focus-visible:ring-accent"
                >
                  <input
                    type="checkbox"
                    name="tags"
                    value={id}
                    checked={checked}
                    disabled={!checked && selected.length >= draftLimits.tags}
                    className="accent-accent"
                    onChange={(event) => {
                      const active = event.currentTarget.checked
                      setSelected((previous) =>
                        active
                          ? [...previous, id]
                          : previous.filter((tag) => tag !== id),
                      )
                    }}
                  />
                  {name}
                </label>
              )
            })}
          </div>
        </>
      ) : (
        <p className="text-sm text-base-content/65">{t('noTags')}</p>
      )}
    </fieldset>
  )
}
