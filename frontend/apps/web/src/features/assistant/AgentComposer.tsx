'use client'

import { useTranslations } from 'next-intl'
import type { RefObject } from 'react'
import { useId } from 'react'

import { Checkbox } from '~/components/ui/checkbox/CheckBox'
import { useInputComposition } from '~/hooks/common/use-input-composition'

import styles from './AgentConversation.module.css'
import { PromptBar } from './beautiful-ui/PromptBar'
import { MESSAGE_LIMIT } from './types'

interface ComposerProps {
  value: string
  allowPrivate: boolean
  thinking: boolean
  disabled: boolean
  streaming: boolean
  inputRef: RefObject<HTMLTextAreaElement | null>
  onChange: (value: string) => void
  onPrivateChange: (checked: boolean) => void
  onThinkingChange: (checked: boolean) => void
  onSend: () => void
  onStop: () => void
}

/** The composer owns focus and keyboard behavior. The conversation owns requests. */
export function AgentComposer({
  value,
  allowPrivate,
  thinking,
  disabled,
  streaming,
  inputRef,
  onChange,
  onPrivateChange,
  onThinkingChange,
  onSend,
  onStop,
}: ComposerProps) {
  const t = useTranslations('assistant')
  const privacyId = useId()
  const privacyHintId = `${privacyId}-hint`
  const canSend = !disabled && !streaming && Boolean(value.trim())
  const composition = useInputComposition({
    onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
      if (
        event.key !== 'Enter' ||
        event.shiftKey ||
        event.nativeEvent.isComposing
      )
        return
      event.preventDefault()
      if (canSend) onSend()
    },
  })

  return (
    <PromptBar
      onSubmit={(event) => {
        event.preventDefault()
        if (canSend) onSend()
      }}
      input={
        <textarea
          aria-label={t('composerLabel')}
          className={styles.composerInput}
          disabled={disabled}
          maxLength={MESSAGE_LIMIT}
          onChange={(event) => onChange(event.currentTarget.value)}
          placeholder={t('composerPlaceholder')}
          ref={inputRef}
          rows={1}
          value={value}
          {...composition}
        />
      }
      tools={
        <div className="min-w-0 flex-1 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              aria-pressed={thinking}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-2 text-base-content/70 ring-1 ring-border hover:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 aria-pressed:bg-accent/10 aria-pressed:text-base-content aria-pressed:ring-accent/45"
              disabled={disabled || streaming}
              onClick={() => onThinkingChange(!thinking)}
              title={t('process.thinkingHint')}
              type="button"
            >
              <span
                aria-hidden="true"
                className="i-mingcute-sparkles-line size-4"
              />
              {t('process.thinkingToggle')}
            </button>
            <div className="flex items-center gap-2">
              <Checkbox
                aria-describedby={privacyHintId}
                checked={allowPrivate}
                disabled={disabled || streaming}
                id={privacyId}
                onCheckedChange={(checked) => onPrivateChange(checked === true)}
              />
              <label
                className="flex min-h-8 items-center text-base-content/70"
                htmlFor={privacyId}
              >
                {t('privateLabel')}
              </label>
            </div>
          </div>
          <p
            className={`leading-relaxed text-base-content/60 ${allowPrivate ? 'pt-0.5 pl-6' : 'sr-only'}`}
            id={privacyHintId}
          >
            {t('privateHint')}
          </p>
        </div>
      }
      action={
        streaming ? (
          <button
            aria-label={t('stop')}
            className={`${styles.composerAction} ${styles.stopAction}`}
            onClick={onStop}
            title={t('stop')}
            type="button"
          >
            <span aria-hidden="true" className="size-3 rounded-xs bg-current" />
          </button>
        ) : (
          <button
            aria-label={t('send')}
            className={styles.composerAction}
            data-cursor-intent="positive"
            disabled={!canSend}
            title={t('send')}
            type="submit"
          >
            <span
              aria-hidden="true"
              className="i-mingcute-arrow-up-line size-5"
            />
          </button>
        )
      }
    />
  )
}
