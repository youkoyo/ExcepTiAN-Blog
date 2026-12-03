// Runtime data decoded from Django's chat stream and confirmation endpoint.
export const ASSISTANT_PATH = '/app/assistant'
export const MESSAGE_LIMIT = 1200

export type AgentIssue =
  | 'access'
  | 'paused'
  | 'unavailable'
  | 'quota'
  | 'invalid'
  | 'stream'
  | 'conflict'
  | 'conversationFull'
  | 'expired'
  | 'missing'
  | 'action'

export type AgentSource = {
  title: string
  url: string
  summary: string
  reason: string
}

export const actionOperations = [
  'create',
  'edit',
  'submit',
  'archive',
  'delete',
  'schedule',
] as const
export const actionStatuses = [
  'draft',
  'pending',
  'published',
  'archived',
  'deleted',
  'configured',
] as const

export type ActionProposal = {
  id: string
  operation: (typeof actionOperations)[number]
  title: string
  previousTitle: string | null
  preview: string | null
  targetId: number | null
  expiresAt: string
}

export type ActionResult = {
  id: number
  status: (typeof actionStatuses)[number]
  operation: ActionProposal['operation']
  version: number
}

export const progressSteps = [
  'webSearch',
  'clock',
  'weather',
  'count',
  'model',
  'search',
  'readPublic',
  'readPrivate',
  'recommend',
  'fetch',
  'proposal',
  'answer',
] as const

export type AgentProgressStep = (typeof progressSteps)[number]

export type AgentTurn = {
  id: string
  message: string
  allowPrivate: boolean
  text: string
  reasoning?: string
  progress?: AgentProgressStep[]
  html?: string
  sources: AgentSource[]
  proposals: ActionProposal[]
  status: 'streaming' | 'finished' | 'stopped' | 'failed'
  issue?: AgentIssue
}
