/** 账号菜单、登录回跳和列表筛选共用工作台入口。 */
export const STUDIO_PATH = '/studio'
export const STUDIO_NEW_PATH = '/studio/new'

export function studioEditPath(id: number): `/studio/${number}/edit` {
  return `/studio/${id}/edit`
}

export function readStudioId(value: string) {
  const id = /^[1-9]\d*$/.test(value) ? Number(value) : Number.NaN
  return Number.isSafeInteger(id) ? id : undefined
}

/** 登录后只返回已接通的工作台页面。 */
export function studioReturnPath(value: unknown) {
  if (value === STUDIO_PATH || value === STUDIO_NEW_PATH) return value
  if (typeof value !== 'string') return
  const candidate = /^\/studio\/([1-9]\d*)\/edit$/.exec(value)?.[1]
  const id = candidate ? readStudioId(candidate) : undefined
  return id === undefined ? undefined : studioEditPath(id)
}
