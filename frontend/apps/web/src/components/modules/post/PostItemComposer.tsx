'use client'

import 'jotai'

import type { FC } from 'react'
import { useEffect, useRef } from 'react'

import { BottomToUpTransitionView } from '~/components/ui/transition'
import { isClientSide } from '~/lib/env'

import { usePostViewMode } from './atom'
import { PostCompactItem, type PostItemProps, PostLooseItem } from './PostItem'

declare global {
  export interface Window {
    __POST_LIST_ANIMATED__: boolean
  }
}

export const PostItemComposer: FC<
  PostItemProps & {
    index: number
  }
> = ({ index, ...props }) => {
  const storedViewMode = usePostViewMode()
  const archiveRow = 'entry' in props
  const doAnimatedRef = useRef(
    'window' in globalThis ? window.__POST_LIST_ANIMATED__ : false,
  )

  useEffect(() => {
    if (!isClientSide) return

    window.__POST_LIST_ANIMATED__ = false
  }, [])

  const Item =
    archiveRow || storedViewMode === 'loose' ? (
      <PostLooseItem {...props} />
    ) : (
      <PostCompactItem {...props} />
    )

  const shouldAnimate = archiveRow ? index < 6 : doAnimatedRef.current
  if (!shouldAnimate) return archiveRow ? <li>{Item}</li> : Item
  return (
    <BottomToUpTransitionView
      lcpOptimization
      as="li"
      delay={index * (archiveRow ? 60 : 100)}
      className="motion-reduce:opacity-100! motion-reduce:transform-none!"
    >
      {Item}
    </BottomToUpTransitionView>
  )
}
