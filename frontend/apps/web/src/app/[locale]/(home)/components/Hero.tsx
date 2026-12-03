'use client'

import clsx from 'clsx'
import { m } from 'motion/react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { createElement } from 'react'

import { isSupportIcon, SocialIcon } from '~/components/modules/home/SocialIcon'
import {
  BottomToUpTransitionView,
  TextUpTransitionView,
} from '~/components/ui/transition'
import { softBouncePreset } from '~/constants/spring'
import { clsxm } from '~/lib/helper'
import { noopObj } from '~/lib/noop'
import {
  useAggregationSelector,
  useAppConfigSelector,
} from '~/providers/root/aggregation-data-provider'

import styles from './Hero.module.css'
import { HeroQuote } from './HeroQuote'
import { TwoColumnLayout } from './TwoColumnLayout'

export const Hero = () => {
  const tCommon = useTranslations('common')
  const { title, description } = useAppConfigSelector((config) => ({
    ...config.hero,
  }))!
  const siteOwner = useAggregationSelector((agg) => agg.user)
  const { avatar, socialIds } = siteOwner || {}

  const titleAnimateD =
    title.template.reduce((acc, cur) => acc + (cur.text?.length || 0), 0) * 50
  return (
    <div className="relative mx-auto min-w-0 max-w-7xl overflow-hidden lg:h-dvh lg:min-h-[800px] lg:px-8">
      <TwoColumnLayout
        leftContainerClassName="mt-[120px] lg:mt-0 lg:h-[15rem] lg:h-1/2"
        rightContainerClassName="lg:flex lg:justify-end lg:items-end"
      >
        <>
          <div className={styles.titleShade}>
            <m.div
              className="group relative text-center leading-[4] lg:text-left [&_*]:inline-block"
              initial={{ opacity: 0.0001, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              transition={softBouncePreset}
            >
              {title.template.map((t, i) => {
                const { type } = t
                const prevAllTextLength = title.template
                  .slice(0, i)
                  .reduce((acc, cur) => acc + (cur.text?.length || 0), 0)
                return createElement(
                  type,
                  // 模板槽位固定，索引与逐段入场顺序共用。
                  // eslint-disable-next-line @eslint-react/no-array-index-key
                  { key: i, className: t.class, 'aria-label': t.text },
                  t.text && (
                    <TextUpTransitionView
                      as="span"
                      aria-hidden="true"
                      initialDelay={prevAllTextLength * 0.05}
                      eachDelay={0.05}
                    >
                      {t.text}
                    </TextUpTransitionView>
                  ),
                )
              })}
            </m.div>

            <p
              className={clsx(
                styles.description,
                'my-3 max-w-lg px-5 text-center leading-relaxed lg:px-0 lg:text-left',
              )}
            >
              {description}
            </p>
          </div>

          <ul className="center mx-[60px] mt-8 flex flex-wrap gap-4 gap-y-6 lg:mx-auto lg:mt-28 lg:justify-start lg:gap-y-4">
            {Object.entries(socialIds || noopObj).map(
              ([type, id]: any, index) => {
                if (!isSupportIcon(type)) return null
                return (
                  <BottomToUpTransitionView
                    key={type}
                    delay={index * 100 + titleAnimateD + 500}
                    className="inline-block"
                    as="li"
                  >
                    <SocialIcon id={id} type={type} />
                  </BottomToUpTransitionView>
                )
              },
            )}
          </ul>
        </>

        <div
          className={clsx(
            styles.portraitShade,
            'lg:size-[300px]',
            'size-[200px]',
            'mt-24 lg:mt-0',
          )}
        >
          {avatar ? (
            <Image
              height={300}
              width={300}
              src={avatar}
              alt={tCommon('aria_site_owner_avatar')}
              className={clsxm(
                'aspect-square rounded-full border border-slate-200 dark:border-neutral-800',
                'w-full dark:bg-[#d2dbd0]',
              )}
            />
          ) : (
            <div
              aria-hidden="true"
              className="center aspect-square w-full rounded-full border border-slate-200 bg-zinc-50 font-serif text-4xl font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900"
            >
              {siteOwner?.name.trim().slice(0, 2)}
            </div>
          )}
        </div>

        <m.div
          initial={{ opacity: 0.0001, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          transition={softBouncePreset}
          className={clsx(
            'center inset-x-0 bottom-0 mt-12 flex flex-col lg:absolute lg:mt-0',

            'center text-neutral-800/80 dark:text-neutral-200/80',
          )}
        >
          <HeroQuote />
          <span className="mt-8 animate-bounce">
            <i className="i-mingcute-right-line rotate-90 text-2xl" />
          </span>
        </m.div>
      </TwoColumnLayout>
    </div>
  )
}
