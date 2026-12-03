'use client'

import type { PointerEvent, ReactNode } from 'react'
import { useState } from 'react'

import styles from './Primitives.module.css'

/** Adapt the shared gliding highlight from Beautiful UI's Sidebar Nav (MIT). */
export function SidebarNav({ children }: { children: ReactNode }) {
  const [highlight, setHighlight] = useState<{
    top: number
    height: number
  } | null>(null)

  function followPointer(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || !(event.target instanceof Element))
      return
    const row = event.target.closest<HTMLElement>('[data-agent-history-row]')
    if (!row) return
    const { offsetHeight: height, offsetTop: top } = row
    setHighlight((previous) =>
      previous?.top === top && previous.height === height
        ? previous
        : { top, height },
    )
  }

  return (
    <div
      className="relative"
      onPointerOver={followPointer}
      onPointerLeave={() => setHighlight(null)}
    >
      <span
        aria-hidden="true"
        className={styles.navHighlight}
        style={{
          height: highlight?.height ?? 0,
          opacity: highlight ? 1 : 0,
          transform: `translateY(${highlight?.top ?? 0}px)`,
        }}
      />
      <ul className="space-y-1 p-0">{children}</ul>
    </div>
  )
}
