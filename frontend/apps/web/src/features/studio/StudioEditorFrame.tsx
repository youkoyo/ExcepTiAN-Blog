import { getTranslations } from 'next-intl/server'
import type { PropsWithChildren } from 'react'

import { NormalContainer } from '~/components/layout/container/Normal'
import { Link } from '~/i18n/navigation'

import { STUDIO_PATH } from './paths'

/** Keep the same Shiro page heading and back link for both writing screens. */
export async function StudioEditorFrame({
  title,
  children,
}: PropsWithChildren<{ title: string }>) {
  const t = await getTranslations('studio.editor')
  return (
    <NormalContainer>
      <header className="mb-6 space-y-3 border-b border-border pb-5">
        <Link
          href={STUDIO_PATH}
          className="shiro-link--underline inline-flex items-center gap-1.5 text-sm"
        >
          <i className="i-mingcute-arrow-left-line" aria-hidden="true" />
          {t('back')}
        </Link>
        <h1 className="text-3xl font-medium">{title}</h1>
      </header>
      {children}
    </NormalContainer>
  )
}
