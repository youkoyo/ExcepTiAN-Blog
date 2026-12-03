'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

import styles from './Primitives.module.css'

// Beautiful UI Loading State (MIT). The Dots variant offsets a 3×3 chevron wave.
const pixels = [0, 1, 2].flatMap((row) =>
  [0, 1, 2].map((column) => ({
    key: `${row}-${column}`,
    delay: (column + Math.abs(row - 1)) * 90,
  })),
)

/** Measure visible waiting time without simulating model output. */
export function LoadingState({ label }: { label: string }) {
  const t = useTranslations('assistant.process')
  const format = useFormatter()
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const started = performance.now()
    const timer = setInterval(
      () => setElapsed((performance.now() - started) / 1000),
      200,
    )
    return () => clearInterval(timer)
  }, [])

  return (
    <span className={styles.loading} data-agent-loading>
      <span aria-hidden="true" className={styles.pixels}>
        {pixels.map(({ key, delay }) => (
          <span key={key} style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
      <span className={styles.loadingLabel}>{label}</span>
      <span aria-hidden="true" className={styles.elapsed}>
        {t('elapsed', {
          seconds: format.number(elapsed, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }),
        })}
      </span>
    </span>
  )
}
