import { getAstronomy } from '~/features/windsock/astronomy-feed'

/** Public NASA metadata only. Requests cannot supply an upstream address or date. */
export async function GET() {
  const data = await getAstronomy()
  if (!data.entries.length && !data.fallback) {
    return Response.json(data, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    })
  }
  return Response.json(data, {
    headers: {
      'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
    },
  })
}
