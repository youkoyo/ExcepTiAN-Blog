import 'server-only'

import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'

import { fetchAggregationData } from '~/app/[locale]/api'
import { IonIosArrowDown } from '~/components/icons/arrow'
import { Link } from '~/i18n/navigation'
import { clsxm } from '~/lib/helper'

import type { FooterConfig } from './config'
import { defaultLinkSections } from './config'
import { OwnerName } from './OwnerName'

export const FooterInfo = () => (
  <>
    <div className="relative">
      <FooterLinkSection />
    </div>

    <FooterBottom />
  </>
)

const FooterLinkSection = async () => {
  const { footer } = (await fetchAggregationData()).theme
  const footerConfig: FooterConfig = footer || {
    linkSections: defaultLinkSections,
  }

  return (
    <div className="space-x-0 space-y-3 md:space-x-6 md:space-y-0">
      {footerConfig.linkSections.map((section) => (
        <div
          className="flex items-center gap-4 md:inline-flex"
          key={section.name}
        >
          <b className="inline-flex items-center font-medium">
            {section.name}
            <IonIosArrowDown className="ml-2 inline -rotate-90 select-none" />
          </b>

          <span className="space-x-4 text-neutral/90">
            {section.links.map((link) => (
              <StyledLink
                external={link.external}
                className="link-hover link"
                href={link.href}
                key={link.name}
              >
                {link.name}
              </StyledLink>
            ))}
          </span>
        </div>
      ))}
    </div>
  )
}

const StyledLink = (
  props: JSX.IntrinsicElements['a'] & {
    external?: boolean
  },
) => {
  const { external, ...rest } = props
  const As = external ? 'a' : Link

  return (
    // @ts-ignore
    <As
      className="link-hover link"
      target={props.external ? '_blank' : props.target}
      {...rest}
    >
      {props.children}
    </As>
  )
}
const Divider: Component = ({ className }) => (
  <span className={clsxm('select-none whitespace-pre opacity-50', className)}>
    {' '}
    |{' '}
  </span>
)

// 页脚保留主题作者署名，站点数据和订阅源由 Django 提供。
const PoweredBy = ({ className }: { className?: string }) => (
  <span className={className}>
    Powered by{' '}
    <StyledLink href="https://github.com/Innei/Shiro" external rel="noreferrer">
      Shiro
    </StyledLink>
    {' & '}
    <StyledLink href="https://www.djangoproject.com/" external rel="noreferrer">
      Django
    </StyledLink>
  </span>
)

const FooterBottom = async () => {
  const t = await getTranslations('common')
  const data = await fetchAggregationData()
  const { footer } = data.theme
  const footerConfig = footer || {}
  const { otherInfo } = footerConfig
  const currentYear = new Date().getFullYear().toString()
  const { date = currentYear, icp } = otherInfo || {}

  return (
    <div className="mt-12 space-y-3 text-center md:mt-6 md:text-left">
      <div>
        <span>© {date.replace('{{now}}', currentYear)} </span>
        <a href="/">
          <OwnerName />
        </a>
        <span>.</span>
        <span>
          <Divider />
          <a href="/rss.xml" target="_blank" rel="noreferrer">
            RSS
          </a>
          <Divider />
          <a href="/sitemap.xml" target="_blank" rel="noreferrer">
            {t('sitemap')}
          </a>
        </span>
      </div>
      <div>
        <PoweredBy className="my-3 block md:my-0 md:inline" />
        <span className="block md:inline">
          <Divider className="hidden md:inline" />
          {t('footer_weather_data')}{' '}
          <StyledLink href="https://open-meteo.com/" external rel="noreferrer">
            Open-Meteo
          </StyledLink>
        </span>
        {icp && (
          <>
            <Divider className="hidden md:inline" />
            <StyledLink href={icp.link} target="_blank" rel="noreferrer">
              {icp.text}
            </StyledLink>
          </>
        )}
      </div>
    </div>
  )
}
