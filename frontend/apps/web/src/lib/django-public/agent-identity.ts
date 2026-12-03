// Only the public identity crosses the server-to-browser boundary.
import 'server-only'

import type { AgentIdentity } from '~/features/assistant/identity'
import { readArticleImageUrl } from '~/lib/article-images'
import { isRecord } from '~/lib/django-browser'

import { getPublicJson } from './client'
import { publicAuthorId } from './wire'

/** A site without an initialized editorial account retains the default chat shell. */
export async function getAgentIdentity(): Promise<AgentIdentity | null> {
  const value = await getPublicJson('/assistant/identity').catch(() => null)
  if (
    !isRecord(value) ||
    typeof value.public_id !== 'string' ||
    !publicAuthorId.test(value.public_id) ||
    typeof value.display_name !== 'string' ||
    typeof value.welcome_message !== 'string'
  ) {
    return null
  }
  return {
    id: value.public_id,
    name: value.display_name,
    avatarUrl: readArticleImageUrl(value.avatar_url),
    welcome: value.welcome_message,
  }
}
