'use client'

import {
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react-dom'
import {
  type ComponentPropsWithRef,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'

import { clsxm } from '~/lib/helper'

import { popoverSurfaceClassName } from './popover-surface'
import { RootPortal } from './portal'

type TriggerProps = Pick<
  ComponentPropsWithRef<'a'>,
  | 'ref'
  | 'aria-describedby'
  | 'onPointerEnter'
  | 'onPointerLeave'
  | 'onFocus'
  | 'onBlur'
>

/** A noninteractive tooltip positioned against a normal link. Touch keeps direct navigation. */
export function HoverPreview({
  trigger,
  children,
  className,
  delay = 300,
}: {
  trigger: (props: TriggerProps) => ReactNode
  children: ReactNode
  className?: string
  delay?: number
}) {
  const [open, setOpen] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const keyboardFocusRef = useRef(false)
  const tooltipId = useId()
  const { refs, floatingStyles, isPositioned } = useFloating({
    open,
    placement: 'bottom-start',
    strategy: 'fixed',
    middleware: [offset(6), flip({ padding: 12 }), shift({ padding: 12 })],
    whileElementsMounted: autoUpdate,
  })

  function schedule(value: boolean, timeout: number) {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setOpen(value), timeout)
  }

  useEffect(() => () => clearTimeout(timerRef.current), [])
  useEffect(() => {
    if (!open) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      clearTimeout(timerRef.current)
      setOpen(false)
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [open])

  const leave = (event: PointerEvent<HTMLElement>) => {
    // Allow the pointer to cross the small gap so a long URL can be read or selected.
    if (event.pointerType === 'mouse' && !keyboardFocusRef.current)
      schedule(false, 135)
  }

  return (
    <>
      {trigger({
        ref: refs.setReference,
        'aria-describedby': open && isPositioned ? tooltipId : undefined,
        onPointerEnter: (event) => {
          if (event.pointerType === 'mouse') schedule(true, delay)
        },
        onPointerLeave: leave,
        onFocus: (event) => {
          if (!event.currentTarget.matches(':focus-visible')) return
          keyboardFocusRef.current = true
          clearTimeout(timerRef.current)
          setOpen(true)
        },
        onBlur: () => {
          keyboardFocusRef.current = false
          clearTimeout(timerRef.current)
          setOpen(false)
        },
      })}
      {open && (
        <RootPortal>
          <div
            id={tooltipId}
            role="tooltip"
            ref={refs.setFloating}
            style={{
              ...floatingStyles,
              visibility: isPositioned ? undefined : 'hidden',
            }}
            className={clsxm(
              popoverSurfaceClassName,
              'pointer-events-auto z-50 max-w-[calc(100vw-24px)] bg-base-100 text-left text-base-content',
              className,
            )}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') clearTimeout(timerRef.current)
            }}
            onPointerLeave={leave}
          >
            {children}
          </div>
        </RootPortal>
      )}
    </>
  )
}
