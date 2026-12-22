import http from 'node:http'
import { openModel } from './inference.js'
const llm = await openModel(process.env.ENCORE_MODEL)
const model = 'qwen3-0.6b'
let busy = false
const server = http.createServer(async (req, res) => {
  if (req.method === 'GET')
    return res.end(
      JSON.stringify({
        object: 'list',
        data: [{ id: model, object: 'model', owned_by: 'local' }],
      }),
    )
  if (req.url !== '/v1/chat/completions' || req.method !== 'POST' || busy)
    return res.writeHead(503).end()
  busy = true
  try {
    let text = ''
    for await (const part of req) {
      text += part
      if (text.length > 500000) throw Error('Input too long')
    }
    const q = JSON.parse(text)
    const question = q.messages.findLast(
      (m) =>
        m.role === 'user' &&
        typeof m.content === 'string' &&
        m.content.includes('Return ONLY a single JSON object'),
    )
    if (!question)
      throw Error('This endpoint only supports Encore policy review')
    const task = question.content
      .slice(question.content.lastIndexOf('Return ONLY a single JSON object'))
      .split('fields key and prefix.')[0]
    const content = await llm.ask(
      'You are a release engineer. Answer with a valid JSON object only.',
      task + 'fields key and prefix.',
      100,
    )
    const base = {
      id: 'chatcmpl-' + Date.now(),
      model,
      created: Math.floor(Date.now() / 1000),
    }
    const message = { role: 'assistant', content }
    if (q.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      for (const [delta, finish_reason] of [
        [message, null],
        [{}, 'stop'],
      ]) {
        res.write(
          'data: ' +
            JSON.stringify({
              ...base,
              object: 'chat.completion.chunk',
              choices: [{ index: 0, delta, finish_reason }],
            }) +
            '\n\n',
        )
      }
      res.end('data: [DONE]\n\n')
    } else
      res.end(
        JSON.stringify({
          ...base,
          object: 'chat.completion',
          choices: [{ index: 0, message, finish_reason: 'stop' }],
        }),
      )
  } catch (error) {
    console.error(error.message)
    res.writeHead(400).end()
  } finally {
    busy = false
  }
})
server.listen(4983, '127.0.0.1', () =>
  console.log('Encore policy reviewer listening on loopback port 4983'),
)
