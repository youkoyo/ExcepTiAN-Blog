const externalScheme = /^https?:\/\/[^/\\]/i
const sitePath = /^\/(?:blog|projects)\/[\w-]{1,90}$/

export function siteSourcePath(value: string): boolean {
  return sitePath.test(value)
}

/** Parse the absolute citation destination for display without fetching or rewriting it. */
export function externalSourceUrl(value: string): URL | null {
  if (!externalScheme.test(value) || value !== value.trim()) return null
  try {
    const url = new URL(value)
    // Exclude user info so a citation cannot disguise its destination with an @ sign.
    if (url.username || url.password) return null
    return url
  } catch {
    return null
  }
}
