'use client'

import { Drawer } from '@base-ui/react/drawer'
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

import { popoverSurfaceClassName } from '~/components/ui/popover-surface'
import { HttpError, isRecord } from '~/lib/django-browser'
import { clsxm } from '~/lib/helper'

import { LoadingState } from './beautiful-ui/LoadingState'
import { SidebarNav } from './beautiful-ui/SidebarNav'
import type { AgentConversationSummary } from './conversations'
import {
  agentConversationKey,
  agentConversationListKey,
  agentConversationsQuery,
  deleteAgentConversation,
} from './conversations'

// Match the site's compact header controls. Press feedback keeps its space in the rail.
const pressable =
  'transition-[color,background-color,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45 motion-safe:active:enabled:scale-[0.97] motion-reduce:transition-none'
const iconButton = clsxm(
  pressable,
  'inline-grid size-9 shrink-0 place-items-center rounded-full text-base-content/70 hover:bg-base-content/6 hover:text-base-content',
)
const textButton = clsxm(
  pressable,
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-full px-3 text-sm',
)
const railDivider = 'border-e border-zinc-900/6 dark:border-zinc-100/10'
const historyTitle = 'text-sm font-semibold tracking-tight'

interface HistoryProps {
  email: string
  selectedId: string | null
  navigationDisabled: boolean
  deletionDisabled: boolean
  onSelect: (id: string) => void
  onNewChat: () => void
  onDeleted: (id: string) => void
}

/** An inline desktop panel keeps history visible alongside the chat. */
export function AgentHistorySidebar({
  id,
  ...props
}: HistoryProps & { id: string }) {
  const t = useTranslations('assistant.history')
  return (
    <aside
      aria-label={t('title')}
      className={clsxm(
        'hidden w-52 shrink-0 flex-col pe-4 pb-2 lg:flex',
        railDivider,
      )}
      id={id}
    >
      <h2
        className={clsxm(historyTitle, 'flex h-12 shrink-0 items-center px-2')}
      >
        {t('title')}
      </h2>
      <HistoryList {...props} />
    </aside>
  )
}

