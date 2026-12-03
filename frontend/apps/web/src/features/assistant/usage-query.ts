import { queryOptions } from '@tanstack/react-query'

import { isRecord, requestJson } from '~/lib/django-browser'

const usagePath = '/api/v1/assistant/usage'
const isoDate = /^\d{4}-\d{2}-\d{2}$/
const currencyDecimal = /^\d+(?:\.\d{1,8})?$/

export const agentUsageKey = (email: string) =>
  ['private', email, 'agent-usage'] as const

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isCurrency(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === 'string' &&
      currencyDecimal.test(value) &&
      Number.isFinite(Number(value)))
  )
}

/** Parse the account snapshot before display. Decimal amounts arrive as strings. */
function readAgentUsage(payload: unknown) {
  if (!isRecord(payload)) throw new Error('Invalid Agent usage')
  const {
    date,
    limit_tokens,
    used_tokens,
    remaining_tokens,
    reserved_tokens,
    reservation_tokens,
    estimated_cost_min_cny,
    estimated_cost_max_cny,
    unpriced_requests,
  } = payload
  if (
    typeof date !== 'string' ||
    !isoDate.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    !isCount(limit_tokens) ||
    !isCount(used_tokens) ||
    !isCount(remaining_tokens) ||
    !isCount(reserved_tokens) ||
    !isCount(reservation_tokens) ||
    !isCount(unpriced_requests) ||
    !isCurrency(estimated_cost_min_cny) ||
    !isCurrency(estimated_cost_max_cny)
  ) {
    throw new Error('Invalid Agent usage')
  }

  return {
    date,
    limitTokens: limit_tokens,
    usedTokens: used_tokens,
    remainingTokens: remaining_tokens,
    activeReservation: reserved_tokens,
    tokensPerRequest: reservation_tokens,
    costMin: estimated_cost_min_cny,
    costMax: estimated_cost_max_cny,
    unpricedRequests: unpriced_requests,
  }
}

export type AgentUsage = ReturnType<typeof readAgentUsage>

export const agentUsageQuery = (email: string) =>
  queryOptions({
    queryKey: agentUsageKey(email),
    queryFn: async ({ signal }) =>
      readAgentUsage(await requestJson(usagePath, { signal })),
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
    meta: { persist: false },
  })
