'use client'

// Own image loading, placeholders and the desktop and mobile zoom behaviors.

import './ZoomedImage.css'

import clsx from 'clsx'
import { useIsomorphicLayoutEffect } from 'foxact/use-isomorphic-layout-effect'
import type { Zoom } from 'medium-zoom'
import mediumZoom from 'medium-zoom'
import type { AnimationEventHandler, FC, ReactNode } from 'react'
import {
  lazy,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Blurhash } from 'react-blurhash'
import { tv } from 'tailwind-variants'

import { useIsMobile } from '~/atoms/hooks/viewport'
import { LazyLoad } from '~/components/common/Lazyload'
import { useIsUnMounted } from '~/hooks/common/use-is-unmounted'
import { isDev, isServerSide } from '~/lib/env'
import { clsxm } from '~/lib/helper'
import { calculateDimensions } from '~/lib/image'
import { useMarkdownImageRecord } from '~/providers/article/MarkdownImageRecordProvider'

import { Divider } from '../divider'
import { OptimizedImage } from './OptimizedImage'

export { MaterialSymbolsExposure } from './OptimizedImage'

const MobilePhotoView = lazy(() =>
  import('./MobilePhotoView').then((mod) => ({ default: mod.MobilePhotoView })),
)

type TImageProps = {
  src: string
  alt?: string
  title?: string
  accent?: string
}

type BaseImageProps = {
  zoom?: boolean
  placeholder?: ReactNode

  height?: number
  width?: number

  onClick?: () => void
}

export enum ImageLoadStatus {
  Loading = 'loading',
  Loaded = 'loaded',
  Error = 'error',
}

const zoomedImageStatusClassNames = {
  [ImageLoadStatus.Loading]: 'zoomed-image--loading',
  [ImageLoadStatus.Loaded]: 'zoomed-image--loaded',
  [ImageLoadStatus.Error]: 'zoomed-image--error',
} as const

const styles = tv({
  base: 'overflow-hidden text-center inline-flex items-center justify-center duration-200',
  variants: {
    status: {
      loading: 'hidden opacity-0',
      loaded: 'opacity-100 block',
      error: 'hidden opacity-0',
    },
  },
})

let zoomer: Zoom

export const ImageLazy: Component<
  TImageProps &
    BaseImageProps & {
      ref?: React.RefObject<HTMLImageElement | null>
    }
