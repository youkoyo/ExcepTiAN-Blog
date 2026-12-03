import { getLocale, getTranslations } from 'next-intl/server'

import { Container } from '~/app/[locale]/(page-detail)/Container'
import { PostHeading } from '~/components/modules/post/PostHeading'
import { BottomToUpTransitionView } from '~/components/ui/transition'
import { AboutSiteStats } from '~/features/site-status/AboutSiteStats'
import { getPathname } from '~/i18n/navigation'
import { getDjangoAggregate, getDjangoSite } from '~/lib/django-public'

export async function generateMetadata() {
  const [t, locale] = await Promise.all([
    getTranslations('common'),
    getLocale(),
  ])
  return {
    title: t('nav_about'),
    alternates: { canonical: getPathname({ href: '/about', locale }) },
  }
}

/** 直接展示站点公开配置中的身份与联系方式，沿用 Shiro 通用正文容器。 */
export default async function AboutPage() {
  const locale = await getLocale()
  const [{ user }, { copy }, t] = await Promise.all([
    getDjangoAggregate(),
    getDjangoSite(locale),
    getTranslations('common'),
  ])
  const github = user.socialIds?.github
  return (
    <Container>
      <BottomToUpTransitionView lcpOptimization>
        <PostHeading title={t('nav_about')} />
        <article className="prose mx-auto wrap-anywhere">
          <h2>{copy?.aboutTitle || user.name}</h2>
          {(copy?.about ?? user.introduce) && (
            <p className="whitespace-pre-line">
              {copy?.about ?? user.introduce}
            </p>
          )}
          {(user.mail || github) && (
            <ul>
              {user.mail && (
                <li>
                  <a href={`mailto:${user.mail}`}>{user.mail}</a>
                </li>
              )}
              {github && (
                <li>
                  <a
                    href={`https://github.com/${github}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    GitHub
                  </a>
                </li>
              )}
            </ul>
          )}
          <AboutSiteStats />
        </article>
      </BottomToUpTransitionView>
    </Container>
  )
}
