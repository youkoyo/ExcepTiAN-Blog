'use client'

import { useTranslations } from 'next-intl'

import { ErrorBoundary } from '~/components/common/ErrorBoundary'
import { StyledButton } from '~/components/ui/button'

import { ActivityPostList } from './ActivityPostList'
import { ActivityRecent } from './ActivityRecent'
import { TwoColumnLayout } from './TwoColumnLayout'

export const ActivityScreen = ({ loadFailed }: { loadFailed: boolean }) => {
  const t = useTranslations('error')

  return (
    <div className="mt-24">
      {loadFailed && (
        <div className="mx-auto mb-8 flex max-w-5xl items-center gap-4 px-4">
          <p role="alert" className="text-sm opacity-70">
            {t('render_error')}
          </p>
          <StyledButton onClick={() => window.location.reload()}>
            {t('refresh')}
          </StyledButton>
        </div>
      )}
      <TwoColumnLayout
        rightContainerClassName="block lg:flex [&>div]:w-full px-4"
        leftContainerClassName="[&>div]:w-full px-4"
      >
        <ActivityPostList />
        <ErrorBoundary>
          <ActivityRecent />
        </ErrorBoundary>
      </TwoColumnLayout>
    </div>
  )
}
