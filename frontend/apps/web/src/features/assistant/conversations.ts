import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'

import { isRecord, requestJson } from '~/lib/django-browser'

import { isAgentUuid, readSources } from './api'
import type { AgentTurn } from './types'

const conversationsPath = '/api/v1/assistant/conversations'

export const agentConversationListKey = (email: string) =>
  ['private', email, 'agent-conversations'] as const

export const agentConversationKey = (email: string, id: string) =>
  ['private', email, 'agent-conversation', id] as const

function readSummary(payload: unknown) {
  if (
    !isRecord(payload) ||
    !isAgentUuid(payload.id) ||
    typeof payload.title !== 'string' ||
    typeof payload.updated_at !== 'string' ||
    !Number.isFinite(Date.parse(payload.updated_at))
  ) {
    throw new Error('Invalid conversation summary')
  }
  return { id: payload.id, title: payload.title, updatedAt: payload.updated_at }
}

export type AgentConversationSummary = ReturnType<typeof readSummary>

function readTurn(payload: unknown): AgentTurn {
  if (!isRecord(payload)) throw new Error('Invalid Agent turn')
  const { id, message, text, allow_private, status, html, sources } = payload
  if (
    !isAgentUuid(id) ||
    typeof message !== 'string' ||
    typeof text !== 'string' ||
    typeof allow_private !== 'boolean' ||
    (status !== 'finished' && status !== 'failed' && status !== 'stopped') ||
    (html != null && typeof html !== 'string')
  ) {
    throw new Error('Invalid Agent turn')
  }
  return {
    id,
    message,
    text,
    status,
    allowPrivate: allow_private,
    html: typeof html === 'string' ? html : undefined,
    sources: readSources(sources),
    // History restores messages only. A write still needs a fresh live proposal.
    proposals: [],
  }
}

/** Both queries have the account prefix cleared by the shared session change handler. */
export const agentConversationsQuery = (email: string) =>
  infiniteQueryOptions({
    queryKey: agentConversationListKey(email),
    queryFn: async ({ pageParam, signal }) => {
      const path = pageParam
        ? (`${conversationsPath}?${new URLSearchParams({ cursor: pageParam })}` as const)
        : conversationsPath
      const data = await requestJson(path, { signal })
      if (
        !isRecord(data) ||
        !Array.isArray(data.results) ||
        (data.next_cursor !== null && typeof data.next_cursor !== 'string')
      ) {
        throw new Error('Invalid Agent conversation list')
      }
      return {
        results: data.results.map(readSummary),
        cursor: data.next_cursor,
      }
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.cursor,
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
    meta: { persist: false },
  })

export const agentConversationQuery = (email: string, id: string) =>
  queryOptions({
    queryKey: agentConversationKey(email, id),
    queryFn: async ({ signal }) => {
      const data = await requestJson(`${conversationsPath}/${id}`, { signal })
      if (!isRecord(data) || !Array.isArray(data.turns))
        throw new Error('Invalid Agent conversation')
      return { ...readSummary(data), turns: data.turns.map(readTurn) }
    },
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  })

export async function deleteAgentConversation(id: string) {
  await requestJson(`${conversationsPath}/${id}`, { method: 'DELETE' })
}
