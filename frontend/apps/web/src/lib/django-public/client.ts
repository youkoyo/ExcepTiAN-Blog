// 将公开 GET 限定在部署者配置的 Django 服务，不接收浏览器传入的请求目标。
import 'server-only'

import {
  DjangoPublicError,
  invalidDjangoResponse,
  publicAuthorId,
  publicSlug,
} from './wire'

export { DjangoPublicError, invalidDjangoResponse, publicSlug } from './wire'

const requestTimeoutMs = 5000
const publicCacheSeconds = 60
const djangoDefaultOrigin = 'http://127.0.0.1:8000'
const contentPath = '/contents/'
const authorPath = '/authors/'

type PublicPath =
  | '/site'
  | '/contents'
  | '/tags'
  | '/assistant/identity'
  | `/contents/${string}`
  | `/authors/${string}`

function configuredOrigin(name: string, fallback: string): string {
  try {
    const url = new URL(process.env[name] || fallback)
    if (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
    ) {
      return url.origin
    }
  } catch {
    // 只返回配置名称，不把地址中可能误填的凭据带回页面。
  }
  throw new DjangoPublicError(
    502,
    `${name} 必须配置为完整的 HTTP(S) 站点地址。`,
  )
}

export function publicSiteOrigin(): string {
  return configuredOrigin('SITE_ORIGIN', 'http://localhost:2323')
}

export async function getPublicJson(
  path: PublicPath,
  params?: URLSearchParams,
): Promise<unknown> {
  if (
    path !== '/site' &&
    path !== '/contents' &&
    path !== '/tags' &&
    path !== '/assistant/identity' &&
    (!path.startsWith(authorPath) ||
      !publicAuthorId.test(path.slice(authorPath.length))) &&
    (!path.startsWith(contentPath) ||
      !publicSlug.test(path.slice(contentPath.length)))
  ) {
    throw new DjangoPublicError(404, '找不到该公开内容。')
  }
  const url = new URL(
    `/api/v1${path}`,
    configuredOrigin('DJANGO_INTERNAL_ORIGIN', djangoDefaultOrigin),
  )
  if (params) url.search = params.toString()
  const signal = AbortSignal.timeout(requestTimeoutMs)
  // 内容和标签共享同一时效，避免标签改名后列表中的筛选项与正文显示不同。
  const cacheOptions =
    path === '/site' && !params?.has('locale')
      ? { next: { revalidate: publicCacheSeconds } }
      : { cache: 'no-store' as const }
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      signal,
      ...cacheOptions,
    })
    if (response.status === 404) {
      throw new DjangoPublicError(404, '找不到该公开内容。')
    }
    if (!response.ok) {
      throw new DjangoPublicError(502, '暂时无法读取站点数据。')
    }
    if (
      !/^application\/json(?:;|$)/i.test(
        response.headers.get('content-type') ?? '',
      )
    ) {
      throw invalidDjangoResponse()
    }
    return await response.json()
  } catch (error) {
    if (error instanceof DjangoPublicError) throw error
    if (signal.aborted) {
      throw new DjangoPublicError(504, '读取站点数据超时。', error)
    }
    if (error instanceof SyntaxError) throw invalidDjangoResponse()
    throw new DjangoPublicError(502, '暂时无法连接站点。', error)
  }
}
