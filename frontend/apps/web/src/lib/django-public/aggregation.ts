// 公开身份映射到 Shiro 原生主题，保留其页面布局、组件和配置默认值。
import 'server-only'

import type { AggregateRoot } from '@mx-space/api-client'
import { getLocale, getTranslations } from 'next-intl/server'
import { cache } from 'react'

import { defaultThemeConfig } from '~/app.default.theme-config'

import { publicSiteOrigin } from './client'
import { getDjangoSite } from './content'

const siteMark = '/site-mark.svg'
const siteDescription = '个人开发笔记、Python 全栈项目与 AI 应用实践。'

function publicGithubName(value: string): string | undefined {
  try {
    const url = new URL(value)
    if (
      url.origin === 'https://github.com' &&
      !url.username &&
      !url.password &&
      /^\/[a-z\d][a-z\d-]{0,38}\/?$/i.test(url.pathname)
    ) {
      return url.pathname.split('/')[1]
    }
  } catch {
    // 站点可以不配置 GitHub 账号。
  }
}

function publicEmail(value: string): string | undefined {
  const email = value.trim()
  if (
    /^[\w.!$'*+/=-]+@[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)+$/i.test(
      email,
    )
  ) {
    return email
  }
}

/** 为原生 Shiro 聚合 Provider 构造匿名首页所需的数据。 */
export const getDjangoAggregate = cache(
  async (): Promise<AggregateRoot & { theme: AppThemeConfig }> => {
    const locale = await getLocale()
    const [site, t, home] = await Promise.all([
      getDjangoSite(locale),
      getTranslations('common'),
      getTranslations('home'),
    ])
    const webUrl = publicSiteOrigin()
    const title = site.name.trim() || '开发笔记'
    const owner = site.owner.trim() || title
    const github = publicGithubName(site.github)
    const email = publicEmail(site.contact)
    const socialIds: Record<string, string> = {}
    if (github) socialIds.github = github
    if (email) socialIds.mail = email

    const archive: LinkSection = {
      name: t('footer_archive'),
      links: [
        { name: t('footer_posts'), href: '/blog' },
        { name: t('nav_projects'), href: '/projects' },
      ],
    }
    const contact = [
      ...(github
        ? [
            {
              name: 'GitHub',
              href: `https://github.com/${github}`,
              external: true,
            },
          ]
        : []),
      ...(email
        ? [{ name: t('footer_email'), href: `mailto:${email}`, external: true }]
        : []),
    ]

    return {
      user: {
        id: 'site-owner',
        name: owner,
        username: github ?? 'site-owner',
        avatar: siteMark,
        url: webUrl,
        introduce: siteDescription,
        mail: email ?? '',
        socialIds,
        // SDK 要求的历史字段在匿名公开身份端点中没有对应数据。
        created: '',
        modified: '',
        lastLoginTime: '',
        postID: '',
        v: 0,
      },
      seo: { title, description: siteDescription, icon: siteMark },
      url: { webUrl, serverUrl: `${webUrl}/api/v1`, wsUrl: '' },
      categories: [],
      pageMeta: [],
      latestNoteId: { id: '', nid: 0 },
      theme: {
        config: {
          ...defaultThemeConfig.config,
          site: { favicon: siteMark, faviconDark: siteMark },
          hero: {
            title: {
              template: [
                {
                  type: 'h1',
                  text: title,
                  class: 'text-5xl font-semibold tracking-tight lg:text-7xl',
                },
              ],
            },
            description: site.copy?.welcome ?? home('hero_description'),
            quotes: site.copy?.quotes,
          },
        },
        footer: {
          ...defaultThemeConfig.footer,
          linkSections: contact.length
            ? [archive, { name: t('footer_contact'), links: contact }]
            : [archive],
        },
      },
    }
  },
)
