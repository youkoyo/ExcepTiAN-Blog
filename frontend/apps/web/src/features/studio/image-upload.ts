import type { ArticleImageAsset } from '~/lib/article-images'
import { readArticleImageUrl } from '~/lib/article-images'
import { isRecord, requestJson } from '~/lib/django-browser'

export const maxImageBytes = 5 * 1024 * 1024
export const acceptedImageTypes = 'image/jpeg,image/png,image/webp'

/** Use the same CSRF-protected browser client as draft writes. */
export async function uploadStudioImage(
  file: File,
): Promise<ArticleImageAsset> {
  const body = new FormData()
  body.set('file', file)
  const payload = await requestJson('/api/v1/studio/images', {
    method: 'POST',
    body,
    timeout: 30000,
  })
  const asset = isRecord(payload)
    ? readStudioImage(payload.id, payload.url)
    : null
  if (!asset) throw new Error('Invalid image upload response')
  return asset
}

export function readStudioImage(
  id: unknown,
  value: unknown,
): ArticleImageAsset | null {
  const url = readArticleImageUrl(value)
  return typeof id === 'string' && url === `/api/v1/media/${id}`
    ? { id, url }
    : null
}
