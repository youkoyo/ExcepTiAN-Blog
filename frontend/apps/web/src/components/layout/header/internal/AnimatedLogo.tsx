'use client'

import { m } from 'motion/react'

import { useViewport } from '~/atoms/hooks/viewport'
import { useIsClient } from '~/hooks/common/use-is-client'
import { Link } from '~/i18n/navigation'

import { SiteOwnerAvatar } from './SiteOwnerAvatar'

// 保留 Shiro 的响应式标志动效。首页标志只负责返回公开站点。
const HomeLogo = () => (
  <Link href="/" aria-label="首页">
    <SiteOwnerAvatar />
  </Link>
)

export const AnimatedLogo = () => {
  const isDesktop = useViewport(($) => $.lg && $.w !== 0)
  const isClient = useIsClient()
  if (!isClient) return null
  if (isDesktop) return <HomeLogo />

  return (
    <m.div
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex items-center will-change-[unset]!"
    >
      <HomeLogo />
    </m.div>
  )
}
