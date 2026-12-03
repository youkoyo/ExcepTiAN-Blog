'use client'

import { useTranslations } from 'next-intl'

import { clsxm } from '~/lib/helper'

export type LoadingProps = {
  loadingText?: string
  useDefaultLoadingText?: boolean
}

export const Loading: Component<LoadingProps> = ({
  loadingText,
  className,
  useDefaultLoadingText = false,
}) => {
  const t = useTranslations('common')
  // 原版语言包提供候选文案数组。使用首条文案保持服务端与浏览器一致。
  const candidates: unknown = useDefaultLoadingText
    ? t.raw('loading_default')
    : null
  const nextLoadingText =
    Array.isArray(candidates) && typeof candidates[0] === 'string'
      ? candidates[0]
      : loadingText
  return (
    <div
      data-hide-print
      className={clsxm('my-20 flex flex-col center', className)}
    >
      <span className="loading loading-ball loading-lg" />
      {!!nextLoadingText && (
        <span className="mt-6 block">{nextLoadingText}</span>
      )}
    </div>
  )
}

export const FullPageLoading = () => (
  <Loading useDefaultLoadingText className="h-[calc(100vh-6.5rem-10rem)]" />
)
