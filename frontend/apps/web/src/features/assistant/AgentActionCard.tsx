'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useRef, useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { STUDIO_PATH, studioEditPath } from '~/features/studio/paths'
import { Link } from '~/i18n/navigation'

import cardStyles from './AgentActionCard.module.css'
import styles from './AgentConversation.module.css'
import { agentIssue } from './api'
import type { ActionProposal, ActionResult, AgentIssue } from './types'

type CardState =
  | { kind: 'pending'; issue?: AgentIssue }
  | { kind: 'confirming' }
  | { kind: 'confirmed'; result: ActionResult }
  | { kind: 'dismissed' }

interface ActionCardProps {
  proposal: ActionProposal
  disabled: boolean
  onConfirm: (proposal: ActionProposal) => Promise<ActionResult>
}

/** Adapted from Beautiful UI's MIT-licensed Approval Card. See BEAUTIFUL-UI.md. */
export function AgentActionCard({
  proposal,
  disabled,
  onConfirm,
}: ActionCardProps) {
  const t = useTranslations('assistant')
  const locale = useLocale()
  const [state, setState] = useState<CardState>({ kind: 'pending' })
  const inFlightRef = useRef(false)
  const operation = t(`operation.${proposal.operation}`)
  const destructive =
    proposal.operation === 'delete' || proposal.operation === 'archive'
  const issue = state.kind === 'pending' ? state.issue : undefined
  const requiresNewProposal =
    issue === 'conflict' || issue === 'expired' || issue === 'missing'
  const expires = new Date(proposal.expiresAt)
  const validExpiry = Number.isFinite(expires.getTime())
  const expiryLabel = validExpiry
    ? new Intl.DateTimeFormat(locale, {
        hour: 'numeric',
        minute: '2-digit',
      }).format(expires)
    : ''

  async function confirm() {
    // A ref closes the gap between two clicks before React paints the pending state.
    if (disabled || requiresNewProposal || inFlightRef.current) return
    inFlightRef.current = true
    setState({ kind: 'confirming' })
    try {
      const result = await onConfirm(proposal)
      setState({ kind: 'confirmed', result })
    } catch (error) {
      setState({ kind: 'pending', issue: agentIssue(error, 'action') })
    } finally {
      inFlightRef.current = false
    }
  }

  if (state.kind === 'dismissed') {
    return (
      <p className="text-sm text-base-content/65" role="status">
        {t('dismissed')}
      </p>
    )
  }

  if (state.kind === 'confirmed') {
    return (
      <section className={cardStyles.card} aria-label={operation}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4">
          <div className="flex min-w-0 items-center gap-2" role="status">
            <span className={cardStyles.approvalMark} aria-hidden="true">
              <svg
                fill="none"
                height="12"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="3"
                viewBox="0 0 24 24"
                width="12"
              >
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </span>
            <span className="text-sm font-medium">
              {t(`result.${state.result.status}`)}
            </span>
          </div>
          {proposal.operation === 'schedule' ? (
            <a
              className="shiro-link--underline text-sm font-medium"
              href="/admin/assistant/editorialdesk/1/change/"
            >
              {t('openSchedule')}
            </a>
          ) : (
            <Link
              className="shiro-link--underline inline-flex items-center gap-1 text-sm font-medium"
              href={
                state.result.status === 'deleted'
                  ? STUDIO_PATH
                  : studioEditPath(state.result.id)
              }
            >
              {t('openStudio')}
              <span
                aria-hidden="true"
                className="i-mingcute-arrow-right-up-line size-4"
              />
            </Link>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className={cardStyles.card} aria-label={operation}>
      <div className="px-3.5 pt-3 pb-3.5 sm:px-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 pt-1">
            <p className="mb-1 text-xs font-medium text-base-content/65">
              {operation}
            </p>
            <p className="font-medium wrap-anywhere">{proposal.title}</p>
          </div>
          <button
            aria-label={t('dismiss')}
            className={styles.dismissAction}
            disabled={disabled || state.kind === 'confirming'}
            onClick={() => setState({ kind: 'dismissed' })}
            title={t('dismiss')}
            type="button"
          >
            <span aria-hidden="true" className="i-mingcute-close-line size-4" />
          </button>
        </div>
        {proposal.previousTitle &&
          proposal.previousTitle !== proposal.title && (
            <p className="mt-2 text-sm wrap-anywhere text-base-content/70">
              {t('previousTitle', { title: proposal.previousTitle })}
            </p>
          )}
        <p className="mt-2 text-sm leading-relaxed text-base-content/70">
          {t(`effect.${proposal.operation}`)}
        </p>
        {proposal.preview && (
          // Django's Markdown renderer sanitizes the preview before sending the proposal.
          <div
            className={`prose ${styles.markdown} ${cardStyles.preview}`}
            dangerouslySetInnerHTML={{ __html: proposal.preview }}
          />
        )}
        {issue && (
          <p className="mt-3 text-sm text-error" role="alert">
            {t(`issue.${issue}`)}
          </p>
        )}
      </div>
      <div className={cardStyles.footer}>
        {validExpiry && (
          <time
            dateTime={proposal.expiresAt}
            className="text-xs text-base-content/65"
          >
            {t('expiresAt', { time: expiryLabel })}
          </time>
        )}
        <StyledButton
          className={
            destructive
              ? 'ring-error/30 hover:ring-error/50 dark:ring-error/30'
              : ''
          }
          data-cursor-intent={destructive ? 'warning' : 'positive'}
          disabled={
            disabled || state.kind === 'confirming' || requiresNewProposal
          }
          onClick={() => void confirm()}
          type="button"
          variant="secondary"
        >
          {state.kind === 'confirming'
            ? t('confirming')
            : t('confirm', { operation })}
        </StyledButton>
      </div>
    </section>
  )
}
