import { geolocation, ipAddress } from '@vercel/functions'
import { NextRequest, NextResponse } from 'next/server'
import createIntlMiddleware from 'next-intl/middleware'

import {
  REQUEST_GEO,
  REQUEST_HOST,
  REQUEST_IP,
  REQUEST_LOCALE,
  REQUEST_PATHNAME,
  REQUEST_QUERY,
} from './constants/system'
import { defaultLocale, locales } from './i18n/config'
import { routing } from './i18n/routing'

const intlMiddleware = createIntlMiddleware(routing)

const NEXT_INTL_LOCALE_HEADER = 'X-NEXT-INTL-LOCALE'

// Check if a string looks like a locale code (2-3 lowercase letters)
const localePattern = /^[a-z]{2,3}$/

function isUnsupportedLocale(segment: string): boolean {
  // /app 是用户中心的路径前缀，形状与三字母语言代码相同。
  if (segment === 'app') return false
  return localePattern.test(segment) && !locales.includes(segment as any)
}

function normalizeLocale(input?: string | null): string | undefined {
  if (!input) return undefined
  const locale = input.toLowerCase()
  const base = locale.split('-')[0]
  if (base && locales.includes(base as any)) return base
  return undefined
}

function getLocaleFromPathname(pathname: string): string | undefined {
  const firstSegment = pathname.split('/').find((segment) => segment.length > 0)
  return normalizeLocale(firstSegment)
}

function getLocaleFromRequest(req: NextRequest, pathname: string): string {
  return (
    getLocaleFromPathname(pathname) ||
    normalizeLocale(req.headers.get(NEXT_INTL_LOCALE_HEADER)) ||
    normalizeLocale(req.cookies.get('NEXT_LOCALE')?.value) ||
    (() => {
      const acceptLanguage = req.headers.get('accept-language')
      if (!acceptLanguage) return
      // e.g. "ja,en-US;q=0.9,en;q=0.8"
      const tags = acceptLanguage
        .split(',')
        .map((part) => part.trim().split(';')[0])
        .filter(Boolean)
      for (const tag of tags) {
        const normalized = normalizeLocale(tag)
        if (normalized) return normalized
      }
      return
    })() ||
    defaultLocale
  )
}

const shouldSkipIntl = (pathname: string) => {
  return (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_allauth/') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/_vercel') ||
    pathname.startsWith('/feed') ||
    pathname.startsWith('/sitemap') ||
    pathname.startsWith('/home-og') ||
    pathname === '/robots.txt' ||
    pathname.includes('.')
  )
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl

  // Django 后台拥有自己的页面路由和跳转，不经过 Shiro 的语言与页面导航逻辑。
  if (pathname === '/admin' || pathname.startsWith('/admin/'))
    return NextResponse.next()

  let geo = geolocation(req)
  const { headers } = req
  let ip = ipAddress(req) ?? headers.get('x-real-ip')
  const forwardedFor = headers.get('x-forwarded-for')
  if (!ip && forwardedFor) {
    ip = forwardedFor.split(',').at(0) ?? ''
  }
  const cfGeo = headers.get('cf-ipcountry')
  if (cfGeo && !geo) {
    geo = {
      country: cfGeo,
      city: headers.get('cf-ipcity') ?? '',
      latitude: headers.get('cf-iplatitude') ?? '',
      longitude: headers.get('cf-iplongitude') ?? '',
      region: headers.get('cf-region') ?? '',
    }
  }

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set(REQUEST_PATHNAME, pathname)
  requestHeaders.set(REQUEST_QUERY, search)
  requestHeaders.set(REQUEST_GEO, geo?.country || 'unknown')
  requestHeaders.set(REQUEST_IP, ip || '')
  requestHeaders.set(REQUEST_HOST, headers.get('host') || '')

  const { searchParams } = req.nextUrl

  if (searchParams.has('peek-to')) {
    const peekTo = searchParams.get('peek-to')
    if (peekTo) {
      const clonedUrl = req.nextUrl.clone()
      clonedUrl.pathname = peekTo
      clonedUrl.searchParams.delete('peek-to')
      return NextResponse.redirect(clonedUrl)
    }
  }

  if (!shouldSkipIntl(pathname)) {
    // Check for unsupported locale in path and redirect to default
    const segments = pathname.split('/').filter(Boolean)
    const firstSegment = segments[0]
    if (firstSegment && isUnsupportedLocale(firstSegment)) {
      // Remove the unsupported locale prefix and redirect
      const newPathname = `/${segments.slice(1).join('/')}`
      const clonedUrl = req.nextUrl.clone()
      clonedUrl.pathname = newPathname || '/'
      return NextResponse.redirect(clonedUrl)
    }

    requestHeaders.set(REQUEST_LOCALE, getLocaleFromRequest(req, pathname))
    // 由 next-intl 生成内部重写，避免把它的响应控制头复制到下一次请求。
    return intlMiddleware(new NextRequest(req, { headers: requestHeaders }))
  }

  // Routes that skip next-intl still benefit from having a stable locale header.
  requestHeaders.set(REQUEST_LOCALE, getLocaleFromRequest(req, pathname))

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|sw.js).*)',
  ],
}
