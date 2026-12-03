'use client'

import { useTranslations } from 'next-intl'
import { useId } from 'react'

import styles from './AgentConversation.module.css'

const capabilities = [
  {
    key: 'web',
    icon: 'i-mingcute-link-2-line',
    prompt: 'promptWeb',
  },
  {
    key: 'search',
    icon: 'i-mingcute-search-line',
    prompt: 'promptSearch',
  },
  {
    key: 'recommend',
    icon: 'i-mingcute-bookmark-line',
    prompt: 'promptRecommend',
  },
  {
    key: 'draft',
    icon: 'i-mingcute-quill-pen-line',
    prompt: 'promptDraft',
  },
  {
    key: 'manage',
    icon: 'i-mingcute-edit-line',
    prompt: 'promptManage',
  },
] as const

/** Beautiful UI Task Rows (MIT), using capability actions before the first turn. */
export function AgentCapabilities({
  onPrompt,
  welcome,
}: {
  onPrompt: (prompt: string) => void
  welcome?: string
}) {
  const t = useTranslations('assistant')
  const id = useId()

  return (
    <div className={styles.emptyState}>
      <h2 className={`${styles.emptyTitle} wrap-anywhere`}>
        {welcome || t('emptyTitle')}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-base-content/65 sm:text-base">
        {t('capabilities.instruction')}
      </p>
      <ul className={styles.capabilityGrid}>
        {capabilities.map(({ key, icon, prompt }) => {
          const titleId = `${id}-${key}-title`
          const detailId = `${id}-${key}-detail`
          return (
            <li key={key} className="min-w-0">
              <button
                aria-describedby={detailId}
                aria-labelledby={titleId}
                className={styles.starterPrompt}
                onClick={() => onPrompt(t(prompt))}
                type="button"
              >
                <span aria-hidden="true" className={styles.capabilityIcon}>
                  <span className={`${icon} size-4`} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold" id={titleId}>
                    {t(`capabilities.${key}.title`)}
                  </span>
                  <span
                    className="mt-0.5 block text-xs leading-relaxed text-base-content/70"
                    id={detailId}
                  >
                    {t(`capabilities.${key}.detail`)}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="i-mingcute-arrow-right-up-line mt-0.5 size-3.5 shrink-0 opacity-55"
                />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
