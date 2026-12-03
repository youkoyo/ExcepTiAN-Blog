'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'

import { sessionQuery } from '~/features/account/session-query'

/** Navigation mirrors the server capability; Django still protects the editor. */
export function AgentProfileSettingsLink() {
  const t = useTranslations('assistant')
  const session = useQuery(sessionQuery)
  if (!session.data?.canManageAgent) return null

  return (
    <a
      className="shiro-link--underline inline-flex items-center gap-1.5 text-sm text-base-content/80"
      href="/admin/assistant/editorialdesk/1/change/"
    >
      <span aria-hidden="true" className="i-mingcute-settings-3-line size-4" />
      {t('editProfile')}
    </a>
  )
}
