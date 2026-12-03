// 收口服务器端公开查询，调用方不能把任意请求透传给 Django。
import 'server-only'

export { getDjangoAggregate } from './aggregation'
export { DjangoPublicError } from './client'
export {
  getDjangoContent,
  getDjangoContents,
  getDjangoHome,
  getDjangoSite,
  getDjangoTags,
} from './content'
export type {
  DjangoContent,
  DjangoContentDetail,
  DjangoContentKind,
  DjangoContentOptions,
  DjangoContentPage,
  DjangoHeading,
  DjangoSite,
  DjangoTag,
} from './types'
export { maxDjangoSearchLength, maxDjangoTagSlugLength } from './types'
