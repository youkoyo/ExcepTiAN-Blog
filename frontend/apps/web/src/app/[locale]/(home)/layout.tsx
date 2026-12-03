import { dehydrate, QueryClient } from '@tanstack/react-query'
import type { PropsWithChildren } from 'react'

import { QueryHydrate } from '~/components/common/QueryHydrate'
import { getDjangoHome } from '~/lib/django-public'

import { ActivityScreen } from './components/ActivityScreen'
import { Hero } from './components/Hero'
import { HeroGrove } from './components/HeroGrove'
import { HomePageTimeLine } from './components/HomePageTimeLine'
import { Windsock } from './components/Windsock'
import { queryKey } from './query'

export const dynamic = 'force-dynamic'

export default async function HomeLayout({ children }: PropsWithChildren) {
  // Preserve Shiro's hydration path and scope it to one public snapshot per response.
  const queryClient = new QueryClient()
  await queryClient.prefetchQuery({ queryKey, queryFn: getDjangoHome })

  return (
    <QueryHydrate state={dehydrate(queryClient)}>
      <div className="relative isolate mt-20 min-w-0 lg:mt-[-4.5rem]">
        <HeroGrove />
        <Hero />
      </div>
      <ActivityScreen
        loadFailed={queryClient.getQueryState(queryKey)?.status === 'error'}
      />
      {/* 下半段共用左右边线，时间线仍可在窄屏横向浏览。 */}
      <div className="mx-auto w-full min-w-0 max-w-6xl px-4 sm:px-8">
        <HomePageTimeLine />
        <Windsock />
      </div>
      {children}
    </QueryHydrate>
  )
}