> = ({
  alt,
  src,
  title,
  zoom,
  accent,

  placeholder,
  height,
  width,
  className,
  onClick,

  ref,
}) => {
  const [zoomer_] = useState(() => {
    if (isServerSide) return null!
    if (zoomer) return zoomer
    const zoom = mediumZoom(undefined, {})
    zoomer = zoom
    return zoom
  })

  const imageMeta = useMarkdownImageRecord(src)
  const accentColor = accent || imageMeta?.accent

  const isDarkBackground = useMemo(() => {
    const color = accentColor
    if (!color) return false
    const hex = color.replace('#', '')
    if (hex.length !== 6) return false
    const r = Number.parseInt(hex.slice(0, 2), 16)
    const g = Number.parseInt(hex.slice(2, 4), 16)
    const b = Number.parseInt(hex.slice(4, 6), 16)
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    return luminance < 0.5
  }, [accentColor])

  const figcaption = title || alt
  const [imageLoadStatus, setImageLoadStatus] = useState(
    ImageLoadStatus.Loading,
  )
  const isUnmount = useIsUnMounted()
  const setImageLoadStatusSafe = useCallback(
    (status: ImageLoadStatus) => {
      if (!isUnmount.current) {
        setImageLoadStatus(status)
      }
    },
    [isUnmount],
  )
  const imageRef = useRef<HTMLImageElement>(null)
  useImperativeHandle(ref, () => imageRef.current!)
  const isMobile = useIsMobile()
  useIsomorphicLayoutEffect(() => {
    if (imageLoadStatus !== ImageLoadStatus.Loaded) {
      return
    }
    if (!zoom) {
      return
    }
    const $image = imageRef.current

    if (!$image) return

    if (onClick) return
    // 移动端使用 react-photo-view
    if (isMobile) {
      return
    }

    if ($image) {
      zoomer_.attach($image)

      return () => {
        zoomer_.detach($image)
      }
    }
  }, [zoom, zoomer_, imageLoadStatus, isMobile, onClick])

  const handleOnLoad = useCallback(() => {
    setImageLoadStatusSafe(ImageLoadStatus.Loaded)
  }, [setImageLoadStatusSafe])
  const handleError = useCallback(
    () => setImageLoadStatusSafe(ImageLoadStatus.Error),
    [setImageLoadStatusSafe],
  )
  const handleOnAnimationEnd: AnimationEventHandler<HTMLImageElement> =
    useCallback((e) => {
      if (ImageLoadStatus.Loaded) {
        ;(e.target as HTMLElement).classList.remove(
          zoomedImageStatusClassNames[ImageLoadStatus.Loaded],
        )
      }
    }, [])
  const imageClassName = useMemo(
    () =>
      styles({
        status: imageLoadStatus,
        className: clsx(
          zoomedImageStatusClassNames[ImageLoadStatus.Loaded],
          className,
        ),
      }),
    [className, imageLoadStatus],
  )
  return (
    <figure>
      <span
        className="group/image relative flex justify-center overflow-hidden rounded-xl"
        data-hide-print
      >
        <LazyLoad placeholder={placeholder} offset={30}>
          <span>
            {imageLoadStatus !== ImageLoadStatus.Loaded && placeholder}
          </span>
          {/* <div className="absolute top-0 opacity-30">{placeholder}</div> */}
          {imageLoadStatus === ImageLoadStatus.Error && (
            <div
              className={clsx(
                'absolute inset-x-0 bottom-0 z-[1] flex items-center justify-between gap-3 rounded-b-xl px-4 py-2.5 text-sm backdrop-blur-xs',
                isDarkBackground
                  ? 'bg-black/50 text-white/90'
                  : 'bg-white/70 text-gray-700',
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <i className="i-mingcute-close-line shrink-0 text-base text-red-500" />
                <span className="truncate">加载失败</span>
              </span>
              <a
                href={src}
                target="_blank"
                rel="noreferrer"
                className={clsx(
                  'inline-flex shrink-0 items-center transition-colors',
                  isDarkBackground
                    ? 'text-white/70 hover:text-white'
                    : 'text-gray-500 hover:text-gray-800',
                )}
              >
                原图
                <i className="i-mingcute-arrow-right-line ml-0.5 text-xs" />
              </a>
            </div>
          )}
          {isMobile && zoom ? (
            <MobilePhotoView src={src}>
              <OptimizedImage
                onClick={onClick}
                height={height}
                width={width}
                src={src}
                title={title}
                alt={alt || title || ''}
                ref={imageRef}
                onLoad={handleOnLoad}
                onError={handleError}
                className={imageClassName}
                onAnimationEnd={handleOnAnimationEnd}
              />
            </MobilePhotoView>
          ) : (
            <OptimizedImage
              onClick={onClick}
              height={height}
              width={width}
              src={src}
              title={title}
              alt={alt || title || ''}
              ref={imageRef}
              onLoad={handleOnLoad}
              onError={handleError}
              className={imageClassName}
              onAnimationEnd={handleOnAnimationEnd}
            />
          )}
        </LazyLoad>
      </span>

      <img className="hidden! print:block!" src={src} alt={alt || title} />

      {!!figcaption && (
        <figcaption className="mt-1 flex flex-col items-center justify-center">
          <Divider className="w-[80px] opacity-80" />
          <span>{figcaption}</span>
        </figcaption>
      )}
    </figure>
  )
}

interface FixedImageProps extends TImageProps {
  containerWidth: number

  height?: number
  width?: number

  onClick?: () => void
}
export const FixedZoomedImage: Component<
  FixedImageProps & {
    ref?: React.RefObject<HTMLImageElement | null>
  }
> = ({ ref, ...props }) => {
  const placeholder = useMemo(() => <Placeholder {...props} />, [props])
  return <ImageLazy zoom placeholder={placeholder} {...props} ref={ref} />
}
const Placeholder: FC<
  Pick<
    FixedImageProps,
    'src' | 'containerWidth' | 'height' | 'width' | 'accent'
  >
> = ({
  src,
  containerWidth,
  height: manualHeight,
  width: manualWidth,
  accent,
}) => {
  const imageMeta = useMarkdownImageRecord(src)
  const accentColor = accent || imageMeta?.accent

  const scaledSize = useMemo(() => {
    let nextHeight = manualHeight
    let nextWidth = manualWidth

    if (!nextHeight || !nextWidth) {
      if (!imageMeta) {
        return
      }
      nextHeight = imageMeta.height
      nextWidth = imageMeta.width
    }

    if (containerWidth <= 0) return
    const { height: scaleHeight, width: scaleWidth } = calculateDimensions({
      width: nextWidth,
      height: nextHeight,
      max: {
        width: containerWidth,
        height: Infinity,
      },
    })

    return {
      scaleHeight,
      scaleWidth,
    }
  }, [manualHeight, manualWidth, containerWidth, imageMeta])

  if (!scaledSize) return <NoFixedPlaceholder accent={accentColor} />

  return (
    <span
      className={`image-placeholder relative rounded-xl ${styles.base}`}
      data-width={scaledSize.scaleWidth}
      data-height={scaledSize.scaleHeight}
      data-from-record-height={imageMeta?.height}
      data-from-record-width={imageMeta?.width}
      data-src={src}
      style={{
        height: scaledSize.scaleHeight,
        width: scaledSize.scaleWidth,
        backgroundColor: accentColor,
      }}
    >
      {imageMeta?.blurHash && (
        <Blurhash
          resolutionX={32}
          resolutionY={32}
          punch={1}
          height={scaledSize.scaleHeight}
          width={scaledSize.scaleWidth}
          hash={imageMeta.blurHash}
        />
      )}
    </span>
  )
}

const NoFixedPlaceholder = ({ accent }: { accent?: string }) => (
  <span
    className={clsxm(
      'image-placeholder',
      styles.base,
      'h-[300px] w-full bg-slate-300 dark:bg-slate-700 rounded-xl',
    )}
    style={{
      backgroundColor: accent,
      outline: isDev ? '4px solid red' : undefined,
    }}
  />
)
