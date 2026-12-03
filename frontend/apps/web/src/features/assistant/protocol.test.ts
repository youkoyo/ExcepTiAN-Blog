/** Exercise browser-independent stream framing and private context handling. */
import { describe, expect, it } from 'vitest'

import { readAgentEvent, readSources, recentMessages } from './api'
import { readSse } from './sse'
import type { AgentTurn } from './types'

function byteStream(wire: string) {
  const bytes = new TextEncoder().encode(wire)
  return new ReadableStream<Uint8Array>({
    start(controller) {
      // One byte per chunk splits both multibyte characters and SSE line breaks.
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })
}

async function collect(wire: string) {
  const frames = []
  for await (const frame of readSse(byteStream(wire))) frames.push(frame)
  return frames
}

function turn(id: string, overrides: Partial<AgentTurn> = {}): AgentTurn {
  return {
    id,
    message: `question ${id}`,
    text: `reply ${id}`,
    status: 'finished',
    allowPrivate: false,
    sources: [],
    proposals: [],
    ...overrides,
  }
}

describe('Agent SSE protocol', () => {
  it('decodes live progress and keeps DeepSeek reasoning separate from the reply', () => {
    expect(readAgentEvent('progress', '{"step":"readPublic"}')).toEqual({
      type: 'progress',
      step: 'readPublic',
    })
    expect(readAgentEvent('progress', '{"step":"unknown"}')).toBeUndefined()
    expect(readAgentEvent('reasoning', '{"text":"核对依据"}')).toEqual({
      type: 'reasoning',
      text: '核对依据',
    })
  })

  it('joins UTF-8 chunks and supports CRLF, comments and multiline data', async () => {
    await expect(
      collect(
        ': heartbeat\r\n\r\nevent: delta\r\ndata: {\r\ndata: "text":"榕树🌿"}\r\n\r\nevent: done\ndata: {"mode":"demo"}\n\n',
      ),
    ).resolves.toEqual([
      { name: 'delta', data: '{\n"text":"榕树🌿"}' },
      { name: 'done', data: '{"mode":"demo"}' },
    ])
  })

  it('signals a partial final frame as a broken stream', async () => {
    await expect(
      collect('event: delta\ndata: {"text":"partial'),
    ).rejects.toThrow('Incomplete agent event')
  })

  it('accepts site paths and external HTTP URLs while filtering unsafe citations', () => {
    const destinations = [
      '/blog/django-guide',
      'https://news.example.test/article',
      'http://www.example.test/story',
      'javascript:alert(1)',
      '//news.example.test/article',
      'https://blog.example.test@news.example.test/article',
      'https:///news.example.test/article',
      '/account/profile',
    ]
    const rows = destinations.map((url) => ({
      title: 'Example',
      url,
      summary: '',
      reason: '',
    }))
    expect(readSources(rows).map(({ url }) => url)).toEqual(
      destinations.slice(0, 3),
    )
  })

  it('excludes failed and private turns and limits context when opt-in is absent', () => {
    const turns = [
      turn('old'),
      turn('1'),
      turn('2', { text: '🌿'.repeat(800) }),
      turn('private', { allowPrivate: true }),
      turn('incomplete', { status: 'failed' }),
    ]
    expect(recentMessages(turns, false).map(({ content }) => content)).toEqual([
      'question 1',
      'reply 1',
      'question 2',
      '🌿'.repeat(600),
    ])
    expect(recentMessages(turns, true).at(-1)?.content).toBe('reply private')
  })
})
