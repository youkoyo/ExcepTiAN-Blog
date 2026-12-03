import type { Metadata } from 'next'
import { type PropsWithChildren, Suspense } from 'react'

// 注册和找回密码入口无需进入公开搜索索引。
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function AuthLayout({ children }: PropsWithChildren) {
  // 账号页面的浏览器代码需要单独加载，保留服务端表单直到它可以接管。
  return <Suspense>{children}</Suspense>
}
