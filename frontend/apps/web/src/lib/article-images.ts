// Match the guarded Django media URL at both the API and Markdown boundaries.
const imageIdPattern = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
export const articleImagePathPattern = `/api/v1/media/${imageIdPattern}`
const imagePath = new RegExp(`^${articleImagePathPattern}$`)

export function readArticleImageUrl(value: unknown): string | undefined {
  return typeof value === 'string' && imagePath.test(value) ? value : undefined
}

export type ArticleImageAsset = { id: string; url: string }

/** The image label is serialized as CommonMark text, never markup. */
export function articleImageMarkdown(src: string, alt: string) {
  return `![${alt.replaceAll(/[\\[\]]/g, '\\$&')}](${src})`
}
