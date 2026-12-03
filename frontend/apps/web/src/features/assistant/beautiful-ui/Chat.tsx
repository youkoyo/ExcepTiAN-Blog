import type { ReactNode } from 'react'

import { AuthorAvatar } from '~/components/modules/author/AuthorAvatar'
import { AuthorLink } from '~/components/modules/author/AuthorLink'

import styles from '../AgentConversation.module.css'
import type { AgentIdentity } from '../identity'

/** Beautiful UI Chat (MIT) with a fixed message lane and independent prompt bar. */
export function Chat({
  toolbar,
  children,
}: {
  toolbar: ReactNode
  children: ReactNode
}) {
  return (
    <div className={styles.conversationColumn}>
      <header className={styles.toolbar}>{toolbar}</header>
      {children}
    </div>
  )
}

/** Keep the soft user bubble and agent sections from Chat on Shiro's reading grid. */
export function ChatMessage({
  prompt,
  userLabel,
  agentLabel,
  identity,
  children,
}: {
  prompt: string
  userLabel: string
  agentLabel: string
  identity: AgentIdentity | null
  children: ReactNode
}) {
  return (
    <div className="space-y-5 sm:space-y-6">
      <div className={styles.userMessage}>
        <span className="sr-only">{userLabel}</span>
        {prompt}
      </div>
      <div className={styles.assistantReply}>
        {identity ? (
          <AuthorAvatar
            name={identity.name}
            src={identity.avatarUrl}
            className={styles.replyMark}
          />
        ) : (
          <span aria-hidden="true" className={styles.replyMark}>
            <span className="i-mingcute-sparkles-line size-4" />
          </span>
        )}
        <div className="min-w-0 space-y-3">
          <p className={styles.replyName}>
            {identity ? (
              <AuthorLink id={identity.id} name={identity.name} />
            ) : (
              agentLabel
            )}
          </p>
          {children}
        </div>
      </div>
    </div>
  )
}
