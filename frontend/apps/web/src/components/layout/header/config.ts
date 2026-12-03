import type { ReactNode } from 'react'
import { createElement as h } from 'react'

import {
  FaSolidComments,
  FaSolidDotCircle,
  FaSolidUserFriends,
  IcTwotoneSignpost,
  MdiFlask,
} from '~/components/icons/menu-collection'
import { ASSISTANT_PATH } from '~/features/assistant/types'

export interface IHeaderMenu {
  title: string
  titleKey?: string
  path: string
  type?: string
  icon?: ReactNode
  subMenu?: Omit<IHeaderMenu, 'exclude'>[]
  exclude?: string[]
  search?: Record<string, string>
  do?: () => void
}

// 桌面菜单和移动抽屉共用已经接通的公开页面入口。
export const headerMenuConfig: IHeaderMenu[] = [
  {
    title: '首页',
    titleKey: 'nav_home',
    path: '/',
    type: 'Home',
    icon: h(FaSolidDotCircle),
  },
  {
    title: '文章',
    titleKey: 'nav_posts',
    path: '/blog',
    icon: h(IcTwotoneSignpost),
  },
  {
    title: '项目',
    titleKey: 'nav_projects',
    path: '/projects',
    icon: h(MdiFlask),
  },
  {
    title: 'Agent',
    titleKey: 'nav_agent',
    path: ASSISTANT_PATH,
    icon: h(FaSolidComments),
  },
  {
    title: '关于',
    titleKey: 'nav_about',
    path: '/about',
    icon: h(FaSolidUserFriends),
  },
]