/** The narrow layout uses a modal drawer with swipe, Escape and focus return. */
export function AgentHistoryDrawer(props: HistoryProps) {
  const t = useTranslations('assistant.history')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    // Release the modal if the viewport changes to the desktop sidebar layout.
    const desktop = window.matchMedia('(min-width: 64rem)')
    function closeAtDesktop() {
      if (desktop.matches) setOpen(false)
    }
    desktop.addEventListener('change', closeAtDesktop)
    return () => desktop.removeEventListener('change', closeAtDesktop)
  }, [])

  return (
    <Drawer.Root onOpenChange={setOpen} open={open} swipeDirection="left">
      <Drawer.Trigger
        aria-label={t('open')}
        className={clsxm(iconButton, 'lg:hidden')}
      >
        <HistoryIcon />
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-[999] bg-zinc-950/28 transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none lg:hidden" />
        <Drawer.Viewport className="pointer-events-none fixed inset-0 z-[1000] lg:hidden">
          <Drawer.Popup
            className={clsxm(
              railDivider,
              'pointer-events-auto flex h-full w-[min(18rem,calc(100vw-2rem))] translate-x-[var(--drawer-swipe-movement-x,0px)] flex-col bg-base-100 px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-base-content shadow-xl shadow-zinc-950/10 outline-none',
              'transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] data-starting-style:-translate-x-full data-ending-style:-translate-x-full data-swiping:transition-none motion-reduce:transition-none',
            )}
          >
            <div className="flex h-12 shrink-0 items-center justify-between gap-2 ps-2">
              <Drawer.Title className={historyTitle}>{t('title')}</Drawer.Title>
              <Drawer.Close aria-label={t('close')} className={iconButton}>
                <span
                  aria-hidden="true"
                  className="i-mingcute-close-line size-4"
                />
              </Drawer.Close>
            </div>
            <HistoryList
              {...props}
              onNewChat={() => {
                props.onNewChat()
                setOpen(false)
              }}
              onSelect={(id) => {
                props.onSelect(id)
                setOpen(false)
              }}
            />
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

export function HistoryIcon() {
  return <span aria-hidden="true" className="i-mingcute-chat-3-line size-5" />
}

function HistoryList({
  email,
  selectedId,
  navigationDisabled,
  deletionDisabled,
  onSelect,
  onNewChat,
  onDeleted,
}: HistoryProps) {
  const t = useTranslations('assistant')
  const format = useFormatter()
  const cache = useQueryClient()
  const history = useInfiniteQuery(agentConversationsQuery(email))
  const [deleteTarget, setDeleteTarget] =
    useState<AgentConversationSummary | null>(null)
  const removal = useMutation({
    mutationFn: deleteAgentConversation,
    onSuccess: (_, id) => {
      cache.removeQueries({ queryKey: agentConversationKey(email, id) })
      // Keep a deleted row out of view even when the follow-up list refresh fails.
      cache.setQueryData(
        agentConversationsQuery(email).queryKey,
        (old) =>
          old && {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              results: page.results.filter((item) => item.id !== id),
            })),
          },
      )
      onDeleted(id)
      setDeleteTarget(null)
      void cache.invalidateQueries({
        queryKey: agentConversationListKey(email),
      })
    },
  })
  // Rows can shift between pages while another tab talks. Render each UUID only once.
  const conversations = [
    ...new Map(
      history.data?.pages.flatMap((page) =>
        page.results.map((item) => [item.id, item] as const),
      ),
    ).values(),
  ]
  const deleteBusy =
    removal.error instanceof HttpError &&
    isRecord(removal.error.payload) &&
    removal.error.payload.code === 'conversation_busy'

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 pt-1.5">
      <button
        className={clsxm(
          textButton,
          'ms-0.5 shrink-0 self-stretch justify-between bg-base-content/4 font-medium hover:bg-base-content/8 enabled:hover:text-base-content',
        )}
        disabled={navigationDisabled}
        onClick={onNewChat}
        type="button"
      >
        {t('newChat')}
        <span className="i-mingcute-add-line size-4" aria-hidden="true" />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-0.5">
        {history.isPending && (
          <div className="px-2 py-3 text-sm text-base-content/65" role="status">
            <LoadingState label={t('history.loading')} />
          </div>
        )}
        {history.isError && !history.isFetchNextPageError && (
          <div className="px-2 py-3">
            <p className="text-sm text-base-content/75" role="alert">
              {t('history.loadFailed')}
            </p>
            <button
              className={clsxm(textButton, 'mt-1 underline')}
              disabled={history.isFetching}
              onClick={() => void history.refetch()}
              type="button"
            >
              {t('retry')}
            </button>
          </div>
        )}
        {history.isSuccess && conversations.length === 0 && (
          <p className="px-2 py-3 text-sm text-base-content/65">
            {t('history.empty')}
          </p>
        )}
        <SidebarNav>
          {conversations.map((item) => (
            <li
              key={item.id}
              data-agent-history-row
              className={clsxm(
                'relative flex min-w-0 items-center gap-0.5 rounded-lg transition-colors duration-150 motion-reduce:transition-none',
                selectedId === item.id
                  ? 'bg-accent/8 before:pointer-events-none before:absolute before:inset-y-0 before:inset-s-0 before:my-auto before:h-5 before:w-0.5 before:rounded-full before:bg-accent'
                  : 'focus-within:bg-base-content/5',
              )}
            >
              <button
                aria-current={selectedId === item.id || undefined}
                className={clsxm(
                  pressable,
                  'flex min-h-12 min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-lg ps-2.5 py-1 text-start text-base-content/80 hover:text-base-content aria-[current=true]:font-medium aria-[current=true]:text-base-content',
                )}
                disabled={navigationDisabled || removal.isPending}
                onClick={() => onSelect(item.id)}
                title={item.title}
                type="button"
              >
                <span className="w-full truncate text-sm leading-snug">
                  {item.title}
                </span>
                <time
                  className="text-xs leading-tight font-normal tabular-nums text-base-content/65"
                  dateTime={item.updatedAt}
                >
                  {format.dateTime(new Date(item.updatedAt), {
                    month: 'short',
                    day: 'numeric',
                  })}
                </time>
              </button>
              <button
                aria-expanded={deleteTarget?.id === item.id}
                aria-label={t('history.removeLabel', { title: item.title })}
                className={clsxm(
                  iconButton,
                  'me-0.5 text-base-content/55 hover:bg-error/8 hover:text-error',
                )}
                data-cursor-intent="warning"
                disabled={deletionDisabled || removal.isPending}
                onClick={() => {
                  removal.reset()
                  setDeleteTarget(item)
                }}
                type="button"
              >
                <span
                  aria-hidden="true"
                  className="i-mingcute-delete-2-line size-4"
                />
              </button>
            </li>
          ))}
        </SidebarNav>
        {history.isFetchNextPageError && (
          <p className="px-2 pt-2 text-sm text-base-content/75" role="alert">
            {t('history.loadFailed')}
          </p>
        )}
        {history.hasNextPage && (
          <button
            className={clsxm(
              textButton,
              'mt-1 w-full justify-start text-base-content/75 hover:bg-base-content/5',
            )}
            disabled={history.isFetching}
            onClick={() => void history.fetchNextPage()}
            type="button"
          >
            {history.isFetchingNextPage
              ? t('history.loading')
              : history.isFetchNextPageError
                ? t('retry')
                : t('history.loadMore')}
          </button>
        )}
      </div>
      {deleteTarget && (
        <div
          aria-label={t('history.remove')}
          className={clsxm(
            popoverSurfaceClassName,
            'shrink-0 bg-base-100 p-2.5',
          )}
          role="group"
        >
          <p className="text-sm wrap-anywhere">
            {t('history.removeConfirm', { title: deleteTarget.title })}
          </p>
          {removal.isError && (
            <p className="mt-1 text-sm text-error" role="alert">
              {t(deleteBusy ? 'history.removeBusy' : 'history.removeFailed')}
            </p>
          )}
          <div className="mt-2 flex flex-wrap justify-end gap-1">
            <button
              className={clsxm(textButton, 'hover:bg-base-content/5')}
              disabled={removal.isPending}
              onClick={() => setDeleteTarget(null)}
              type="button"
            >
              {t('history.cancel')}
            </button>
            <button
              className={clsxm(
                textButton,
                'bg-error/10 font-medium text-error hover:bg-error/15',
              )}
              data-cursor-intent="warning"
              disabled={deletionDisabled || removal.isPending}
              onClick={() => removal.mutate(deleteTarget.id)}
              type="button"
            >
              {t(removal.isPending ? 'history.removing' : 'history.remove')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
