import './internal/grid.css'

import { memo } from 'react'

import { ErrorBoundary } from '~/components/common/ErrorBoundary'
import { HeaderReaderConditions } from '~/features/site-status/HeaderReaderConditions'
import { clsxm } from '~/lib/helper'

import { AnimatedLogo } from './internal/AnimatedLogo'
import { HeaderAccount } from './internal/HeaderAccount'
import {
  HeaderCenterArea,
  HeaderLeftButtonArea,
  HeaderLogoArea,
} from './internal/HeaderArea'
import { HeaderContent } from './internal/HeaderContent'
import { HeaderDataConfigureProvider } from './internal/HeaderDataConfigureProvider'
import { HeaderDrawerButton } from './internal/HeaderDrawerButton'

export const Header = () => (
  <ErrorBoundary>
    <HeaderDataConfigureProvider>
      <MemoedHeader />
    </HeaderDataConfigureProvider>
  </ErrorBoundary>
)
const MemoedHeader = memo(() => {
  return (
    <div
      className="fixed top-0 z-[9] h-[4.5rem] w-0 lg:inset-x-0 lg:w-auto"
      data-hide-print
    >
      <div
        className={clsxm(
          'relative mx-auto w-[calc(100vw-var(--removed-body-scroll-bar-size,0px))] grid h-full min-h-0 max-w-7xl grid-cols-[4.5rem_auto_4.5rem] lg:px-8',
          'header--grid',
        )}
      >
        <HeaderLeftButtonArea>
          <HeaderDrawerButton />
        </HeaderLeftButtonArea>

        <HeaderLogoArea>
          <AnimatedLogo />
        </HeaderLogoArea>

        <HeaderCenterArea>
          <HeaderContent />
        </HeaderCenterArea>
        <div className="header--grid__account relative flex size-full items-center justify-center">
          <div className="header--grid__reader-conditions">
            <HeaderReaderConditions />
          </div>
          <HeaderAccount />
        </div>
      </div>
    </div>
  )
})

MemoedHeader.displayName = 'MemoedHeader'
