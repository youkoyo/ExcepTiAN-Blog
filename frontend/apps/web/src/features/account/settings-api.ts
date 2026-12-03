// Decode the settings API at the boundary and key private queries by the active session.
import { queryOptions } from '@tanstack/react-query'

import type { ArticleImageAsset } from '~/lib/article-images'
import {
  HttpError,
  isRecord,
  requestJson,
  requestSameOrigin,
} from '~/lib/django-browser'
import type { DjangoContentKind } from '~/lib/django-public/types'
import {
  isInteger,
  publicAuthorId,
  readDjangoCard,
  readDjangoPage,
} from '~/lib/django-public/wire'
import { type ProfileLinks, readProfileLinks } from '~/lib/profile-links'

const profilePath = '/api/v1/me/profile'
const preferencesPath = '/api/v1/me/preferences'
const interestsPath = '/api/v1/me/interests'

// These limits mirror the Profile fields in Django. JavaScript counts code points explicitly.
export const profileLimits = { displayName: 60, bio: 300 }

export type ProfileValues = {
  publicId: string
  canPreview: boolean
  displayName: string
  bio: string
  showBio: boolean
  links: ProfileLinks
  avatar: ArticleImageAsset | null
  pinnedArticleId: number | null
  pinnedProjectId: number | null
}

function readProfile(payload: unknown): ProfileValues {
  if (
    !isRecord(payload) ||
    typeof payload.public_id !== 'string' ||
    !publicAuthorId.test(payload.public_id) ||
    typeof payload.can_preview !== 'boolean' ||
    typeof payload.display_name !== 'string' ||
    typeof payload.bio !== 'string' ||
    typeof payload.show_bio !== 'boolean' ||
    typeof payload.github_url !== 'string' ||
    typeof payload.website_url !== 'string' ||
    (payload.avatar_id !== null &&
      (typeof payload.avatar_id !== 'string' ||
        !publicAuthorId.test(payload.avatar_id))) ||
    (payload.pinned_article_id !== null &&
      !isInteger(payload.pinned_article_id, 1)) ||
    (payload.pinned_project_id !== null &&
      !isInteger(payload.pinned_project_id, 1))
  )
    throw new Error('Invalid profile response')
  return {
    publicId: payload.public_id,
    canPreview: payload.can_preview,
    displayName: payload.display_name,
    bio: payload.bio,
    showBio: payload.show_bio,
    links: readProfileLinks(payload),
    avatar: payload.avatar_id
      ? { id: payload.avatar_id, url: `/api/v1/media/${payload.avatar_id}` }
      : null,
    pinnedArticleId: payload.pinned_article_id,
    pinnedProjectId: payload.pinned_project_id,
  }
}

/** Use the public archive's pagination and published revision for the pin picker. */
export const profileWorksQuery = (
  authorId: string,
  kind: DjangoContentKind,
  page: number,
) =>
  queryOptions({
    queryKey: ['profile-works', authorId, kind, page],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        author: authorId,
        type: kind,
        page: String(page),
      })
      const result = readDjangoPage(
        await requestJson(`/api/v1/contents?${params}`, { signal }),
        readDjangoCard,
      )
      if (
        result.entries.some(
          (entry) => entry.authorId !== authorId || entry.kind !== kind,
        )
      )
        throw new Error('Invalid works response')
      return result
    },
    retry: false,
  })

function readPreferences(payload: unknown): boolean {
  if (!isRecord(payload) || typeof payload.personalized !== 'boolean') {
    throw new Error('Invalid preferences response')
  }
  return payload.personalized
}

export const profileQuery = (email: string) =>
  queryOptions({
    queryKey: ['private', email, 'profile'],
    queryFn: async ({ signal }) =>
      readProfile(await requestJson(profilePath, { signal })),
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  })

export const preferencesQuery = (email: string) =>
  queryOptions({
    queryKey: ['private', email, 'preferences'],
    queryFn: async ({ signal }) =>
      readPreferences(await requestJson(preferencesPath, { signal })),
    staleTime: 0,
    retry: false,
    meta: { persist: false },
  })

/** Send only editable fields. Django resolves the account from the current session. */
export async function saveProfile(
  values: ProfileValues,
): Promise<ProfileValues> {
  const { github, website, ...social } = values.links
  return readProfile(
    await requestJson(profilePath, {
      method: 'PATCH',
      body: {
        display_name: values.displayName,
        bio: values.bio,
        show_bio: values.showBio,
        github_url: github?.trim() ?? '',
        website_url: website?.trim() ?? '',
        social_links: Object.fromEntries(
          Object.entries(social)
            .filter(([, link]) => link.trim())
            .map(([key, link]) => [key, link.trim()]),
        ),
        avatar_id: values.avatar?.id ?? null,
        pinned_article_id: values.pinnedArticleId,
        pinned_project_id: values.pinnedProjectId,
      },
    }),
  )
}

/** The recommendation switch is written independently from profile text and topic weights. */
export async function savePersonalization(
  personalized: boolean,
): Promise<boolean> {
  return readPreferences(
    await requestJson(preferencesPath, {
      method: 'PATCH',
      body: { personalized },
    }),
  )
}

/** Check the API's empty success response before reporting interest data as cleared. */
export async function clearInterests(): Promise<void> {
  const response = await requestSameOrigin(interestsPath, { method: 'DELETE' })
  if (response.status !== 204) throw new HttpError(response.status)
}
