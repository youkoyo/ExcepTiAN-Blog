import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { readStudioId } from '~/features/studio/paths'
import { StudioEditorFrame } from '~/features/studio/StudioEditorFrame'
import { StudioEditView } from '~/features/studio/StudioEditView'
import { getDjangoTags } from '~/lib/django-public'

export async function generateMetadata() {
  const t = await getTranslations('studio.editor')
  return { title: t('editTitle'), robots: { index: false, follow: false } }
}

/** Only the public page shell is rendered on the server. */
export default async function EditStudioPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const id = readStudioId((await params).id)
  if (id === undefined) notFound()
  const [t, tags] = await Promise.all([
    getTranslations('studio.editor'),
    getDjangoTags().catch(() => null),
  ])
  return (
    <StudioEditorFrame title={t('editTitle')}>
      <StudioEditView id={id} tags={tags} />
    </StudioEditorFrame>
  )
}
