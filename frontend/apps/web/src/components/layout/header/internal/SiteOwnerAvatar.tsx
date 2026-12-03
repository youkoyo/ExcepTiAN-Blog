'use client'

import Image from 'next/image'
import { useTranslations } from 'next-intl'

import { clsxm } from '~/lib/helper'
import { useAggregationSelector } from '~/providers/root/aggregation-data-provider'

// 以站点配置提供本地头像，沿用 Shiro 标志的尺寸与圆角遮罩。
export const SiteOwnerAvatar: Component = ({ className }) => {
  const t = useTranslations('common')
  const avatar = useAggregationSelector((data) => data.user.avatar)
  if (!avatar) return null

  return (
    <div
      className={clsxm(
        'mask mask-squircle relative z-[9] size-[40px] select-none overflow-hidden',
        className,
      )}
    >
      <Image
        src={avatar}
        alt={t('aria_site_owner_avatar')}
        width={40}
        height={40}
        className="ring-2 ring-slate-200 dark:ring-neutral-800"
      />
    </div>
  )
}
