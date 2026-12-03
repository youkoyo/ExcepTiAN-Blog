/** Durable article links for replies, including comments on older pages. */
export const commentAnchor = (id: number) => `article-comment-${id}`

export const commentHref = (slug: string, id: number) =>
  `/blog/${encodeURIComponent(slug)}?comment=${id}#${commentAnchor(id)}`

export function readFocusedComment(value: string | null) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}
