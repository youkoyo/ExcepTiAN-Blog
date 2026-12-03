/** Read UTF-8 SSE frames even when the proxy splits JSON, line breaks, or Chinese text. */
export async function* readSse(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      let separator = /\r?\n\r?\n/.exec(buffer)
      while (separator) {
        const frame = buffer.slice(0, separator.index)
        buffer = buffer.slice(separator.index + separator[0].length)
        let name = 'message'
        const data = []
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith('event:')) name = line.slice(6).trim()
          if (line.startsWith('data:'))
            data.push(line.slice(5).replace(/^ /, ''))
        }
        if (data.length) yield { name, data: data.join('\n') }
        separator = /\r?\n\r?\n/.exec(buffer)
      }
      // A complete proposal may contain a Markdown preview. Bound incomplete frames only.
      if (buffer.length > 262144 || (done && buffer.trim()))
        throw new Error('Incomplete agent event')
      if (done) return
    }
  } finally {
    // Early failures must release the fetch and the server-side concurrency lease.
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
