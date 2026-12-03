import { getTranslations } from 'next-intl/server'

import { NormalContainer } from '~/components/layout/container/Normal'
import { ReplyInbox } from '~/features/comments/ReplyInbox'

export async function generateMetadata() {
  const t = await getTranslations('common.reply_inbox')
  return { title: t('title'), robots: { index: false, follow: false } }
}

/** Serve a localized shell. Client requests keep the mailbox session-private. */
export default async function ReplyInboxPage() {
  const t = await getTranslations('common.reply_inbox')
  return (
    <NormalContainer className="pb-10 sm:pb-16">
      <h1 className="text-3xl font-medium tracking-tight">{t('title')}</h1>
      <ReplyInbox />
    </NormalContainer>
  )
}
