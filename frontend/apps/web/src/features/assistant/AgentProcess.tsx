'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { LoadingState } from './beautiful-ui/LoadingState'
import styles from './beautiful-ui/Primitives.module.css'
import type { AgentTurn } from './types'

/** Beautiful UI Thinking (MIT), driven by SSE steps and optional DeepSeek reasoning. */
export function AgentProcess({ turn }: { turn: AgentTurn }) {
  const t = useTranslations('assistant.process')
  const panelId = useId()
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null)
  const steps = turn.progress ?? []
  const current = steps.at(-1)
  const live = turn.status === 'streaming'
  const expanded =
    manualExpanded ?? (live && Boolean(turn.reasoning) && !turn.text)
  if (!current && !turn.reasoning) return null

  return (
    <div className="min-w-0">
      <button
        aria-controls={panelId}
        aria-expanded={expanded}
        className="group -ms-1.5 flex min-h-9 max-w-full items-center gap-2 rounded-lg px-1.5 text-start text-sm font-medium text-base-content/75 hover:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-accent"
        onClick={() => setManualExpanded(!expanded)}
        type="button"
      >
        <span aria-live="polite">
          {live && current ? (
            <LoadingState
              label={expanded ? t('title') : t(`steps.${current}`)}
            />
          ) : (
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="i-mingcute-sparkles-line size-4 text-accent"
              />
              {t('title')}
            </span>
          )}
        </span>
        <span
          aria-hidden="true"
          className="i-mingcute-down-line size-3.5 shrink-0 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
        />
      </button>
      <div
        className={styles.trace}
        data-expanded={expanded || undefined}
        inert={!expanded}
        id={panelId}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="ms-2 space-y-2 border-s border-border py-1.5 ps-3.5 text-base-content/72">
            <ol className="space-y-1.5 p-0">
              {steps.map((step, index) => (
                <li
                  // SSE only appends steps, so repeated calls retain their original position.
                  // eslint-disable-next-line @eslint-react/no-array-index-key
                  key={`${step}-${index}`}
                  className="flex min-w-0 items-center gap-2 text-xs leading-relaxed"
                >
                  <span
                    aria-hidden="true"
                    className={
                      live && index === steps.length - 1
                        ? 'size-2.5 shrink-0 rounded-full border border-accent'
                        : 'i-mingcute-check-line size-3 shrink-0 text-base-content/55'
                    }
                  />
                  {t(`steps.${step}`)}
                </li>
              ))}
            </ol>
            {turn.reasoning && (
              <div className="space-y-1 wrap-anywhere">
                <p className="text-xs font-semibold">{t('reasoning')}</p>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">
                  {turn.reasoning}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
