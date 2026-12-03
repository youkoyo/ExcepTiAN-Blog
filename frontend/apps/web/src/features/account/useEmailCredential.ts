'use client'

import { useEffect, useState } from 'react'

/** 当前邮件用 URL fragment 保存一次性凭据，浏览器不将 fragment 发送给服务端。 */
export function useEmailCredential() {
  const [credential, setCredential] = useState<string | null>()
  useEffect(() => {
    function readCredential() {
      const url = new URL(window.location.href)
      const fragment = new URLSearchParams(url.hash.slice(1))
      const legacyKey = url.searchParams.get('key')
      const key = fragment.get('key') ?? legacyKey
      if (legacyKey !== null && key !== null) {
        // 兼容旧邮件链接，读取后立即把 query 中的凭据移到 fragment。
        url.searchParams.delete('key')
        fragment.set('key', key)
        window.history.replaceState(
          window.history.state,
          '',
          `${url.pathname}${url.search}#${fragment}`,
        )
      }
      setCredential(key)
    }
    readCredential()
    window.addEventListener('hashchange', readCredential)
    return () => window.removeEventListener('hashchange', readCredential)
  }, [])
  return credential
}
