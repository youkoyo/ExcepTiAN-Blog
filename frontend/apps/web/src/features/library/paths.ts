// Paths shared by the reader's settings menu, pagination and sign-in return.
export const LIBRARY_PATH = '/app/library'
export const ARTICLE_LIBRARY_ID = 'article-library'

export const libraryViews = ['bookmarks', 'reading'] as const
export type LibraryView = (typeof libraryViews)[number]
export type LibraryFilters = { view: LibraryView; page: number }

export function readLibraryFilters(
  query: Record<string, string | string[] | undefined>,
): LibraryFilters {
  const numeric =
    typeof query.page === 'string' && /^[1-9]\d*$/.test(query.page)
      ? Number(query.page)
      : 1
  return {
    view: query.view === 'reading' ? 'reading' : 'bookmarks',
    page: Number.isSafeInteger(numeric) ? numeric : 1,
  }
}

export function libraryHref(view: LibraryView, page = 1) {
  const query = new URLSearchParams()
  if (view !== 'bookmarks') query.set('view', view)
  if (page > 1) query.set('page', String(page))
  return query.size ? `${LIBRARY_PATH}?${query}` : LIBRARY_PATH
}

export function libraryReturnPath(value: unknown) {
  if (typeof value !== 'string') return
  if (
    /^\/app\/library(?:\?(?:view=reading(?:&page=[1-9]\d*)?|page=[1-9]\d*))?$/.test(
      value,
    )
  )
    return value
  if (/^\/blog\/[\w-]{1,90}#article-library$/.test(value)) return value
}
