'use client'

import type { Blog, WithContext } from 'schema-dts'

import { useAggregationSelector } from '~/providers/root/aggregation-data-provider'

function serializeStructuredData(value: unknown) {
  // A title can contain HTML delimiters even though structured data is JSON.
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

export default function Home() {
  const config = useAggregationSelector((state) => ({
    user: state.user,
    seo: state.seo,
    url: state.url,
  }))
  if (!config) return null

  const ldJson: WithContext<Blog> = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: config?.seo.title,
    url: config?.url.webUrl,
    description: config?.seo.description,
    author: {
      '@type': 'Person',
      name: config?.user.name,
      url: config?.url.webUrl,
    },
    publisher: {
      '@type': 'Person',
      name: config?.user.name,
      url: config?.url.webUrl,
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': config?.url.webUrl,
    },
    keywords: config?.seo.keywords,
  }
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: serializeStructuredData(ldJson),
      }}
    />
  )
}
