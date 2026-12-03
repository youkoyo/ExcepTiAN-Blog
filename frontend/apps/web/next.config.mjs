import { execSync } from 'node:child_process'

import NextBundleAnalyzer from '@next/bundle-analyzer'
import { codeInspectorPlugin } from 'code-inspector-plugin'
import { config } from 'dotenv'
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

process.title = 'Shiro (NextJS)'

const env = config().parsed || {}
const isProd = process.env.NODE_ENV === 'production'
const inspectCode = !isProd && process.env.SHIRO_CODE_INSPECTOR === '1'
// 本地预览由 Next 转发这两份公开文档，部署时可交给站点入口的反向代理。
const djangoOrigin = new URL(
  process.env.DJANGO_INTERNAL_ORIGIN || 'http://127.0.0.1:8000',
).origin

let commitHash = ''
let commitUrl = ''
const repoInfo = getRepoInfo()

if (repoInfo) {
  commitHash = repoInfo.hash
  commitUrl = repoInfo.url
}

/** @type {import('next').NextConfig} */

let nextConfig = {
  env: {
    COMMIT_HASH: commitHash,
    COMMIT_URL: commitUrl,
    BUILD_TIME: new Date().toISOString(),
  },

  reactStrictMode: true,
  devIndicators: false,
  // Django Admin 的表单地址和跳转链接以斜杠结尾。
  skipTrailingSlashRedirect: true,
  productionBrowserSourceMaps: false,
  output: 'standalone',
  assetPrefix: isProd ? env.ASSETPREFIX || undefined : undefined,
  compiler: {
    // reactRemoveProperties: { properties: ['^data-id$', '^data-(\\w+)-id$'] },
  },
  experimental: {
    serverMinification: true,
    webpackBuildWorker: true,
    globalNotFound: true,

    // optimizePackageImports: ['dayjs'],
  },
  images: {
    unoptimized:
      // Squoosh has memory leak issue, but it will remove in next.js 14.3.0
      // !process.env.VERCEL && isProd && eval('!process.env.NEXT_SHARP_PATH'),
      process.env.NODE_ENV !== 'production',
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
    dangerouslyAllowSVG: true,
    contentSecurityPolicy:
      "default-src 'self'; script-src 'none'; sandbox; style-src 'unsafe-inline';",
  },

  async redirects() {
    return [
      {
        // 其他路径继续沿用 Shiro 原有的不带尾斜杠地址。
        source: '/:path((?!admin(?:/|$)).+)/',
        destination: '/:path',
        permanent: true,
      },
      {
        source: '/notes/topics',
        destination: '/notes/series',
        permanent: true,
      },
      {
        source: '/notes/topics/:slug',
        destination: '/notes/series/:slug',
        permanent: true,
      },
      {
        source: '/:locale/notes/topics',
        destination: '/:locale/notes/series',
        permanent: true,
      },
      {
        source: '/:locale/notes/topics/:slug',
        destination: '/:locale/notes/series/:slug',
        permanent: true,
      },
    ]
  },

  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/api/v1/site/:resource(status|weather)',
          destination: `${djangoOrigin}/api/v1/site/:resource`,
        },
        // 后台页面由 Django 渲染，保留同域会话以及 Django 的相对跳转。
        {
          source: '/admin/:path*',
          destination: `${djangoOrigin}/admin/:path*/`,
        },
        {
          source: '/static/:package(admin|unfold|site-cursor)/:path*',
          destination: `${djangoOrigin}/static/:package/:path*`,
        },
        // Keep browser cookies same-origin while Django processes authentication.
        {
          source: '/_allauth/:path*',
          destination: `${djangoOrigin}/_allauth/:path*`,
        },
        // 只转发已接通的用户中心接口，身份仍取自 Django 会话。
        {
          source:
            '/api/v1/me/:resource(profile|preferences|interests|library|recommendations|comment-replies)',
          destination: `${djangoOrigin}/api/v1/me/:resource`,
        },
        {
          source: '/api/v1/me/interests/search',
          destination: `${djangoOrigin}/api/v1/me/interests/search`,
        },
        {
          source: '/api/v1/me/:resource(library|comment-replies)/:id(\\d+)',
          destination: `${djangoOrigin}/api/v1/me/:resource/:id`,
        },
        // 创作工作台使用同一会话，请求由 Django 按已验证账号和归属过滤。
        {
          source: '/api/v1/studio/contents',
          destination: `${djangoOrigin}/api/v1/studio/contents`,
        },
        {
          source: '/api/v1/studio/contents/:id(\\d+)',
          destination: `${djangoOrigin}/api/v1/studio/contents/:id`,
        },
        {
          source: '/api/v1/studio/contents/:id(\\d+)/transitions',
          destination: `${djangoOrigin}/api/v1/studio/contents/:id/transitions`,
        },
        {
          source: '/api/v1/studio/:resource(preview|images)',
          destination: `${djangoOrigin}/api/v1/studio/:resource`,
        },
        {
          source: '/api/v1/authors/:id([a-f0-9-]{36})',
          destination: `${djangoOrigin}/api/v1/authors/:id`,
        },
        {
          source: '/api/v1/contents',
          destination: `${djangoOrigin}/api/v1/contents`,
        },
        {
          source: '/api/v1/media/:id([a-f0-9-]{36})',
          destination: `${djangoOrigin}/api/v1/media/:id`,
        },
        {
          source: '/api/v1/contents/:slug/comments',
          destination: `${djangoOrigin}/api/v1/contents/:slug/comments`,
        },
        {
          source: '/api/v1/comments/:id(\\d+)',
          destination: `${djangoOrigin}/api/v1/comments/:id`,
        },
        {
          source: '/api/v1/assistant/chat',
          destination: `${djangoOrigin}/api/v1/assistant/chat`,
        },
        {
          source: '/api/v1/assistant/usage',
          destination: `${djangoOrigin}/api/v1/assistant/usage`,
        },
        {
          source: '/api/v1/assistant/conversations',
          destination: `${djangoOrigin}/api/v1/assistant/conversations`,
        },
        {
          source: '/api/v1/assistant/conversations/:id([a-f0-9-]{36})',
          destination: `${djangoOrigin}/api/v1/assistant/conversations/:id`,
        },
        {
          source: '/api/v1/assistant/actions/:id([a-f0-9-]{36})/confirm',
          destination: `${djangoOrigin}/api/v1/assistant/actions/:id/confirm`,
        },
        { source: '/rss.xml', destination: `${djangoOrigin}/rss.xml` },
        { source: '/sitemap.xml', destination: `${djangoOrigin}/sitemap.xml` },
      ],
    }
  },
  async headers() {
    return [
      {
        source: '/:locale(zh|en|ja)?/auth/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/:locale(zh|en|ja)?/studio/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      },
      {
        source: '/:locale(zh|en|ja)?/app/:page(settings|library|assistant)?',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ]
  },
  turbopack: {
    // Debug instrumentation can append DOM attributes to React fragments.
    rules: inspectCode
      ? codeInspectorPlugin({ bundler: 'turbopack', hotKeys: ['altKey'] })
      : {},
  },

  webpack: (config) => {
    config.externals.push({
      'utf-8-validate': 'commonjs utf-8-validate',
      bufferutil: 'commonjs bufferutil',
    })

    if (inspectCode) {
      config.plugins.push(
        codeInspectorPlugin({ bundler: 'webpack', hotKeys: ['altKey'] }),
      )
    }

    config.module.rules.push({
      test: /\.svg$/i,
      type: 'asset/source',
    })

    return config
  },
}

// if (env.SENTRY === 'true' && isProd) {
//   // @ts-expect-error
//   nextConfig = withSentryConfig(
//     nextConfig,
//     {
//       // For all available options, see:
//       // https://github.com/getsentry/sentry-webpack-plugin#options
//
//       // Suppresses source map uploading logs during build
//       silent: true,
//
//       org: 'inneis-site',
//       project: 'Shiro',
//     },
//     {
//       // For all available options, see:
//       // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/
//
//       // Upload a larger set of source maps for prettier stack traces (increases build time)
//       widenClientFileUpload: true,
//
//       // Transpiles SDK to be compatible with IE11 (increases bundle size)
//       transpileClientSDK: true,
//
//       // Routes browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers (increases server load)
//       tunnelRoute: '/monitoring',
//
//       // Hides source maps from generated client bundles
//       hideSourceMaps: true,
//
//       // Automatically tree-shake Sentry logger statements to reduce bundle size
//       disableLogger: true,
//     },
//   )
// }

if (process.env.ANALYZE === 'true') {
  nextConfig = NextBundleAnalyzer({
    enabled: true,
  })(nextConfig)
}

export default withNextIntl(nextConfig)

function getRepoInfo() {
  if (process.env.VERCEL) {
    const { VERCEL_GIT_PROVIDER, VERCEL_GIT_REPO_SLUG, VERCEL_GIT_REPO_OWNER } =
      process.env

    switch (VERCEL_GIT_PROVIDER) {
      case 'github': {
        return {
          hash: process.env.VERCEL_GIT_COMMIT_SHA,
          url: `https://github.com/${VERCEL_GIT_REPO_OWNER}/${VERCEL_GIT_REPO_SLUG}/commit/${process.env.VERCEL_GIT_COMMIT_SHA}`,
        }
      }
    }
  } else {
    return getRepoInfoFromGit()
  }
}

function getRepoInfoFromGit() {
  try {
    // 获取最新的 commit hash
    // 获取当前分支名称
    const currentBranch = execSync('git rev-parse --abbrev-ref HEAD')
      .toString()
      .trim()
    // 获取当前分支跟踪的远程仓库名称
    const remoteName = execSync(`git config branch.${currentBranch}.remote`)
      .toString()
      .trim()
    // 获取当前分支跟踪的远程仓库的 URL
    let remoteUrl = execSync(`git remote get-url ${remoteName}`)
      .toString()
      .trim()

    // 获取最新的 commit hash
    const hash = execSync('git rev-parse HEAD').toString().trim()
    // 转换 git@ 格式的 URL 为 https:// 格式
    if (remoteUrl.startsWith('git@')) {
      remoteUrl = remoteUrl
        .replace(':', '/')
        .replace('git@', 'https://')
        .replace('.git', '')
    } else if (remoteUrl.endsWith('.git')) {
      // 对于以 .git 结尾的 https URL，移除 .git
      remoteUrl = remoteUrl.slice(0, -4)
    }

    // 根据不同的 Git 托管服务自定义 URL 生成规则
    let webUrl
    if (remoteUrl.includes('github.com')) {
      webUrl = `${remoteUrl}/commit/${hash}`
    } else if (remoteUrl.includes('gitlab.com')) {
      webUrl = `${remoteUrl}/-/commit/${hash}`
    } else if (remoteUrl.includes('bitbucket.org')) {
      webUrl = `${remoteUrl}/commits/${hash}`
    } else {
      // 对于未知的托管服务，可以返回 null 或一个默认格式
      webUrl = `${remoteUrl}/commits/${hash}`
    }

    return { hash, url: webUrl }
  } catch (error) {
    console.error('Error fetching repo info:', error?.stderr?.toString())
    return null
  }
}
