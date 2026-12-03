'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { DialogOverlay } from '~/components/ui/dialog/DialogOverlay'

import { AuthorAvatar } from './AuthorAvatar'

/** Keep the circular crop in the profile header and show the full image in the viewer. */
export function ProfileAvatar({ name, src }: { name: string; src?: string }) {
  const t = useTranslations('common')
  const [failed, setFailed] = useState(false)
  const avatar = (
    <AuthorAvatar
      name={name}
      src={src}
      className="size-24 text-3xl sm:size-28"
    />
  )

  if (!src) return avatar

  const label = t('aria_preview_avatar', { name })
  return (
    <Dialog.Root onOpenChange={(open) => open && setFailed(false)}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          className="shrink-0 cursor-zoom-in self-start rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          {avatar}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <DialogOverlay zIndex={60} />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[61] w-max -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-base-100 p-2 shadow-xl outline-none sm:p-3"
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          <div className="mb-1 flex justify-end">
            <Dialog.Close
              aria-label={t('actions_close')}
              className="grid size-11 place-items-center rounded-full text-base-content hover:bg-base-content/10 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span
                aria-hidden="true"
                className="i-mingcute-close-line size-5"
              />
            </Dialog.Close>
          </div>
          <div className="grid h-[min(72dvh,36rem)] w-[min(84vw,36rem)] place-items-center">
            {failed ? (
              <p role="status" className="text-sm text-base-content/70">
                {t('loading_failed')}
              </p>
            ) : (
              <img
                src={src}
                alt={name}
                className="size-full object-contain"
                onError={() => setFailed(true)}
              />
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
