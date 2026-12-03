'use client'

import { useTranslations } from 'next-intl'

import { BilibiliIcon } from '~/components/icons/platform/BilibiliIcon'
import { GitHubBrandIcon } from '~/components/icons/platform/GitHubBrandIcon'
import { XIcon } from '~/components/icons/platform/XIcon'
import { SimpleIconsZhihu } from '~/components/icons/platform/ZhihuIcon'
import { HoverPreview } from '~/components/ui/HoverPreview'
import {
  type ProfileLinks,
  type ProfilePlatform,
  profilePlatforms,
} from '~/lib/profile-links'

const platformIcons = {
  github: <GitHubBrandIcon />,
  bilibili: <BilibiliIcon />,
  x: <XIcon className="p-px" />,
  weibo: <i className="i-mingcute-weibo-fill" />,
  gitee: <i className="i-mingcute-git-branch-line" />,
  linkedin: <i className="i-mingcute-linkedin-fill" />,
  juejin: <i className="i-mingcute-layers-line" />,
  zhihu: <SimpleIconsZhihu />,
  csdn: <i className="i-mingcute-code-line" />,
  website: <i className="i-mingcute-globe-line" />,
} satisfies Record<ProfilePlatform, React.ReactNode>

const tile =
  'grid size-10 place-items-center rounded-full border text-lg [&_i]:size-[1em]'

/** Keep unfilled platforms in their normal positions without making them clickable. */
export function AuthorSocialLinks({ links }: { links: ProfileLinks }) {
  const t = useTranslations('account.settings.profile')

  return (
    <ul aria-label={t('socialLinks')} className="flex flex-wrap gap-2">
      {profilePlatforms.map(({ key }) => {
        const label = t(`platforms.${key}`)
        const href = links[key]
        const icon = (
          <span aria-hidden="true" className="grid place-items-center">
            {platformIcons[key]}
          </span>
        )
        return (
          <li key={key}>
            {href ? (
              <HoverPreview
                delay={240}
                className="w-max max-w-[min(26rem,calc(100vw-24px))] px-3 py-2"
                trigger={(triggerProps) => (
                  <a
                    {...triggerProps}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className={`${tile} border-accent/30 bg-accent/10 text-base-content transition-colors hover:bg-accent/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none`}
                  >
                    {icon}
                  </a>
                )}
              >
                <div className="space-y-1 text-xs">
                  <span className="font-medium">{label}</span>
                  <bdi
                    className="block wrap-anywhere text-base-content/75"
                    dir="ltr"
                  >
                    {href}
                  </bdi>
                </div>
              </HoverPreview>
            ) : (
              <span
                role="img"
                aria-label={t('platformEmpty', { platform: label })}
                title={t('platformEmpty', { platform: label })}
                className={`${tile} border-border bg-base-content/5 text-base-content/35`}
              >
                {icon}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
