'use client'

import { m } from 'motion/react'
import { useTranslations } from 'next-intl'

import { ScrollArea } from '~/components/ui/scroll-area'
import { softBouncePreset } from '~/constants/spring'

import {
  recentPublicationLimit,
  sortHomePublications,
  useHomeQueryData,
} from '../query'
import { ActivityCard } from './ActivityCard'

export const ActivityRecent = () => {
  const t = useTranslations('home')
  const publications = sortHomePublications(useHomeQueryData()).slice(
    0,
    recentPublicationLimit * 2,
  )

  return (
    <m.div
      initial={{ opacity: 0.0001, y: 50 }}
      transition={softBouncePreset}
      className="mt-8 w-full text-lg lg:mt-0"
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
    >
      <m.h2 className="mb-8 text-2xl font-medium leading-loose lg:ml-8">
        {t('activity_recent')}
      </m.h2>

      {publications.length > 0 ? (
        <ScrollArea.ScrollArea
          mask
          rootClassName="h-[400px] relative max-h-[80vh]"
        >
          <ul className="shiro-timeline mt-4 flex flex-col pb-8 pl-2">
            {publications.map((activity) => (
              <li key={activity.id} className="flex min-w-0 justify-between">
                <ActivityCard activity={activity} />
              </li>
            ))}
          </ul>
        </ScrollArea.ScrollArea>
      ) : (
        <p className="px-2 text-sm opacity-70 lg:px-8">
          {t('activity_noActivity')}
        </p>
      )}
    </m.div>
  )
}
