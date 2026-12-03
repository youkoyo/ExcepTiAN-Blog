'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { heartbeatInterval, pingSite, siteStatusKey } from './api'

const browserKey = 'blog-presence-browser'
let browserId: string | undefined

function getBrowserId() {
  try {
    // Read the shared value before each heartbeat so tabs converge on the same ID.
    browserId = localStorage.getItem(browserKey) ?? crypto.randomUUID()
    localStorage.setItem(browserKey, browserId)
  } catch {
    browserId ??= crypto.randomUUID()
  }
  return browserId
}

/** Count active readers across all public pages, including when they leave the homepage. */
export function PresenceHeartbeat() {
  const client = useQueryClient()
  useEffect(() => {
    const controller = new AbortController()
    let pending = false
    let lastPing = 0
    async function heartbeat() {
      if (
        document.visibilityState !== 'visible' ||
        pending ||
        Date.now() - lastPing < 15_000
      )
        return
      pending = true
      try {
        const snapshot = await pingSite(getBrowserId(), controller.signal)
        if (!controller.signal.aborted) {
          lastPing = Date.now()
          client.setQueryData(siteStatusKey, snapshot)
        }
      } catch {
        // An offline reader can still use the site and will retry at the next heartbeat.
      } finally {
        pending = false
      }
    }
    void heartbeat()
    const timer = window.setInterval(heartbeat, heartbeatInterval)
    document.addEventListener('visibilitychange', heartbeat)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', heartbeat)
    }
  }, [client])
  return null
}
