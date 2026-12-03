'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState } from 'react'

import { AuthorLink } from '~/components/modules/author/AuthorLink'
import { StyledButton } from '~/components/ui/button'
import { AccountAccess } from '~/features/account/AccountAccess'
import {
  type getLocalWeather,
  readWeatherCity,
  weatherKey,
} from '~/features/site-status/api'
import { studioDraftKey } from '~/features/studio/draft-api'
import { studioListKey } from '~/features/studio/studio-list'

import { AgentComposer } from './AgentComposer'
import styles from './AgentConversation.module.css'
import {
  AgentHistoryDrawer,
  AgentHistorySidebar,
  HistoryIcon,
} from './AgentHistory'
import { AgentTranscript } from './AgentTranscript'
import { AgentUsagePopover } from './AgentUsagePopover'
import { agentIssue, confirmAgentAction, streamAgent } from './api'
import { Chat } from './beautiful-ui/Chat'
import { LoadingState } from './beautiful-ui/LoadingState'
import {
  agentConversationListKey,
  agentConversationQuery,
} from './conversations'
import type { AgentIdentity } from './identity'
import type { ActionProposal, AgentSource, AgentTurn } from './types'
import { ASSISTANT_PATH, MESSAGE_LIMIT } from './types'
import { agentUsageKey } from './usage-query'

/** Mount conversation state only for the current verified browser account. */
export function AgentScreen({ identity }: { identity: AgentIdentity | null }) {
  const t = useTranslations('assistant')
  return (
    <AccountAccess
      destination={ASSISTANT_PATH}
      signedOutMessage={t('signInRequired')}
      signedOutPreview={
        <div className="mb-5 border-b border-border pb-5">
          <p className="text-3xl font-medium tracking-tight">
            {identity ? <AuthorLink {...identity} showAvatar /> : t('title')}
          </p>
          <p className="mt-2 text-sm text-base-content/70">
            {identity?.welcome || t('emptyDescription')}
          </p>
        </div>
      }
    >
      {(email) => (
        <AgentWorkspace key={email} email={email} identity={identity} />
      )}
    </AccountAccess>
  )
}

function mergeSources(existing: AgentSource[], incoming: AgentSource[]) {
  const sources = new Map(existing.map((source) => [source.url, source]))
  for (const source of incoming) {
    const previous = sources.get(source.url)
    sources.set(source.url, {
      ...source,
      reason: source.reason || previous?.reason || '',
    })
  }
  return [...sources.values()]
}

