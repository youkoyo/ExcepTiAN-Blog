'use client'

import { useLocale, useTranslations } from 'next-intl'
import { type CSSProperties, useEffect, useState } from 'react'

import { useAppConfigSelector } from '~/providers/root/aggregation-data-provider'

import styles from './HeroQuote.module.css'

const quoteKeys = [
  'telescope',
  'moon',
  'voyager',
  'starlight',
  'earth',
] as const
const rotationMs = 10_000
const dissolveMs = 400
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

type Frame = { cycle: number; phase: 'steady' | 'dissolve' | 'type' }
type GlyphStyle = CSSProperties & {
  '--type-delay': string
  '--type-step': string
  '--dissolve-delay': string
  '--drift-inline': string
  '--drift-block': string
}

/** 首页题句跟随站点语言，站主自定义句子仍优先出现在第一屏。 */
export function HeroQuote() {
  const locale = useLocale()
  const t = useTranslations('home')
  const hero = useAppConfigSelector((config) => config.hero)
  const quotes = hero?.quotes?.length
    ? hero.quotes
    : [
        hero?.hitokoto?.custom ?? t('hero_default_hitokoto'),
        ...quoteKeys.map((key) => t(`hero_quotes.${key}`)),
      ]

  return <QuoteCycle key={JSON.stringify([locale, quotes])} quotes={quotes} />
}

function QuoteCycle({ quotes }: { quotes: readonly string[] }) {
  const t = useTranslations('home')
  const [frame, setFrame] = useState<Frame>({ cycle: 0, phase: 'steady' })
  const [paused, setPaused] = useState(false)
  const { cycle, phase } = frame
  const quote = quotes[cycle % quotes.length]

  useEffect(() => {
    if (paused || quotes.length < 2) return
    // 消散包含在本轮的 10 秒内，下一句按时开始。
    const dissolve = window.setTimeout(() => {
      setFrame((current) => ({ ...current, phase: 'dissolve' }))
    }, rotationMs - dissolveMs)
    const rotate = window.setTimeout(() => {
      setFrame((current) => ({ cycle: current.cycle + 1, phase: 'type' }))
    }, rotationMs)
    return () => {
      window.clearTimeout(dissolve)
      window.clearTimeout(rotate)
    }
  }, [cycle, paused, quotes.length])

  const glyphs = Array.from(graphemes.segment(quote))
  const typeStep = Math.min(45, 2100 / Math.max(glyphs.length, 1))
  const actionLabel = t(paused ? 'hero_quote_resume' : 'hero_quote_pause')

  return (
    <div className={styles.row} data-hero-quote>
      <p className={styles.quote}>
        {/* 用同一组句子预留最长所需高度，窄屏换行时下方箭头也能保持原位。 */}
        {[...new Set(quotes)].map((line) => (
          <span key={line} className={styles.measure} aria-hidden="true">
            {line}
          </span>
        ))}
        <span className="sr-only">{quote}</span>
        <span
          key={cycle}
          className={styles.line}
          data-phase={phase}
          aria-hidden="true"
        >
          {glyphs.map(({ segment, index: offset }, index) => {
            const style: GlyphStyle = {
              '--type-delay': `${index * typeStep}ms`,
              '--type-step': `${typeStep}ms`,
              '--dissolve-delay': `${(index * 29) % 78}ms`,
              '--drift-inline': `${((index % 7) - 3) * 1.2}px`,
              '--drift-block': `${-2 - ((index * 3) % 5)}px`,
            }
            return (
              <span
                key={offset}
                className={styles.glyph}
                style={style}
                onAnimationEnd={
                  phase === 'type' && index === glyphs.length - 1
                    ? (event) => {
                        // 光标的伪元素也会发事件。只在最后一个字形完成时稳定整句。
                        if (event.nativeEvent.pseudoElement) return
                        setFrame((current) =>
                          current.cycle === cycle && current.phase === 'type'
                            ? { cycle, phase: 'steady' }
                            : current,
                        )
                      }
                    : undefined
                }
              >
                {segment}
              </span>
            )
          })}
        </span>
      </p>
      {quotes.length > 1 && (
        <button
          type="button"
          className={styles.control}
          aria-label={actionLabel}
          title={actionLabel}
          onClick={() => {
            // 暂停时直接呈现完整句子，恢复后重新留出一轮阅读时间。
            if (phase !== 'steady') setFrame({ cycle, phase: 'steady' })
            setPaused((current) => !current)
          }}
        >
          <i
            className={
              paused ? 'i-mingcute-play-line' : 'i-mingcute-pause-line'
            }
            aria-hidden="true"
          />
        </button>
      )}
    </div>
  )
}
