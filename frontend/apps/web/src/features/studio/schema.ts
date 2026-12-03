// Generated from the Django OpenAPI response for GET /api/v1/studio/contents.

export type ContentKind = 'article' | 'project'

export type ContentState =
  | 'draft'
  | 'pending'
  | 'published'
  | 'archived'
  | 'deleted'

export interface Tag {
  readonly id: number
  name: string
  slug: string
}

export interface RevisionSummary {
  title: string
  summary?: string
  tags: Tag[]
  readonly cover_url?: string
}

export interface AuthorCard {
  readonly id: number
  slug: string
  kind: ContentKind
  status?: ContentState
  version?: number
  readonly updated_at: string
  readonly public: boolean
  review_note?: string
  revision: RevisionSummary
}

export interface PaginatedAuthorCardList {
  count: number
  next?: string | null
  previous?: string | null
  results: AuthorCard[]
}

export interface NewDraftInput {
  title: string
  cover_image_id?: string | null
  summary?: string
  markdown?: string
  tags?: number[]
  demo_url?: string
  source_url?: string
  kind: ContentKind
  submit_for_review?: boolean
}

export interface MarkdownInput {
  markdown: string
}

/** The PATCH endpoint also validates the separate VersionInput contract. */
export type EditDraftInput = Partial<Omit<NewDraftInput, 'kind'>> & {
  version: number
}

export interface TransitionInput {
  version: number
  action: 'submit' | 'archive'
}

export interface Preview {
  html: string
  headings: { id: string; title: string; level: number }[]
}
