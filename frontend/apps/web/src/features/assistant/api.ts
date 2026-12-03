import {
  HttpError,
  isRecord,
  readJsonResponse,
  requestJson,
  requestSameOrigin,
} from '~/lib/django-browser'

import { externalSourceUrl, siteSourcePath } from './source-url'
import { readSse } from './sse'
import type {
  ActionProposal,
  ActionResult,
  AgentIssue,
  AgentProgressStep,
  AgentSource,
  AgentTurn,
} from './types'
import { actionOperations, actionStatuses, progressSteps } from './types'

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/
export const isAgentUuid = (value: unknown): value is string =>
  typeof value === 'string' && uuid.test(value)
const integer = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const nullableText = (value: unknown): value is string | null =>
  value === null || typeof value === 'string'

export type AgentEvent =
  | { type: 'delta'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'progress'; step: AgentProgressStep }
  | { type: 'sources'; sources: AgentSource[] }
  | { type: 'proposal'; proposal: ActionProposal }
  | { type: 'done'; html?: string }
  | { type: 'error' }

/** Check live and restored citations before the UI gives them a clickable destination. */
export function readSources(value: unknown): AgentSource[] {
  if (!Array.isArray(value)) throw new Error('Invalid agent sources')
  return value.filter(
    (source): source is AgentSource =>
      isRecord(source) &&
      typeof source.title === 'string' &&
      typeof source.url === 'string' &&
      (siteSourcePath(source.url) || externalSourceUrl(source.url) !== null) &&
      typeof source.summary === 'string' &&
      typeof source.reason === 'string',
  )
}

function readProposal(value: unknown): ActionProposal {
  if (!isRecord(value)) throw new Error('Invalid proposal')
  const {
    id,
    operation,
    title,
    previous_title,
    preview,
    target_id,
    expires_at,
  } = value
  const recognized = actionOperations.find((action) => action === operation)
  if (
    !isAgentUuid(id) ||
    !recognized ||
    typeof title !== 'string' ||
    !nullableText(previous_title) ||
    !nullableText(preview) ||
    (target_id !== null && !integer(target_id)) ||
    typeof expires_at !== 'string' ||
    !Number.isFinite(Date.parse(expires_at))
  )
    throw new Error('Invalid proposal')
  return {
    id,
    operation: recognized,
    title,
    previousTitle: previous_title,
    preview,
    targetId: target_id,
    expiresAt: expires_at,
  }
}

export function readAgentEvent(
  name: string,
  raw: string,
): AgentEvent | undefined {
  if (
    ![
      'delta',
      'reasoning',
      'progress',
      'sources',
      'action_proposal',
      'done',
      'error',
    ].includes(name)
  )
    return
  const data: unknown = JSON.parse(raw)
  if (name === 'sources') return { type: 'sources', sources: readSources(data) }
  if (name === 'action_proposal')
    return { type: 'proposal', proposal: readProposal(data) }
  if (!isRecord(data)) throw new Error('Invalid agent event')
  if (name === 'progress') {
    const step = progressSteps.find((known) => known === data.step)
    if (step) return { type: 'progress', step }
    return
  }
  if (name === 'error') return { type: 'error' }
  if (name === 'done' && (data.mode === 'demo' || data.mode === 'deepseek')) {
    return {
      type: 'done',
      html: typeof data.html === 'string' ? data.html : undefined,
    }
  }
  if (
    (name === 'delta' || name === 'reasoning') &&
    typeof data.text === 'string'
  )
    return { type: name, text: data.text }
  throw new Error('Invalid agent event')
}

/** Forward at most two completed turns. Private context requires renewed opt-in. */
export function recentMessages(turns: AgentTurn[], allowPrivate: boolean) {
  return turns
    .filter(
      ({ status, text, allowPrivate: usedPrivate }) =>
        status === 'finished' && text.trim() && (allowPrivate || !usedPrivate),
    )
    .slice(-2)
    .flatMap(({ message, text }) => [
      { role: 'user', content: [...message].slice(0, 600).join('') },
      { role: 'assistant', content: [...text].slice(0, 600).join('') },
    ])
}

export async function* streamAgent(
  message: string,
  allowPrivate: boolean,
  turns: AgentTurn[],
  signal: AbortSignal,
  conversationId?: string,
  thinking = false,
  reader?: { time_zone?: string; weather_city: string; locale: string },
) {
  const response = await requestSameOrigin('/api/v1/assistant/chat', {
    method: 'POST',
    body: {
      message,
      ...reader,
      allow_private: allowPrivate,
      ...(thinking ? { thinking } : {}),
      // A saved conversation uses the server's current history and opt-in checks.
      ...(conversationId
        ? { conversation_id: conversationId }
        : { recent: recentMessages(turns, allowPrivate) }),
    },
    headers: { Accept: 'text/event-stream' },
    // Leave time for the backend's own 25-second limit to emit a terminal message.
    timeout: 32000,
    signal,
  })
  if (!response.ok) await readJsonResponse(response)
  if (
    !response.body ||
    !response.headers.get('content-type')?.startsWith('text/event-stream')
  ) {
    throw new Error('Agent response is not an event stream')
  }
  for await (const frame of readSse(response.body)) {
    const event = readAgentEvent(frame.name, frame.data)
    if (event) yield event
  }
}

export async function confirmAgentAction(
  proposal: ActionProposal,
  signal: AbortSignal,
): Promise<ActionResult> {
  const data = await requestJson(
    `/api/v1/assistant/actions/${proposal.id}/confirm`,
    { method: 'POST', signal },
  )
  if (
    !isRecord(data) ||
    !integer(data.id) ||
    !integer(data.version) ||
    data.operation !== proposal.operation
  ) {
    throw new Error('Invalid confirmation')
  }
  const status = actionStatuses.find((state) => state === data.status)
  if (!status) throw new Error('Invalid confirmation status')
  return {
    id: data.id,
    status,
    operation: proposal.operation,
    version: data.version,
  }
}

export function agentIssue(error: unknown, fallback: AgentIssue): AgentIssue {
  if (!(error instanceof HttpError)) return fallback
  const code = isRecord(error.payload) ? error.payload.code : undefined
  switch (error.status) {
    case 401:
    case 403:
      return 'access'
    case 429:
      return 'quota'
    case 503:
      return code === 'assistant_paused' ? 'paused' : 'unavailable'
    case 409:
      return code === 'conversation_full' ? 'conversationFull' : 'conflict'
    case 410:
      return 'expired'
    case 404:
      return fallback === 'action' ? 'missing' : fallback
    case 400:
      return 'invalid'
    default:
      return fallback
  }
}
