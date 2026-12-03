'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import conversation from '../AgentConversation.module.css'
import { AgentSources } from '../AgentSources'
import type { AgentTurn } from '../types'
import styles from './Primitives.module.css'

/** Beautiful UI Streaming Text (MIT). Deltas are already paced by the SSE stream. */
export function StreamingText({
  text,
  html,
  status,
  sources,
}: Pick<AgentTurn, 'text' | 'html' | 'status' | 'sources'>) {
  const t = useTranslations('assistant')
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  )
  const finished = status === 'finished'

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopyStatus('copied')
    } catch {
      setCopyStatus('failed')
    }
  }

  if (!text && !html && !sources.length) return null

  return (
    <div className="min-w-0">
      {finished && html ? (
        // Django applies the site's allowlist before the finished answer reaches this component.
        <div
          className={`prose ${conversation.markdown}`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        text && (
          <p className={conversation.plainAnswer}>
            {text}
            {status === 'streaming' && (
              <span aria-hidden="true" className={styles.streamCursor} />
            )}
          </p>
        )
      )}
      {finished && text && (
        <div className="mt-2 flex items-center gap-2 text-xs text-base-content/65">
          <button
            aria-label={t('copyReply')}
            className="inline-grid size-8 place-items-center rounded-md hover:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-accent"
            onClick={() => void copy()}
            title={t('copyReply')}
            type="button"
          >
            <span
              aria-hidden="true"
              className={
                copyStatus === 'copied'
                  ? 'i-mingcute-check-line size-4'
                  : 'i-mingcute-copy-2-line size-4'
              }
            />
          </button>
          <span role="status">
            {copyStatus === 'copied'
              ? t('replyCopied')
              : copyStatus === 'failed'
                ? t('replyCopyFailed')
                : ''}
          </span>
        </div>
      )}
      {sources.length > 0 && <AgentSources sources={sources} />}
    </div>
  )
}
