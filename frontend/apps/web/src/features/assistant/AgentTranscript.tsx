'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'

import { AgentActionCard } from './AgentActionCard'
import { AgentCapabilities } from './AgentCapabilities'
import styles from './AgentConversation.module.css'
import { AgentProcess } from './AgentProcess'
import { ChatMessage } from './beautiful-ui/Chat'
import { LoadingState } from './beautiful-ui/LoadingState'
import { StreamingText } from './beautiful-ui/StreamingText'
import type { AgentIdentity } from './identity'
import type { ActionProposal, ActionResult, AgentTurn } from './types'

interface TranscriptProps {
  turns: AgentTurn[]
  identity: AgentIdentity | null
  confirmingId: string | null
  onConfirm: (proposal: ActionProposal) => Promise<ActionResult>
  onRetry: (turn: AgentTurn) => void
  onPrompt: (prompt: string) => void
}

const followDistance = 72

/** Keep the streamed reply in view only while the reader is near the latest message. */
export function AgentTranscript({
  turns,
  identity,
  confirmingId,
  onConfirm,
  onRetry,
  onPrompt,
}: TranscriptProps) {
  const t = useTranslations('assistant')
  const viewportRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const followingRef = useRef(true)
  const [showJump, setShowJump] = useState(false)
  const busy =
    confirmingId !== null || turns.some((turn) => turn.status === 'streaming')
  const latestStatus = turns.at(-1)?.status
  const announcement = {
    streaming: t('waiting'),
    finished: t('replyReady'),
    stopped: '',
    failed: '',
  }[latestStatus ?? 'stopped']

  const handleScroll = useCallback(() => {
    const scroller = viewportRef.current
    if (!scroller) return
    followingRef.current =
      scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <=
      followDistance
    setShowJump(!followingRef.current)
  }, [])

  useEffect(() => {
    const scroller = viewportRef.current
    if (!scroller || !contentRef.current) return

    // Watching both boxes covers incoming lines, a resized window, and the mobile keyboard.
    const observer = new ResizeObserver(() => {
      if (followingRef.current) scroller.scrollTop = scroller.scrollHeight
      else handleScroll()
    })
    observer.observe(scroller)
    observer.observe(contentRef.current)
    return () => observer.disconnect()
  }, [handleScroll])

  function jumpToLatest() {
    followingRef.current = true
    setShowJump(false)
    if (viewportRef.current)
      viewportRef.current.scrollTop = viewportRef.current.scrollHeight
  }

  return (
    <div className={styles.transcriptFrame}>
      <section
        aria-label={t('transcriptLabel')}
        className={styles.transcriptViewport}
        onScroll={handleScroll}
        ref={viewportRef}
        tabIndex={0}
      >
        <div
          className={styles.transcriptContent}
          data-empty={turns.length === 0 || undefined}
          ref={contentRef}
        >
          {turns.length > 0 ? (
            <ol className={styles.turnList}>
              {turns.map((turn) => (
                <li key={turn.id}>
                  <TranscriptTurn
                    busy={busy}
                    identity={identity}
                    onConfirm={onConfirm}
                    onRetry={onRetry}
                    turn={turn}
                  />
                </li>
              ))}
            </ol>
          ) : (
            <AgentCapabilities
              welcome={identity?.welcome}
              onPrompt={onPrompt}
            />
          )}
        </div>
      </section>
      {showJump && turns.length > 0 && (
        <button
          className={styles.jumpLatest}
          onClick={jumpToLatest}
          type="button"
        >
          <span
            aria-hidden="true"
            className="i-mingcute-arrow-down-line size-4"
          />
          {t('jumpLatest')}
        </button>
      )}
      <span className="sr-only" role="status">
        {announcement}
      </span>
    </div>
  )
}

function TranscriptTurn({
  turn,
  identity,
  busy,
  onConfirm,
  onRetry,
}: Pick<TranscriptProps, 'onConfirm' | 'onRetry' | 'identity'> & {
  turn: AgentTurn
  busy: boolean
}) {
  const t = useTranslations('assistant')

  return (
    <ChatMessage
      agentLabel={t('agent')}
      identity={identity}
      prompt={turn.message}
      userLabel={t('you')}
    >
      <AgentProcess turn={turn} />
      <StreamingText
        html={turn.html}
        sources={turn.sources}
        status={turn.status}
        text={turn.text}
      />
      {turn.status === 'streaming' &&
        !turn.text &&
        !turn.progress?.length &&
        !turn.reasoning && (
          <div aria-hidden="true" className="text-sm">
            <LoadingState label={t('waiting')} />
          </div>
        )}
      {turn.proposals.map((proposal) => (
        <AgentActionCard
          key={proposal.id}
          disabled={busy}
          onConfirm={onConfirm}
          proposal={proposal}
        />
      ))}
      {turn.status === 'stopped' && (
        <p className="text-sm text-base-content/65" role="status">
          {t('stopped')}
        </p>
      )}
      {turn.status === 'failed' && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-error" role="alert">
            {t(`issue.${turn.issue ?? 'stream'}`)}
          </p>
          <button
            className={styles.retryAction}
            disabled={busy}
            onClick={() => onRetry(turn)}
            type="button"
          >
            {t('retry')}
          </button>
        </div>
      )}
    </ChatMessage>
  )
}
