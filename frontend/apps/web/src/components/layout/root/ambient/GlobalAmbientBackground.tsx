'use client'

import { useEffect, useRef } from 'react'

import { usePathname } from '~/i18n/navigation'

import styles from './GlobalAmbientBackground.module.css'

/** Shared scenery stays mounted during navigation and never participates in page hit testing. */
export function GlobalAmbientBackground() {
  const path = usePathname()
  const view =
    path === '/'
      ? 'home'
      : /^\/(?:agent|app|auth)(?:\/|$)/.test(path)
        ? 'quiet'
        : 'content'
  const layerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const layer = layerRef.current
    const canvas = canvasRef.current
    if (!layer || !canvas) return

    let disposed = false
    let stopCanvas: (() => void) | undefined
    const syncVisibility = () => {
      layer.toggleAttribute('data-ambient-hidden', document.hidden)
    }
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)

    // The night palette is already available in CSS. Attach the renderer after first paint.
    const start = () => {
      if (disposed) return
      void import('./ambient-canvas')
        .then(({ startAmbientCanvas }) => {
          if (disposed) return
          stopCanvas = startAmbientCanvas(canvas, {
            isHome: () => layer.dataset.ambientView === 'home',
            setParallax: (x, y) => {
              layer.style.setProperty('--ambient-x', String(x))
              layer.style.setProperty('--ambient-y', String(y))
            },
          })
        })
        .catch(() => {
          // CSS remains visible if the device cannot initialize the optional renderer.
        })
    }
    let cancelStart: () => void
    if (typeof window.requestIdleCallback === 'function') {
      const idle = window.requestIdleCallback(start, { timeout: 1000 })
      cancelStart = () => window.cancelIdleCallback(idle)
    } else {
      const timeout = window.setTimeout(start, 160)
      cancelStart = () => window.clearTimeout(timeout)
    }

    return () => {
      disposed = true
      cancelStart()
      stopCanvas?.()
      document.removeEventListener('visibilitychange', syncVisibility)
    }
  }, [])

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className={styles.ambient}
      data-global-ambient
      data-ambient-view={view}
    >
      <div className={styles.edge}>
        <div className={styles.sky} />
        <canvas ref={canvasRef} className={styles.stardust} />
      </div>
    </div>
  )
}
