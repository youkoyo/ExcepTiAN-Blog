import { isRecord } from './django-browser'

// The registry drives both editing and the fixed order of the public icon row.
export const profilePlatforms = [
  { key: 'github', hosts: ['github.com'] },
  {
    key: 'bilibili',
    hosts: ['space.bilibili.com', 'www.bilibili.com', 'bilibili.com'],
  },
  { key: 'x', hosts: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'] },
  {
    key: 'weibo',
    hosts: ['weibo.com', 'www.weibo.com', 'm.weibo.cn', 'weibo.cn'],
  },
  { key: 'gitee', hosts: ['gitee.com', 'www.gitee.com'] },
  {
    key: 'linkedin',
    hosts: ['linkedin.com', 'www.linkedin.com', 'cn.linkedin.com'],
  },
  { key: 'juejin', hosts: ['juejin.cn', 'www.juejin.cn'] },
  { key: 'zhihu', hosts: ['zhihu.com', 'www.zhihu.com', 'zhuanlan.zhihu.com'] },
  { key: 'csdn', hosts: ['blog.csdn.net', 'www.csdn.net', 'csdn.net'] },
  { key: 'website', hosts: [] },
] as const

export type ProfilePlatform = (typeof profilePlatforms)[number]['key']
export type ProfileLinks = Partial<Record<ProfilePlatform, string>>

/** Allow externally authored links without allowing credential-bearing URLs. */
export function safeWebUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return
  try {
    const url = new URL(value)
    if (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password
    )
      return url.href
  } catch {
    // An invalid optional link is omitted without breaking its containing page.
  }
}

export function profileLinkUrl(platform: ProfilePlatform, input: string) {
  const href = safeWebUrl(input.trim())
  if (!href || platform === 'website') return href
  const allowed: readonly string[] =
    profilePlatforms.find(({ key }) => key === platform)?.hosts ?? []
  // Compare the original authority. URL normalizes default ports before returning .host.
  const authority = /^https:\/\/([^/?#]+)/i
    .exec(input.trim())?.[1]
    ?.toLowerCase()
  return authority && allowed.includes(authority) ? href : undefined
}

/** Keep the existing GitHub and website fields compatible with earlier profile responses. */
export function readProfileLinks(
  payload: Record<string, unknown>,
  normalize = false,
): ProfileLinks {
  const social = isRecord(payload.social_links) ? payload.social_links : {}
  const links: ProfileLinks = {}
  for (const { key } of profilePlatforms) {
    const value =
      key === 'github'
        ? payload.github_url
        : key === 'website'
          ? payload.website_url
          : social[key]
    if (typeof value !== 'string' || !value) continue
    const link = normalize ? profileLinkUrl(key, value) : value
    if (link) links[key] = link
  }
  return links
}
