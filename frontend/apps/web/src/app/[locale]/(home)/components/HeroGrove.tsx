'use client'

import { useInView } from 'motion/react'
import { type CSSProperties, useRef } from 'react'

import styles from './HeroGrove.module.css'

type LeafPath = {
  side: number
  top: number
  drift: number
  fall: number
  size: number
  time: number
  phase: number
  corridor?: boolean
}

// 树下的叶子成小组随风飘落。负延迟让中央几片叶子在首屏就已进入气流。
const leafPaths: LeafPath[] = [
  { side: 11, top: 17, drift: 23, fall: 43, size: 15, time: 15, phase: -2.5 },
  { side: 17, top: 16, drift: 21, fall: 39, size: 12, time: 16, phase: -2.8 },
  { side: 24, top: 24, drift: 19, fall: 37, size: 13, time: 15, phase: -3.2 },
  { side: 12, top: 37, drift: 17, fall: 32, size: 11, time: 20, phase: -13 },
  { side: 91, top: 17, drift: -22, fall: 44, size: 16, time: 16, phase: -5.7 },
  { side: 85, top: 23, drift: -23, fall: 35, size: 11, time: 17, phase: -6.2 },
  { side: 79, top: 18, drift: -18, fall: 41, size: 13, time: 16, phase: -5.3 },
  { side: 94, top: 37, drift: -17, fall: 34, size: 11, time: 20, phase: -14 },
  {
    side: 42,
    top: 15,
    drift: 16,
    fall: 37,
    size: 9,
    time: 18,
    phase: -7,
    corridor: true,
  },
  {
    side: 60,
    top: 24,
    drift: -17,
    fall: 35,
    size: 10,
    time: 20,
    phase: -11,
    corridor: true,
  },
  {
    side: 47,
    top: 29,
    drift: 15,
    fall: 36,
    size: 8,
    time: 21,
    phase: -5,
    corridor: true,
  },
]

type LeafStyle = CSSProperties & {
  '--leaf-drift': string
  '--leaf-swing': string
  '--leaf-fall': string
  '--leaf-size': string
  '--leaf-time': string
  '--leaf-phase': string
  '--leaf-turn': string
}

/** 装饰只跟随首页首屏，滚出视口时暂停所有背景动画。 */
export function HeroGrove() {
  const groveRef = useRef<HTMLDivElement>(null)
  const inView = useInView(groveRef)

  return (
    <div
      ref={groveRef}
      aria-hidden="true"
      data-hero-grove
      data-in-view={inView}
      className={styles.grove}
    >
      <div className={styles.avenue} />
      <div className={styles.bough} />
      <div className={`${styles.bough} ${styles.rightBough}`} />
      {leafPaths.map(
        ({ side, top, drift, fall, size, time, phase, corridor }) => {
          const style: LeafStyle = {
            left: `${side}%`,
            top: `${top}%`,
            '--leaf-drift': `${drift}vw`,
            '--leaf-swing': `${drift * 0.19}vw`,
            '--leaf-fall': `${fall}vh`,
            '--leaf-size': `${size}px`,
            '--leaf-time': `${time}s`,
            '--leaf-phase': `${phase}s`,
            '--leaf-turn': drift < 0 ? '-145deg' : '145deg',
          }
          return (
            <span
              key={side}
              className={styles.leaf}
              data-wind-leaf={corridor ? 'corridor' : 'edge'}
              style={style}
            />
          )
        },
      )}
    </div>
  )
}
