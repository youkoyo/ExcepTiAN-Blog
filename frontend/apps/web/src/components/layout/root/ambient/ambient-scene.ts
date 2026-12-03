/** Cache the stationary sky. Each animated frame restores only the glowing patches it touched. */

type Twinkler = {
  x: number
  y: number
  phase: number
  radius: number
  period: number
}

type Patch = { x: number; y: number; width: number; height: number }

export type Meteor = {
  x: number
  y: number
  direction: number
  progress: number
}

export type AmbientScene = {
  width: number
  height: number
  scale: number
  stars: HTMLCanvasElement
  glow: HTMLCanvasElement
  twinklers: Twinkler[]
  patches: Patch[]
}

// A fixed seed keeps the star positions consistent across resizes and visits.
function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function drawSky(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  compact: boolean,
) {
  const random = seededRandom(12839)
  const sideCount = compact ? 58 : 180
  const centerCount = compact ? 18 : 52
  for (let index = 0; index < sideCount + centerCount; index += 1) {
    const side = index % 2 === 0 ? -1 : 1
    // Fill the full corridor at a lower density than the sky on either side.
    const center = index >= sideCount
    const spread = random()
    const x = center ? 0.35 + spread * 0.3 : 0.5 + side * (0.15 + spread * 0.34)
    const y = 0.02 + random() ** 1.27 * 0.94
    const size = 0.4 + random() ** 2.6 * 0.73
    const brightness = random()
    const fade = (center ? 0.87 : 1) * (1 - y * 0.36)
    context.globalAlpha = (0.21 + brightness * 0.54) * fade
    context.fillStyle = index % 9 === 0 ? '#e3dcce' : '#dbeaff'
    context.beginPath()
    context.arc(x * width, y * height, size, 0, Math.PI * 2)
    context.fill()
  }
  context.globalAlpha = 1
}

function drawGlow(context: CanvasRenderingContext2D) {
  const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16)
  // The tight white core remains sharp when the page mask fades the star.
  gradient.addColorStop(0, '#f3f8ff')
  gradient.addColorStop(0.28, 'rgba(221,237,255,0.94)')
  gradient.addColorStop(0.44, 'rgba(174,209,255,0.21)')
  gradient.addColorStop(1, 'transparent')
  context.fillStyle = gradient
  context.fillRect(0, 0, 32, 32)
}

// The first three also fit a narrow screen, with two in the middle of the sky.
const closeStars = [
  { x: 0.41, y: 0.18, radius: 2.7, period: 4900, phase: 0.68 },
  { x: 0.6, y: 0.58, radius: 2.55, period: 5900, phase: 0.12 },
  { x: 0.24, y: 0.33, radius: 2.4, period: 4300, phase: 0.43 },
  { x: 0.54, y: 0.36, radius: 2.65, period: 5400, phase: 0.75 },
  { x: 0.48, y: 0.79, radius: 2.55, period: 6500, phase: 0.46 },
  { x: 0.14, y: 0.24, radius: 2.45, period: 6100, phase: 0.07 },
  { x: 0.71, y: 0.26, radius: 2.65, period: 4700, phase: 0.53 },
  { x: 0.82, y: 0.56, radius: 2.5, period: 5800, phase: 0.29 },
]

/** Prepaint both reusable scene surfaces at the actual backing resolution. */
export function createAmbientScene(
  width: number,
  height: number,
  scale: number,
  compact: boolean,
): AmbientScene | undefined {
  const stars = document.createElement('canvas')
  stars.width = Math.max(1, Math.floor(width * scale))
  stars.height = Math.max(1, Math.floor(height * scale))
  const skyContext = stars.getContext('2d')
  const glow = document.createElement('canvas')
  glow.width = 32
  glow.height = 32
  const glowContext = glow.getContext('2d')
  if (!skyContext || !glowContext) return

  skyContext.setTransform(scale, 0, 0, scale, 0, 0)
  drawSky(skyContext, width, height, compact)
  drawGlow(glowContext)

  const twinklers = compact ? closeStars.slice(0, 3) : closeStars
  return { width, height, scale, stars, glow, twinklers, patches: [] }
}

/** Paint the cached sky once when the night scene appears or its viewport changes. */
export function paintAmbientSky(
  context: CanvasRenderingContext2D,
  scene: AmbientScene,
) {
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, scene.stars.width, scene.stars.height)
  context.drawImage(scene.stars, 0, 0)
  scene.patches.length = 0
}

function rememberPatch(
  scene: AmbientScene,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const left = Math.max(0, Math.floor(x * scene.scale) - 1)
  const top = Math.max(0, Math.floor(y * scene.scale) - 1)
  const right = Math.min(
    scene.stars.width,
    Math.ceil((x + width) * scene.scale) + 1,
  )
  const bottom = Math.min(
    scene.stars.height,
    Math.ceil((y + height) * scene.scale) + 1,
  )
  if (right > left && bottom > top) {
    scene.patches.push({
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    })
  }
}

function drawMeteor(
  context: CanvasRenderingContext2D,
  scene: AmbientScene,
  meteor: Meteor,
) {
  const { progress, direction } = meteor
  const length = Math.min(scene.width * 0.04, 58)
  const travel = Math.min(scene.width * 0.035, 57)
  const startX = meteor.x * scene.width + progress * travel * direction
  const startY = meteor.y * scene.height + progress * travel * 0.35
  const endX = startX - length * direction
  const endY = startY - length * 0.35
  const gradient = context.createLinearGradient(startX, startY, endX, endY)
  gradient.addColorStop(0, 'rgba(218,237,255,0.82)')
  gradient.addColorStop(1, 'rgba(207,232,255,0)')
  context.globalAlpha = Math.sin(Math.PI * progress) * 0.62
  context.lineWidth = 1
  context.strokeStyle = gradient
  context.beginPath()
  context.moveTo(startX, startY)
  context.lineTo(endX, endY)
  context.stroke()
  rememberPatch(scene, Math.min(startX, endX), endY, length, startY - endY)
}

/** Nearby stars pulse in place on independent cycles without redrawing the rest of the sky. */
export function paintAmbientMotion(
  context: CanvasRenderingContext2D,
  scene: AmbientScene,
  elapsed: number,
  meteor?: Meteor,
) {
  context.setTransform(1, 0, 0, 1, 0, 0)
  for (const { x, y, width, height } of scene.patches) {
    context.clearRect(x, y, width, height)
    context.drawImage(scene.stars, x, y, width, height, x, y, width, height)
  }
  scene.patches.length = 0
  context.setTransform(scene.scale, 0, 0, scene.scale, 0, 0)
  for (const { x, y, phase, radius, period } of scene.twinklers) {
    const cycle = (elapsed / period + phase) * Math.PI * 2
    const pulse = (1 + Math.cos(cycle)) / 2
    const left = x * scene.width - radius
    const top = y * scene.height - radius
    context.globalAlpha = 0.25 + pulse ** 2 * 0.75
    context.drawImage(scene.glow, left, top, radius * 2, radius * 2)
    rememberPatch(scene, left, top, radius * 2, radius * 2)
  }
  if (meteor) drawMeteor(context, scene, meteor)
  context.globalAlpha = 1
}
