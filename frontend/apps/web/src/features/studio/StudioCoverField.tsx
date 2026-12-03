'use client'

import { useTranslations } from 'next-intl'

import { PublicationCover } from '~/components/modules/post/PublicationCover'
import type { ArticleImageAsset } from '~/lib/article-images'

import { StudioImageUpload } from './StudioImageUpload'

/** The selected cover is saved with the next draft revision. */
export function StudioCoverField({
  cover,
  disabled,
  onBusyChange,
  onChange,
}: {
  cover: ArticleImageAsset | null
  disabled: boolean
  onBusyChange: (busy: boolean) => void
  onChange: (value: ArticleImageAsset | null) => void
}) {
  const t = useTranslations('studio.images')
  return (
    <fieldset className="min-w-0 rounded-xl border border-border px-4 pb-4">
      <legend className="px-1 text-sm font-medium">{t('cover')}</legend>
      <div className="mt-2 space-y-3">
        {cover && (
          <PublicationCover
            src={cover.url}
            alt={t('cover')}
            className="w-full max-w-sm"
          />
        )}
        <div className="flex flex-wrap items-start gap-2">
          <StudioImageUpload
            label={t(cover ? 'replaceCover' : 'uploadCover')}
            disabled={disabled}
            onBusyChange={onBusyChange}
            onUploaded={onChange}
          />
          {cover && (
            <button
              type="button"
              className="rounded-md px-3 py-2 text-sm text-base-content/70 hover:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
              disabled={disabled}
              onClick={() => onChange(null)}
            >
              {t('removeCover')}
            </button>
          )}
        </div>
        <p className="text-xs text-base-content/65">{t('hint')}</p>
      </div>
    </fieldset>
  )
}
