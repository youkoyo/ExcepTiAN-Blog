'use client'

import type { FC, MouseEvent } from 'react'
import { memo, useCallback, useMemo } from 'react'
import { tv } from 'tailwind-variants'

import { clsxm } from '~/lib/helper'

const styles = tv({
  base: clsxm(
    'relative mb-[1.5px] inline-block min-w-0 max-w-full rounded-sm py-1 text-left leading-snug wrap-anywhere break-normal tabular-nums text-base-content/70',
    'transition-colors duration-150 hover:text-base-content focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none',
  ),
  variants: {
    status: {
      active: 'font-semibold text-base-content',
    },
  },
})
export interface ITocItem {
  depth: number
  title: string
  anchorId: string
  index: number

  $heading: HTMLHeadingElement
}

export const TocItem: FC<{
  heading: ITocItem

  active: boolean
  rootDepth: number
  onClick?: (i: number, $el: HTMLElement | null, anchorId: string) => void
}> = memo((props) => {
  const { active, rootDepth, onClick, heading } = props
  const { $heading, anchorId, depth, index, title } = heading

  const renderDepth = useMemo(() => {
    const result = depth - rootDepth

    return result
  }, [depth, rootDepth])

  return (
    <a
      data-index={index}
      href={`#${anchorId}`}
      aria-current={active ? 'location' : undefined}
      className={clsxm(
        styles({
          status: active ? 'active' : undefined,
        }),
      )}
      style={useMemo(
        () => ({
          paddingLeft:
            depth >= rootDepth ? `${renderDepth * 0.6 + 0.5}rem` : '0.5rem',
        }),
        [depth, renderDepth, rootDepth],
      )}
      data-depth={depth}
      onClick={useCallback(
        (e: MouseEvent) => {
          e.preventDefault()

          onClick?.(index, $heading, anchorId)
        },
        [onClick, index, $heading, anchorId],
      )}
      title={title}
    >
      <span className="cursor-pointer">{title}</span>
    </a>
  )
})

TocItem.displayName = 'TocItem'
