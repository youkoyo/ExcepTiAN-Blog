import type { Viewport } from 'next'
import { getTranslations } from 'next-intl/server'

import { NormalContainer } from '~/components/layout/container/Normal'
import { AgentScreen } from '~/features/assistant/AgentWorkspace'
import { getAgentIdentity } from '~/lib/django-public/agent-identity'

// Resize this page with the virtual keyboard so the composer stays within reach.
export const viewport: Viewport = { interactiveWidget: 'resizes-content' }

export async function generateMetadata() {
  const t = await getTranslations('assistant')
  return { title: t('title'), robots: { index: false, follow: false } }
}

/** The public shell participates in Shiro SSR. The conversation stays in the browser. */
export default async function AgentPage() {
  const [t, identity] = await Promise.all([
    getTranslations('assistant'),
    getAgentIdentity(),
  ])
  return (
    // The shared main adds 4.5rem of header space. Include the local margins in the height budget.
    <NormalContainer className="mt-4 max-w-5xl px-1 [--agent-top:5.5rem] sm:px-3 lg:mt-6 lg:px-3 lg:[--agent-top:6rem] 2xl:max-w-6xl">
      <h1 className="sr-only">{t('title')}</h1>
      <AgentScreen identity={identity} />
    </NormalContainer>
  )
}
