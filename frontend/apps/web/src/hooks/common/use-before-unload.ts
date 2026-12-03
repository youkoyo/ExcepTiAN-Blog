/// useBeforeUnload.ts
'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId } from 'react'

let isForceRouting = false
const activeEditors = new Map<string, string>()
let lastKnownHref: string

export const useBeforeUnload = (
  isActive = true,
  message = 'Discard unsaved changes?',
) => {
  const id = useId()

  // Handle <Link> clicks & onbeforeunload(attemptimg to close/refresh browser)
  useEffect(() => {
    if (!isActive) return
    lastKnownHref = window.location.href

    activeEditors.set(id, message)

    // Observe the click before Next's Link handles it. Newly rendered links need no extra listeners.
    const handleAnchorClick = (event: MouseEvent) => {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return
      const anchor =
        event.target instanceof Element && event.target.closest('a[href]')
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        (anchor.target && anchor.target !== '_self') ||
        anchor.hasAttribute('download')
      )
        return
      if (anchor.href === window.location.href) return
      if (!beforeUnloadFn()) event.preventDefault()
      lastKnownHref = window.location.href
    }

    document.addEventListener('click', handleAnchorClick, true)
    window.addEventListener('beforeunload', beforeUnloadFn)

    return () => {
      window.removeEventListener('beforeunload', beforeUnloadFn)
      document.removeEventListener('click', handleAnchorClick, true)
      activeEditors.delete(id)
    }
  }, [isActive, id, message])
}

const beforeUnloadFn = (event?: BeforeUnloadEvent) => {
  if (isForceRouting) return true

  const message = Array.from(activeEditors.values()).at(-1)
  if (!message) return true

  if (event) {
    event.preventDefault()
    event.returnValue = message
    return message
  } else {
    return confirm(message)
  }
}

const BeforeUnloadProvider = ({ children }: React.PropsWithChildren) => {
  const router = useRouter()
  useEffect(() => {
    lastKnownHref = window.location.href
  })

  // Hack nextjs13 popstate impl, so it will include route cancellation.
  // This Provider has to be rendered in the layout phase wrapping the page.
  useEffect(() => {
    let nextjsPopStateHandler: (...args: any[]) => void

    function popStateHandler(...args: any[]) {
      useBeforeUnload.ensureSafeNavigation(
        () => {
          nextjsPopStateHandler(...args)
          lastKnownHref = window.location.href
        },
        () => {
          router.replace(lastKnownHref, { scroll: false })
        },
      )
    }

    window.addEventListener('popstate', popStateHandler)
    const originalAddEventListener = window.addEventListener
    window.addEventListener = (...args: any[]) => {
      if (args[0] === 'popstate') {
        nextjsPopStateHandler = args[1]
        window.addEventListener = originalAddEventListener
      } else {
        // @ts-ignore
        originalAddEventListener(...args)
      }
    }

    originalAddEventListener('popstate', (e) => {
      e.preventDefault()
    })

    // window.addEventListener('popstate', () => {
    //   history.pushState(null, '', null)
    // })
    return () => {
      window.addEventListener = originalAddEventListener
      window.removeEventListener('popstate', popStateHandler)
    }
  }, [router])

  return children
}

export { BeforeUnloadProvider }

useBeforeUnload.forceRoute = async (cb: () => void | Promise<void>) => {
  try {
    isForceRouting = true
    await cb()
  } finally {
    isForceRouting = false
  }
}

useBeforeUnload.ensureSafeNavigation = (
  onPerformRoute: () => void,
  onRouteRejected?: () => void,
) => {
  if (beforeUnloadFn()) {
    onPerformRoute()
  } else {
    onRouteRejected?.()
  }
}
