import type { ArticleImageAsset } from '~/lib/article-images'
import { isRecord, requestJson } from '~/lib/django-browser'

import { readStudioImage } from './image-upload'
import type {
  EditDraftInput,
  MarkdownInput,
  NewDraftInput,
  Preview,
  Tag,
  TransitionInput,
} from './schema'
import { readStudioEntry } from './studio-list'

// Lengths match the Django DraftInput and MarkdownInput serializers.
export const draftLimits = {
  title: 140,
  summary: 300,
  markdown: 24000,
  url: 400,
  tags: 8,
}

/** Match Django's Unicode-character count while keeping short input cheap. */
export function exceedsMarkdownLimit(markdown: string) {
  return (
    markdown.length > draftLimits.markdown &&
    [...markdown].length > draftLimits.markdown
  )
}

/** Preview and save use the same Django Markdown renderer and CSRF-aware client. */
export async function previewDraft(
  markdown: string,
  signal: AbortSignal,
): Promise<Preview['html']> {
  const body: MarkdownInput = { markdown }
  const payload = await requestJson('/api/v1/studio/preview', {
    method: 'POST',
    body: { ...body },
    signal,
  })
  if (!isRecord(payload) || typeof payload.html !== 'string')
    throw new Error('Invalid draft preview')
  return payload.html
}

/** 确认实际保存状态，避免在服务端未接通投稿时误报成功。 */
export async function createStudioContent(draft: NewDraftInput) {
  const payload = await requestJson('/api/v1/studio/contents', {
    method: 'POST',
    body: { ...draft },
  })
  if (
    !isRecord(payload) ||
    typeof payload.id !== 'number' ||
    !Number.isSafeInteger(payload.id) ||
    payload.id < 1 ||
    !matchesSaveStatus(payload.status, draft.submit_for_review)
  )
    throw new Error('Invalid saved draft')
  return payload.status
}

/** A submit can publish immediately or queue for review under the live site setting. */
function matchesSaveStatus(
  status: unknown,
  submit = false,
): status is 'draft' | 'pending' | 'published' {
  return submit
    ? status === 'pending' || status === 'published'
    : status === 'draft'
}

export type DraftFields = Omit<NewDraftInput, 'kind' | 'submit_for_review'>

export type StudioDraftDetail = ReturnType<typeof readStudioEntry> & {
  version: number
  reviewNote: string
  markdown: string
  demoUrl: string
  sourceUrl: string
  tags: Tag[]
  cover: ArticleImageAsset | null
}

export const studioDraftKey = (email: string, id: number) =>
  ['private', email, 'studio-detail', id] as const

function draftPath(id: number): `/api/v1/studio/contents/${number}` {
  return `/api/v1/studio/contents/${id}`
}

function readDraftDetail(value: unknown): StudioDraftDetail {
  const entry = readStudioEntry(value)
  if (
    !isRecord(value) ||
    typeof value.version !== 'number' ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1
  ) {
    throw new Error('Invalid studio draft detail')
  }
  const { revision } = value
  if (
    !isRecord(revision) ||
    typeof revision.markdown !== 'string' ||
    !Array.isArray(revision.tags)
  ) {
    throw new Error('Invalid studio draft revision')
  }
  const tags = revision.tags.map((tag: unknown): Tag => {
    if (
      !isRecord(tag) ||
      typeof tag.id !== 'number' ||
      typeof tag.name !== 'string' ||
      typeof tag.slug !== 'string'
    )
      throw new Error('Invalid draft tag')
    return { id: tag.id, name: tag.name, slug: tag.slug }
  })
  return {
    ...entry,
    version: value.version,
    reviewNote: typeof value.review_note === 'string' ? value.review_note : '',
    markdown: revision.markdown,
    cover: readStudioImage(revision.cover_image_id, revision.cover_url),
    demoUrl: typeof revision.demo_url === 'string' ? revision.demo_url : '',
    sourceUrl:
      typeof revision.source_url === 'string' ? revision.source_url : '',
    tags,
  }
}

/** Draft reads and mutations are scoped to the verified author by Django. */
export async function fetchStudioDraft(id: number, signal: AbortSignal) {
  return readDraftDetail(await requestJson(draftPath(id), { signal }))
}

export async function saveStudioRevision(id: number, patch: EditDraftInput) {
  const updated = readDraftDetail(
    await requestJson(draftPath(id), { method: 'PATCH', body: { ...patch } }),
  )
  if (!matchesSaveStatus(updated.status, patch.submit_for_review))
    throw new Error('Unexpected revision status')
  return updated
}

export async function transitionStudioDraft(
  id: number,
  transition: TransitionInput,
) {
  return readDraftDetail(
    await requestJson(`${draftPath(id)}/transitions`, {
      method: 'POST',
      body: { ...transition },
    }),
  )
}

export async function deleteStudioDraft(
  id: number,
  version: number,
): Promise<void> {
  await requestJson(`${draftPath(id)}?version=${version}`, { method: 'DELETE' })
}
