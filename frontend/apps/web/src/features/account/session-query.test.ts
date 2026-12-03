// Verify a sign-in in another tab cannot leave the previous reader's private query data cached.
import { QueryClient } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'

import { fetchSession } from './browser-auth'
import { sessionQuery, updateCachedSession } from './session-query'

vi.mock('./browser-auth', () => ({ fetchSession: vi.fn() }))

it('clears the previous account on a background session refresh or explicit sign-out', async () => {
  const client = new QueryClient()
  const first = {
    email: 'first@example.test',
    canAccessAdmin: false,
    canManageAgent: false,
  }
  const second = {
    email: 'second@example.test',
    canAccessAdmin: false,
    canManageAgent: false,
  }
  const previousKey = ['private', first.email, 'profile']
  const nextKey = ['private', second.email, 'profile']
  const publicKey = ['posts']

  await updateCachedSession(client, first)
  client.setQueryData(previousKey, { bio: 'Private first profile' })
  client.setQueryData(publicKey, ['Public post'])
  vi.mocked(fetchSession).mockResolvedValueOnce(second)

  await expect(client.fetchQuery(sessionQuery)).resolves.toEqual(second)
  expect(client.getQueryData(previousKey)).toBeUndefined()
  expect(client.getQueryData(publicKey)).toEqual(['Public post'])

  client.setQueryData(nextKey, { bio: 'Private second profile' })
  await updateCachedSession(client, null)
  expect(client.getQueryData(nextKey)).toBeUndefined()
  expect(client.getQueryData(sessionQuery.queryKey)).toBeNull()
})
