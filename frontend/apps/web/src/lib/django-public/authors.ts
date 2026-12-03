// Read just the fields that the anonymous profile endpoint exposes.
import 'server-only'

import { getPublicJson } from './client'
import { readPublicAuthor } from './wire'

export async function getPublicAuthor(id: string) {
  return readPublicAuthor(await getPublicJson(`/authors/${id}`), id)
}
