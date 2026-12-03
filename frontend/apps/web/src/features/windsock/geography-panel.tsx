'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { clsxm } from '~/lib/helper'

import { geographyMapHref, geographyQuestions } from './geography-data'

/** One untimed question at a time, with an official source after the reveal. */
export function GeographyPanel() {
  const t = useTranslations('home.windsock')
  const locale = useLocale()
  const language = locale === 'zh' ? 'zh' : locale === 'ja' ? 'ja' : 'en'
  const questionId = useId()
  const [questionIndex, setQuestionIndex] = useState(0)
  const [guess, setGuess] = useState<number | null>(null)
  const entry = geographyQuestions[questionIndex]
  const { question, choices, answer, detail } = entry.text[language]
  const answered = guess !== null

  function nextQuestion() {
    // Finish the small question set before serving the first question again.
    setQuestionIndex((previous) => (previous + 1) % geographyQuestions.length)
    setGuess(null)
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4 py-4 sm:py-6">
      <h3
        id={questionId}
        aria-live="polite"
        className="text-xl font-medium wrap-anywhere"
      >
        {question}
      </h3>
      <div
        aria-labelledby={questionId}
        role="group"
        className="flex flex-wrap gap-2"
      >
        {choices.map((choice, index) => {
          const correct = answered && index === entry.correct
          const selected = answered && index === guess
          return (
            <button
              key={choice}
              type="button"
              aria-disabled={answered}
              aria-pressed={selected}
              onClick={() => setGuess((previous) => previous ?? index)}
              className={clsxm(
                'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-left text-sm outline-offset-2 transition-colors duration-150 motion-reduce:transition-none',
                correct
                  ? 'border-accent/40 bg-accent/10 font-medium'
                  : selected
                    ? 'border-error/25 bg-error/5'
                    : 'border-border',
                !answered && 'hover:bg-base-content/5',
              )}
            >
              {choice}
              {correct && (
                <i
                  aria-hidden="true"
                  className="i-mingcute-check-line size-4 text-accent"
                />
              )}
              {selected && !correct && (
                <i
                  aria-hidden="true"
                  className="i-mingcute-close-line size-4 text-error"
                />
              )}
            </button>
          )
        })}
      </div>
      <div aria-live="polite" aria-atomic="true">
        {answered && (
          <div className="space-y-1 text-sm">
            <p className="font-medium">
              {guess === entry.correct && (
                <span className="me-2 text-accent">
                  {t('geographyCorrect')}
                </span>
              )}
              <span>{t('geographyReveal', { answer })}</span>
            </p>
            <p className="leading-relaxed text-base-content/75">{detail}</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StyledButton type="button" variant="secondary" onClick={nextQuestion}>
          {t('geographyNext')}
        </StyledButton>
        {answered && (
          <>
            <a
              href={geographyMapHref(entry)}
              target="_blank"
              rel="noreferrer"
              className="shiro-link--underline inline-flex min-h-10 items-center gap-1 text-sm"
            >
              {t('geographyMap')}
              <i
                aria-hidden="true"
                className="i-mingcute-arrow-right-up-line size-3.5"
              />
            </a>
            <a
              href={entry.source}
              target="_blank"
              rel="noreferrer"
              className="shiro-link--underline inline-flex min-h-10 items-center text-sm text-base-content/75"
            >
              {t('geographySource')}
            </a>
          </>
        )}
      </div>
    </div>
  )
}
