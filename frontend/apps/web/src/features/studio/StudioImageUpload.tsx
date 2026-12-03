'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import type { ArticleImageAsset } from '~/lib/article-images'
import { HttpError } from '~/lib/django-browser'

import {
  acceptedImageTypes,
  maxImageBytes,
  uploadStudioImage,
} from './image-upload'

/** Shared picker for cover uploads and inline editor images. */
export function StudioImageUpload({
  label,
  disabled,
  onBusyChange,
  onUploaded,
}: {
  label: string
  disabled: boolean
  onBusyChange: (busy: boolean) => void
  onUploaded: (image: ArticleImageAsset, file: File) => void
}) {
  const t = useTranslations('studio.images')
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<
    'fileTooLarge' | 'fileInvalid' | 'retryLater' | 'uploadFailed' | null
  >(null)

  async function upload(file: File) {
    setError(null)
    if (file.size > maxImageBytes) {
      setError('fileTooLarge')
      return
    }
    setBusy(true)
    onBusyChange(true)
    try {
      const asset = await uploadStudioImage(file)
      onUploaded(asset, file)
    } catch (cause) {
      const status = cause instanceof HttpError ? cause.status : undefined
      setError(
        status === 400
          ? 'fileInvalid'
          : status === 429
            ? 'retryLater'
            : 'uploadFailed',
      )
    } finally {
      setBusy(false)
      onBusyChange(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept={acceptedImageTypes}
        hidden
        disabled={disabled}
        onChange={(event) => {
          const file = event.currentTarget.files?.item(0)
          // Selecting the same file after a failure should fire change again.
          event.currentTarget.value = ''
          if (file) void upload(file)
        }}
      />
      <StyledButton
        type="button"
        variant="secondary"
        disabled={disabled || busy}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => inputRef.current?.click()}
      >
        <i className="i-mingcute-pic-line size-4" aria-hidden="true" />
        {label}
      </StyledButton>
      {busy && (
        <span role="status" className="text-sm text-base-content/70">
          {t('uploading')}
        </span>
      )}
      {error && (
        <p role="alert" className="basis-full text-sm text-error">
          {t(error)}
        </p>
      )}
    </div>
  )
}
