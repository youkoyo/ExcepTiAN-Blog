import type { PropsWithChildren, ReactNode } from 'react'

import { NormalContainer } from '~/components/layout/container/Normal'
import { BottomToUpTransitionView } from '~/components/ui/transition'

/** 账号页共用 Shiro 正文容器，主表单和页底导航各有固定区域。 */
export function AccountFrame({
  title,
  description,
  footer,
  children,
}: PropsWithChildren<{
  title: string
  description?: string
  footer?: ReactNode
}>) {
  return (
    <NormalContainer>
      <BottomToUpTransitionView
        lcpOptimization
        className="mx-auto w-full max-w-[420px] pb-10 sm:pb-16"
      >
        <section className="rounded-2xl border border-border bg-base-100 px-5 py-6 shadow-sm shadow-zinc-950/5 sm:p-8">
          <header className="mb-6 space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
            {description && (
              <p className="text-sm leading-6 text-base-content/70">
                {description}
              </p>
            )}
          </header>
          {children}
          {footer && (
            <footer className="mt-6 border-t border-border pt-4 text-sm leading-6 [&_a:focus-visible]:rounded-sm [&_a:focus-visible]:ring-2 [&_a:focus-visible]:ring-accent">
              {footer}
            </footer>
          )}
        </section>
      </BottomToUpTransitionView>
    </NormalContainer>
  )
}
