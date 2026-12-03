import { getTranslations } from 'next-intl/server'

import { ASSISTANT_PATH } from '~/features/assistant/types'
import { Link } from '~/i18n/navigation'

const recordingPath = '/showcase/agent-workflow.webm'

/** The public case study explains the real workflow using an isolated demo recording. */
export async function ProjectDemoRecording() {
  const t = await getTranslations('projects.recording')

  return (
    <section
      id="agent-demo"
      aria-labelledby="agent-demo-title"
      className="mb-10 scroll-mt-24 space-y-4 border-b border-border pb-6 sm:mb-12"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="agent-demo-title"
          className="text-xl font-semibold tracking-tight"
        >
          {t('title')}
        </h2>
        <p className="text-xs text-base-content/70">{t('mode')}</p>
      </div>
      <video
        aria-labelledby="agent-demo-title"
        aria-describedby="agent-demo-summary"
        controls
        playsInline
        poster="/showcase/agent-workflow-poster.png"
        preload="none"
        className="block aspect-video w-full rounded-xl border border-border bg-base-content/5"
      >
        <source src={recordingPath} type="video/webm" />
        <a href={recordingPath}>{t('open_recording')}</a>
      </video>
      <p
        id="agent-demo-summary"
        className="text-sm leading-relaxed text-base-content/75"
      >
        {t('summary')}
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Link href={ASSISTANT_PATH} className="shiro-link--underline">
          {t('open_agent')}
        </Link>
        <a href={recordingPath} className="shiro-link--underline">
          {t('open_recording')}
        </a>
      </div>
    </section>
  )
}
