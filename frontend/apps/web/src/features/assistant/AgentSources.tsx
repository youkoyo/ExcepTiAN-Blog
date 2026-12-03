'use client'

import { useTranslations } from 'next-intl'

import { Link } from '~/i18n/navigation'

import styles from './AgentConversation.module.css'
import { externalSourceUrl, siteSourcePath } from './source-url'
import type { AgentSource } from './types'

/** Beautiful UI Streaming Text's expandable source list uses real site citations. */
export function AgentSources({ sources }: { sources: AgentSource[] }) {
  const t = useTranslations('assistant')
  const title = t(
    sources.some(({ url }) => externalSourceUrl(url))
      ? 'references'
      : 'sources',
  )
  return (
    <section className="mt-4 min-w-0 space-y-2" aria-label={title}>
      <details open>
        <summary className="group inline-flex min-h-8 cursor-pointer list-none items-center gap-1.5 rounded-full bg-base-content/4 px-2.5 text-xs font-medium text-base-content/75 hover:bg-base-content/8 focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden="true"
            className="i-mingcute-link-2-line size-4 text-accent"
          />
          {title}
          <span className="tabular-nums">{sources.length}</span>
          <span
            aria-hidden="true"
            className="i-mingcute-down-line size-3 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          />
        </summary>
        <ul className="mt-2 grid grid-cols-1 gap-2 p-0 sm:grid-cols-2">
          {sources.map((source) => (
            <AgentSourceCard key={source.url} source={source} />
          ))}
        </ul>
      </details>
    </section>
  )
}

function AgentSourceCard({ source }: { source: AgentSource }) {
  const { url, title, summary, reason } = source
  const external = externalSourceUrl(url)
  if (!external && !siteSourcePath(url)) return null

  const linkProps = {
    className: styles.sourceCard,
    rel: 'noopener noreferrer',
    target: '_blank',
  }
  const content = (
    <>
      <span className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className="i-mingcute-link-2-line mt-0.5 size-4 shrink-0 text-accent"
        />
        <span className="min-w-0 flex-1 font-medium wrap-anywhere">
          {title}
        </span>
        <span
          aria-hidden="true"
          className="i-mingcute-arrow-right-up-line mt-0.5 size-3.5 shrink-0 opacity-55"
        />
      </span>
      {external && (
        <bdi
          className="mt-1 block text-xs leading-relaxed wrap-anywhere text-base-content/65"
          dir="ltr"
        >
          {external.host}
        </bdi>
      )}
      {summary && (
        <span className="mt-1 line-clamp-2 text-xs leading-relaxed wrap-anywhere text-base-content/65">
          {summary}
        </span>
      )}
      {reason && (
        <span className="mt-1 block text-xs leading-relaxed wrap-anywhere text-base-content/65">
          {reason}
        </span>
      )}
    </>
  )

  return (
    <li className="min-w-0">
      {external ? (
        <a href={external.href} {...linkProps}>
          {content}
        </a>
      ) : (
        <Link href={url} {...linkProps}>
          {content}
        </Link>
      )}
    </li>
  )
}
