// Use the same cache entry for login, logout and header session state.
import { type QueryClient, queryOptions } from '@tanstack/react-query'

import { fetchSession, type SessionUser } from './browser-auth'

const sessionKey = ['auth', 'browser-session'] as const

async function clearPreviousAccount(
  client: QueryClient,
  user: SessionUser | null,
) {
  const previous = client.getQueryData<SessionUser | null>(sessionKey)
  if (previous?.email !== user?.email) {
    // 状态因另一个标签页登录或退出而改变时，也要清理旧账号的私有查询。
    await client.cancelQueries({ queryKey: ['private'] })
    client.removeQueries({ queryKey: ['private'] })
  }
}

export const sessionQuery = queryOptions({
  queryKey: sessionKey,
  queryFn: async ({ signal, client }) => {
    const user = await fetchSession(signal)
    signal.throwIfAborted()
    await clearPreviousAccount(client, user)
    return user
  },
  retry: false,
  staleTime: 0,
  refetchOnWindowFocus: true,
  // Shiro 默认持久化查询；邮箱和账号会话只保留在内存里。
  meta: { persist: false },
})

export async function updateCachedSession(
  client: QueryClient,
  user: SessionUser | null,
) {
  // Stop an earlier read from restoring stale authentication after the write.
  await client.cancelQueries({ queryKey: sessionQuery.queryKey })
  await clearPreviousAccount(client, user)
  client.setQueryData(sessionQuery.queryKey, user)
}
