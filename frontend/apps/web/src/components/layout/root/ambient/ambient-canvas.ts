/** Run the ambient canvas outside React and stop its clock whenever motion is paused. */

import {
  type AmbientScene,
  createAmbientScene,
  type Meteor,
  paintAmbientMotion,
  paintAmbientSky,
} from './ambient-scene'

type CanvasOptions = {
  isHome: () => boolean
  setParallax: (x: number, y: number) => void
}

type TimedMeteor = Omit<Meteor, 'progress'> & { startedAt: number }

const maximumPixels = 2_200_000
const frameInterval = 1000 / 30
const meteorDuration = 1050

function nextMeteorDelay() {
  return 12_000 + Math.random() * 8_000
}

function normalizePointer(point: number, viewport: number) {
  return Math.max(-1, Math.min(1, (point / Math.max(1, viewport)) * 2 - 1))
}

/** Initialize one transparent display canvas. A missing 2D context leaves the CSS scenery available. */
export function startAmbientCanvas(
  canvas: HTMLCanvasElement,
  options: CanvasOptions,
): () => void {
  const html = document.documentElement
  const root = document.getElementById('root')
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const compactScreen = window.matchMedia(
    '(max-width: 767px), (pointer: coarse)',
  )
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')

  let context: CanvasRenderingContext2D | null | undefined
  let scene: AmbientScene | undefined
  let compact = false
  let elapsed = 0
  let lastPaintAt: number | undefined
  let frame: number | undefined
  let nextMeteorAt: number | undefined
  let meteor: TimedMeteor | undefined
  let pointerX = 0
  let pointerY = 0
  let parallaxX = 0
  let parallaxY = 0

  function getMeteor(): Meteor | undefined {
    if (compact || !options.isHome()) {
      meteor = undefined
      nextMeteorAt = undefined
      return
    }

    // Start the wait on entry to a dark desktop home scene, counting only visible time.
    nextMeteorAt ??= elapsed + nextMeteorDelay()
    if (elapsed >= nextMeteorAt) {
      const direction = Math.random() < 0.5 ? 1 : -1
      meteor = {
        x: 0.37 + Math.random() * 0.26,
        y: 0.075 + Math.random() * 0.12,
        direction,
        startedAt: elapsed,
      }
      nextMeteorAt = elapsed + nextMeteorDelay()
    }
    if (!meteor) return

    const progress = (elapsed - meteor.startedAt) / meteorDuration
    if (progress >= 1) {
      meteor = undefined
      return
    }
    return { ...meteor, progress }
  }

  function allowsMotion() {
    const focusedReading =
      root?.dataset.readingMode === 'true' &&
      (root.dataset.focusReading === 'true' ||
        root.dataset.immersiveReading === 'true')
    return (
      html.dataset.theme === 'dark' &&
      !document.hidden &&
      !reducedMotion.matches &&
      !focusedReading
    )
  }

  function resetPointer() {
    pointerX = 0
    pointerY = 0
  }

  function updatePointer(event: PointerEvent) {
    if (
      !finePointer.matches ||
      compactScreen.matches ||
      !allowsMotion() ||
      event.pointerType !== 'mouse'
    )
      return
    const x = normalizePointer(event.clientX, window.innerWidth)
    const y = normalizePointer(event.clientY, window.innerHeight)
    const radius = Math.max(1, Math.hypot(x, y))
    pointerX = x / radius
    pointerY = y / radius
  }

  function renderFrame(now: number) {
    frame = undefined
    if (!context || !scene || !allowsMotion()) {
      syncPlayback()
      return
    }
    const step = lastPaintAt === undefined ? 0 : now - lastPaintAt

    // Half a millisecond of tolerance avoids missing every other 30 fps slot on 60 Hz displays.
    if (lastPaintAt === undefined || step >= frameInterval - 0.5) {
      elapsed += Math.min(step, 100)
      lastPaintAt = now
      const dx = pointerX - parallaxX
      const dy = pointerY - parallaxY
      if (Math.abs(dx) > 0.003 || Math.abs(dy) > 0.003) {
        // Coalesce pointer events and ease the scene into the newest position.
        parallaxX += dx * 0.14
        parallaxY += dy * 0.14
        options.setParallax(parallaxX, parallaxY)
      }
      paintAmbientMotion(context, scene, elapsed, getMeteor())
    }
    frame = window.requestAnimationFrame(renderFrame)
  }

  function resizeScene() {
    if (document.hidden) return
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width === 0 || height === 0) return
    // Daytime does not acquire a context. Browsers that disable Canvas keep the CSS background.
    if (context === undefined) context = canvas.getContext('2d')
    if (!context) return
    const scale = Math.min(
      window.devicePixelRatio || 1,
      1.5,
      Math.sqrt(maximumPixels / (width * height)),
    )
    const nextCompact = compactScreen.matches
    if (
      scene &&
      scene.width === width &&
      scene.height === height &&
      scene.scale === scale &&
      compact === nextCompact
    )
      return

    const nextScene = createAmbientScene(width, height, scale, nextCompact)
    if (!nextScene) return
    scene = nextScene
    compact = nextCompact
    canvas.width = scene.stars.width
    canvas.height = scene.stars.height
    paintAmbientSky(context, scene)
    paintAmbientMotion(context, scene, elapsed)
  }

  function syncPlayback() {
    const night = html.dataset.theme === 'dark'
    if (night) resizeScene()
    if (scene && allowsMotion()) {
      frame ??= window.requestAnimationFrame(renderFrame)
      return
    }

    if (frame !== undefined || lastPaintAt !== undefined) {
      if (frame !== undefined) window.cancelAnimationFrame(frame)
      frame = undefined
      // Never charge hidden time to the star or meteor timeline.
      lastPaintAt = undefined
      if (night && context && scene && !document.hidden) {
        meteor = undefined
        nextMeteorAt = undefined
        paintAmbientMotion(context, scene, elapsed)
      }
    }
    if (!night && scene) {
      // The daylight palette is CSS. Release the night-only buffers until dark mode returns.
      scene = undefined
      canvas.width = 1
      canvas.height = 1
      elapsed = 0
      meteor = undefined
      nextMeteorAt = undefined
    }
    resetPointer()
    if (parallaxX !== 0 || parallaxY !== 0) {
      parallaxX = 0
      parallaxY = 0
      options.setParallax(0, 0)
    }
  }

  function syncPointer() {
    if (!finePointer.matches || compactScreen.matches) resetPointer()
    syncPlayback()
  }

  const observer = new MutationObserver(syncPlayback)
  observer.observe(html, { attributeFilter: ['data-theme'] })
  if (root) {
    observer.observe(root, {
      attributeFilter: [
        'data-reading-mode',
        'data-focus-reading',
        'data-immersive-reading',
      ],
    })
  }
  const resizeObserver = new ResizeObserver(syncPlayback)
  resizeObserver.observe(canvas)
  window.addEventListener('resize', syncPlayback, { passive: true })
  window.addEventListener('pointermove', updatePointer, { passive: true })
  html.addEventListener('pointerleave', resetPointer, { passive: true })
  window.addEventListener('blur', resetPointer)
  document.addEventListener('visibilitychange', syncPlayback)
  reducedMotion.addEventListener('change', syncPlayback)
  compactScreen.addEventListener('change', syncPointer)
  finePointer.addEventListener('change', syncPointer)
  syncPlayback()

  return () => {
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    window.removeEventListener('resize', syncPlayback)
    window.removeEventListener('pointermove', updatePointer)
    html.removeEventListener('pointerleave', resetPointer)
    window.removeEventListener('blur', resetPointer)
    document.removeEventListener('visibilitychange', syncPlayback)
    reducedMotion.removeEventListener('change', syncPlayback)
    compactScreen.removeEventListener('change', syncPointer)
    finePointer.removeEventListener('change', syncPointer)
    observer.disconnect()
    resizeObserver.disconnect()
  }
}