function AgentWorkspace({
  email,
  identity,
}: {
  email: string
  identity: AgentIdentity | null
}) {
  const t = useTranslations('assistant')
  const cache = useQueryClient()
  const locale = useLocale()
  const historyId = useId()
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [conversationTitle, setConversationTitle] = useState('')
  const [historyStatus, setHistoryStatus] = useState<
    'ready' | 'loading' | 'error'
  >('ready')
  const [turns, setTurns] = useState<AgentTurn[]>([])
  const [input, setInput] = useState('')
  const [allowPrivate, setAllowPrivate] = useState(false)
  const [thinking, setThinking] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const requestRef = useRef<AbortController | null>(null)
  const confirmationRef = useRef<AbortController | null>(null)
  const selectionRef = useRef<symbol | null>(null)
  const conversationRef = useRef<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(
    () => () => {
      // Drop pending responses before aborting so an old session cannot update this page.
      const activeRequest = requestRef.current
      const activeConfirmation = confirmationRef.current
      requestRef.current = null
      confirmationRef.current = null
      selectionRef.current = null
      activeRequest?.abort()
      activeConfirmation?.abort()
    },
    [],
  )

  function resetChat(id: string | null) {
    const active = requestRef.current
    requestRef.current = null
    active?.abort()
    selectionRef.current = null
    if (active) {
      void cache.invalidateQueries({ queryKey: agentUsageKey(email) })
      void cache.invalidateQueries({
        queryKey: agentConversationListKey(email),
      })
    }
    conversationRef.current = id
    setConversationId(id)
    setConversationTitle('')
    setHistoryStatus('ready')
    setStreaming(false)
    setTurns([])
    setInput('')
    setAllowPrivate(false)
    setThinking(false)
  }

  function newChat() {
    if (!confirmationRef.current) resetChat(null)
  }

  async function selectConversation(id: string) {
    if (
      confirmationRef.current ||
      (requestRef.current && id === conversationRef.current)
    )
      return
    resetChat(id)
    const attempt = Symbol(id)
    selectionRef.current = attempt
    setHistoryStatus('loading')
    try {
      const saved = await cache.fetchQuery(agentConversationQuery(email, id))
      if (selectionRef.current !== attempt) return
      setConversationTitle(saved.title)
      setTurns(saved.turns)
      setHistoryStatus('ready')
    } catch {
      if (selectionRef.current === attempt) setHistoryStatus('error')
    }
  }

  function preparePrompt(prompt: string) {
    setInput(prompt)
    inputRef.current?.focus({ preventScroll: true })
    requestAnimationFrame(() =>
      inputRef.current?.setSelectionRange(prompt.length, prompt.length),
    )
  }

  async function send(raw: string, sharePrivate: boolean, useThinking = false) {
    const message = raw.trim()
    if (
      requestRef.current ||
      confirmationRef.current ||
      historyStatus !== 'ready' ||
      !message ||
      [...message].length > MESSAGE_LIMIT
    )
      return
    const controller = new AbortController()
    requestRef.current = controller
    const id = conversationRef.current ?? crypto.randomUUID()
    conversationRef.current = id
    setConversationId(id)
    const initial: AgentTurn = {
      id: crypto.randomUUID(),
      message,
      allowPrivate: sharePrivate,
      text: '',
      sources: [],
      proposals: [],
      status: 'streaming',
    }
    let latest = initial
    let frame = 0
    let completed = false
    let failed = false
    let seenEvent = false
    setTurns((old) => [...old, initial])
    setInput('')
    setAllowPrivate(false)
    setThinking(false)
    setStreaming(true)

    function commit() {
      frame = 0
      const snapshot = latest
      setTurns((old) =>
        old.map((turn) => (turn.id === snapshot.id ? snapshot : turn)),
      )
    }

    try {
      const city = readWeatherCity()
      const display = cache.getQueryData<
        Awaited<ReturnType<typeof getLocalWeather>>
      >(weatherKey(locale, city))
      for await (const event of streamAgent(
        message,
        sharePrivate,
        turns,
        controller.signal,
        id,
        useThinking,
        {
          locale,
          weather_city: city,
          time_zone:
            display?.timeZone ??
            Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      )) {
        if (requestRef.current !== controller) return
        if (!seenEvent) {
          // Django has received the new chat by the first SSE frame.
          seenEvent = true
          void cache.invalidateQueries({
            queryKey: agentConversationListKey(email),
          })
        }
        switch (event.type) {
          case 'delta':
            latest = { ...latest, text: latest.text + event.text }
            break
          case 'reasoning':
            latest = {
              ...latest,
              reasoning: (latest.reasoning ?? '') + event.text,
            }
            break
          case 'progress': {
            const progress = latest.progress ?? []
            if (progress.at(-1) !== event.step)
              latest = { ...latest, progress: [...progress, event.step] }
            break
          }
          case 'sources':
            latest = {
              ...latest,
              sources: mergeSources(latest.sources, event.sources),
            }
            break
          case 'proposal':
            latest = {
              ...latest,
              proposals: [...latest.proposals, event.proposal],
            }
            break
          case 'error':
            failed = true
            break
          case 'done':
            completed = true
            latest = { ...latest, html: event.html }
            break
        }
        // Coalesce token-sized updates for stable layout during streaming.
        if (!frame) frame = requestAnimationFrame(commit)
      }
      controller.signal.throwIfAborted()
      latest =
        failed || !completed
          ? { ...latest, html: undefined, status: 'failed', issue: 'stream' }
          : { ...latest, status: 'finished' }
    } catch (error) {
      latest = controller.signal.aborted
        ? { ...latest, html: undefined, status: 'stopped' }
        : {
            ...latest,
            html: undefined,
            status: 'failed',
            issue: agentIssue(error, 'stream'),
          }
    } finally {
      cancelAnimationFrame(frame)
      if (requestRef.current === controller) {
        requestRef.current = null
        commit()
        setStreaming(false)
        void cache.invalidateQueries({ queryKey: agentUsageKey(email) })
        void cache.invalidateQueries({
          queryKey: agentConversationListKey(email),
        })
      }
    }
  }

  async function confirm(proposal: ActionProposal) {
    if (confirmationRef.current)
      throw new Error('An action is already being confirmed')
    const controller = new AbortController()
    confirmationRef.current = controller
    setConfirmingId(proposal.id)
    try {
      const result = await confirmAgentAction(proposal, controller.signal)
      controller.signal.throwIfAborted()
      if (result.operation !== 'schedule') {
        void cache.invalidateQueries({ queryKey: studioListKey(email) })
        void cache.invalidateQueries({
          queryKey: studioDraftKey(email, result.id),
        })
      }
      return result
    } finally {
      if (confirmationRef.current === controller) {
        confirmationRef.current = null
        setConfirmingId(null)
      }
    }
  }

  const historyProps = {
    email,
    selectedId: conversationId,
    navigationDisabled: confirmingId !== null,
    deletionDisabled: confirmingId !== null || streaming,
    onSelect: (id: string) => void selectConversation(id),
    onNewChat: newChat,
    onDeleted(id: string) {
      if (conversationRef.current === id) newChat()
    },
  }

  return (
    <section className={styles.workspace} aria-label={t('title')}>
      {sidebarOpen && <AgentHistorySidebar id={historyId} {...historyProps} />}
      <Chat
        toolbar={
          <>
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <AgentHistoryDrawer {...historyProps} />
              <button
                aria-controls={sidebarOpen ? historyId : undefined}
                aria-expanded={sidebarOpen}
                aria-label={t(sidebarOpen ? 'history.close' : 'history.open')}
                className={`${styles.toolbarIcon} hidden lg:inline-grid`}
                onClick={() => setSidebarOpen((open) => !open)}
                type="button"
              >
                <HistoryIcon />
              </button>
              <div className="min-w-0">
                <p className="truncate text-xl font-semibold tracking-tight sm:text-2xl">
                  {identity ? (
                    <AuthorLink {...identity} showAvatar />
                  ) : (
                    t('title')
                  )}
                </p>
                {conversationTitle && (
                  <p
                    className="truncate text-xs leading-relaxed text-base-content/60"
                    title={conversationTitle}
                  >
                    {conversationTitle}
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <AgentUsagePopover email={email} streaming={streaming} />
              <div className={sidebarOpen ? 'lg:hidden' : undefined}>
                <StyledButton
                  className="min-h-9 gap-1 py-1.5 whitespace-nowrap text-xs shadow-none sm:gap-2 sm:text-sm"
                  disabled={
                    Boolean(confirmingId) ||
                    (!input && !turns.length && conversationId === null)
                  }
                  onClick={newChat}
                  type="button"
                  variant="secondary"
                >
                  <i
                    className="i-mingcute-add-line size-4"
                    aria-hidden="true"
                  />
                  {t('newChat')}
                </StyledButton>
              </div>
            </div>
          </>
        }
      >
        {historyStatus === 'ready' ? (
          <AgentTranscript
            key={conversationId ?? 'new'}
            turns={turns}
            confirmingId={confirmingId}
            identity={identity}
            onConfirm={confirm}
            onPrompt={preparePrompt}
            onRetry={(turn) => {
              if (requestRef.current || confirmationRef.current) return
              if (turn.allowPrivate) {
                preparePrompt(turn.message)
                setAllowPrivate(false)
              } else {
                void send(turn.message, false)
              }
            }}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-base-content/75">
            {historyStatus === 'loading' ? (
              <div role="status">
                <LoadingState label={t('history.opening')} />
              </div>
            ) : (
              <p role="alert">{t('history.openFailed')}</p>
            )}
            {historyStatus === 'error' && conversationId && (
              <StyledButton
                onClick={() => void selectConversation(conversationId)}
                type="button"
                variant="secondary"
              >
                {t('retry')}
              </StyledButton>
            )}
          </div>
        )}
        <AgentComposer
          value={input}
          allowPrivate={allowPrivate}
          thinking={thinking}
          disabled={confirmingId !== null || historyStatus !== 'ready'}
          streaming={streaming}
          inputRef={inputRef}
          onChange={setInput}
          onPrivateChange={setAllowPrivate}
          onThinkingChange={setThinking}
          onSend={() => void send(input, allowPrivate, thinking)}
          onStop={() => requestRef.current?.abort()}
        />
      </Chat>
    </section>
  )
}
