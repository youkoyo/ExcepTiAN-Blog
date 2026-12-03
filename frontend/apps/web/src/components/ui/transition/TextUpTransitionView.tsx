'use client'

import { m } from 'motion/react'
import type { FC, HTMLAttributes } from 'react'

import { microReboundPreset } from '~/constants/spring'

export const TextUpTransitionView: FC<
  {
    text?: string
    children?: string
    as?: 'div' | 'span'

    appear?: boolean

    eachDelay?: number
    initialDelay?: number
  } & HTMLAttributes<HTMLElement>
> = (props) => {
  const {
    // 标题等内联场景要使用 span，保留原有逐字动效与语义。
    as: Element = 'div',
    appear = true,
    eachDelay = 0.1,
    initialDelay = 0,
    children,
    text,
    ...rest
  } = props

  if (!appear) {
    return <Element {...rest}>{text ?? children}</Element>
  }

  return (
    <Element {...rest}>
      {Array.from(text ?? (children as string)).map((char, i) => (
        <m.span
          key={i}
          className="inline-block whitespace-pre"
          initial={{ transform: 'translateY(10px)', opacity: 0.001 }}
          animate={{
            transform: 'translateY(0px)',

            opacity: 1,
            transition: {
              ...microReboundPreset,
              duration: 0.1,
              delay: i * eachDelay + initialDelay,
            },
          }}
        >
          {char}
        </m.span>
      ))}
    </Element>
  )
}
