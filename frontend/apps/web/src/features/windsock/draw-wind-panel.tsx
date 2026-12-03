'use client'

import { useTranslations } from 'next-intl'
import type { PointerEvent } from 'react'
import { useEffect, useRef } from 'react'

import styles from './draw-wind-panel.module.css'

type Point = { x: number; y: number }
type Stroke = { pointerId: number; point: Point; sampledAt: number }

const particleLimit = 48
const minimumSampleDistance = 9

/** Read local drawing coordinates even when pointer capture extends beyond the pad. */
function padPoint(event: PointerEvent<HTMLDivElement>): Point {
  const { left, top, width, height } =
    event.currentTarget.getBoundingClientRect()
  return {
    x: Math.min(width, Math.max(0, event.clientX - left)),
    y: Math.min(height, Math.max(0, event.clientY - top)),
  }
}

/** Emit sibling elements whose CSS animations can run without a JS frame loop. */
function emitWind(
  layer: HTMLElement,
  from: Point,
  to: Point,
  particleCount: number,
) {
  const across = to.x - from.x
  const down = to.y - from.y
  const distance = Math.hypot(across, down) || 1
  const nextParticles = document.createDocumentFragment()

  for (let index = 1; index <= particleCount; index++) {
    const portion = index / particleCount
    const scatter = () => (Math.random() - 0.5) * 22
    const drift = 18 + Math.random() * 45
    const particle = document.createElement('span')
    particle.className = styles.particle
    particle.style.setProperty(
      '--particle-x',
      `${from.x + across * portion + scatter()}px`,
    )
    particle.style.setProperty(
      '--particle-y',
      `${from.y + down * portion + scatter()}px`,
    )
    particle.style.setProperty(
      '--drift-x',
      `${(across / distance) * drift + scatter()}px`,
    )
    particle.style.setProperty(
      '--drift-y',
      `${(down / distance) * drift + scatter()}px`,
    )
    particle.style.setProperty('--particle-size', `${6 + Math.random() * 10}px`)
    particle.style.setProperty('--particle-angle', `${Math.random() * 160}deg`)
    particle.style.setProperty(
      '--particle-life',
      `${1.4 + Math.random() * 1.1}s`,
    )
    particle.addEventListener('animationend', () => particle.remove(), {
      once: true,
    })
    nextParticles.append(particle)
  }

  // 笔迹较长时优先保留屏幕上的最近点，避免触控连续移动累积过多节点。
  while (layer.childElementCount + particleCount > particleLimit) {
    layer.firstElementChild?.remove()
  }
  layer.append(nextParticles)
}

/** A bounded, decorative drawing surface with a discrete keyboard alternative. */
export function DrawWindPanel() {
  const t = useTranslations('home.windsock')
  const padRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const strokeRef = useRef<Stroke | null>(null)

  useEffect(() => {
    const pad = padRef.current
    const layer = layerRef.current
    if (!pad || !layer) return

    function clearTrace() {
      const stroke = strokeRef.current
      strokeRef.current = null
      if (stroke && pad?.hasPointerCapture(stroke.pointerId)) {
        pad.releasePointerCapture(stroke.pointerId)
      }
      layer?.replaceChildren()
    }

    function onVisibilityChange() {
      if (document.hidden) clearTrace()
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting) clearTrace()
    })
    observer.observe(pad)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      clearTrace()
    }
  }, [])

  function startStroke(event: PointerEvent<HTMLDivElement>) {
    const layer = layerRef.current
    if (!layer || strokeRef.current || !event.isPrimary || event.button !== 0)
      return
    const point = padPoint(event)
    event.currentTarget.setPointerCapture(event.pointerId)
    strokeRef.current = {
      pointerId: event.pointerId,
      point,
      sampledAt: event.timeStamp,
    }
    emitWind(layer, point, { x: point.x + 3, y: point.y - 2 }, 2)
  }

  function moveStroke(event: PointerEvent<HTMLDivElement>) {
    const layer = layerRef.current
    const stroke = strokeRef.current
    if (!layer || !stroke || stroke.pointerId !== event.pointerId) return
    const point = padPoint(event)
    const distance = Math.hypot(
      point.x - stroke.point.x,
      point.y - stroke.point.y,
    )
    if (
      distance < minimumSampleDistance ||
      event.timeStamp - stroke.sampledAt < 18
    )
      return
    emitWind(
      layer,
      stroke.point,
      point,
      Math.min(4, Math.floor(distance / minimumSampleDistance)),
    )
    stroke.point = point
    stroke.sampledAt = event.timeStamp
  }

  function finishStroke(event: PointerEvent<HTMLDivElement>) {
    if (strokeRef.current?.pointerId === event.pointerId)
      strokeRef.current = null
  }

  function sendGust() {
    const pad = padRef.current
    const layer = layerRef.current
    if (!pad || !layer) return
    const { clientWidth, clientHeight } = pad
    emitWind(
      layer,
      { x: clientWidth * 0.2, y: clientHeight * 0.63 },
      { x: clientWidth * 0.76, y: clientHeight * 0.38 },
      16,
    )
  }

  return (
    <div className="space-y-3">
      <div
        ref={padRef}
        className={styles.pad}
        data-wind-surface=""
        onPointerDown={startStroke}
        onPointerMove={moveStroke}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onLostPointerCapture={finishStroke}
      >
        <div ref={layerRef} className={styles.layer} aria-hidden="true" />
        <p className="pointer-events-none relative inline-flex items-center gap-2 rounded-full bg-base-100/70 px-3 py-1.5 text-sm text-base-content/75">
          <i
            aria-hidden="true"
            className="i-mingcute-wind-line size-4 shrink-0 text-accent"
          />
          {t('draw_hint')}
        </p>
      </div>
      <button
        type="button"
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm text-base-content/80 outline-offset-4 transition-colors hover:bg-base-content/5 focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none"
        onClick={sendGust}
      >
        <i aria-hidden="true" className="i-mingcute-wind-line size-4" />
        {t('draw_button')}
      </button>
    </div>
  )
}
