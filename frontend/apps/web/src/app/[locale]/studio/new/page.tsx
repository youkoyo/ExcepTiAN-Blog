import { getTranslations } from 'next-intl/server'

import { NewDraftForm } from '~/features/studio/StudioDraftForm'
import { StudioEditorFrame } from '~/features/studio/StudioEditorFrame'
import { getDjangoTags } from '~/lib/django-public'

export async function generateMetadata() {
  const t = await getTranslations('studio.editor')
  return { title: t('title'), robots: { index: false, follow: false } }
}

/** Load only public tag choices in the page shell. Private writes happen inside the author's session. */
export default async function NewStudioPage() {
  const [t, tags] = await Promise.all([
    getTranslations('studio.editor'),
    getDjangoTags().catch(() => null),
  ])
  return (
    <StudioEditorFrame title={t('title')}>
      <NewDraftForm tags={tags} />
    </StudioEditorFrame>
  )
}
