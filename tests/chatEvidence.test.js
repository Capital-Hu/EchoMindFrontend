import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/lib/backends.js', import.meta.url), 'utf8')
  .replaceAll('import.meta.env', '({})')
  .replace("'./evaluationJobs.js'", JSON.stringify(new URL('../src/lib/evaluationJobs.js', import.meta.url).href))
  .replace("'./chatStream.js'", JSON.stringify(new URL('../src/lib/chatStream.js', import.meta.url).href))
const { requestChat, streamChat } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

test('chat keeps the actual MCP evidence, problem facts and workflow request ID', async t => {
  const fetch = globalThis.fetch
  t.after(() => { globalThis.fetch = fetch })
  const trace = { input: { preparation_id: 'PREP-1' }, result: { success: true, data: { return_id: 'RET-1' } } }
  const problem = { facts: [{ source: 'user_message', text: '要退货' }], verified_facts: [{ source: 'mcp_tool', call_id: 'call-1' }] }
  let requests = 0
  globalThis.fetch = async () => {
    requests++
    return new Response(JSON.stringify({ response: '已提交', workflow: { request_id: 'request-1' },
      tools_used: ['return_submit'], tool_traces: [trace], problem_record: problem }), { status: 200 })
  }
  const result = await requestChat('python', { userId: 'u1001', conversationId: 'chat', endpoints: { python: 'http://test' } }, '确认提交')
  assert.equal(result.requestId, 'request-1')
  assert.deepEqual(result.toolTraces, [trace])
  assert.deepEqual(result.problemRecord, problem)
  assert.equal(requests, 1)
})

test('multi-agent chat keeps the agent chain and usage, and derives the tool list from traces', async t => {
  const fetch = globalThis.fetch
  t.after(() => { globalThis.fetch = fetch })
  const runs = [
    { agent: 'concierge', parent: null, success: true, tools_used: ['delegate'] },
    { agent: 'investigator', parent: { agent: 'concierge', tool_name: 'delegate' }, success: true, tools_used: ['order_get'] }
  ]
  const usage = { llm_calls: 3, input_tokens: 900, output_tokens: 120, budget: 24 }
  globalThis.fetch = async () => new Response(JSON.stringify({ response: '订单已签收', success: true, escalated: false,
    agent_runs: runs, usage, tool_traces: [{ tool_name: 'order_get', agent_type: 'investigator' }] }), { status: 200 })
  const result = await requestChat('python', { userId: 'u1001', conversationId: 'chat', endpoints: { python: 'http://test' } }, '查订单')
  assert.deepEqual(result.agentRuns, runs)
  assert.deepEqual(result.usage, usage)
  assert.deepEqual(result.toolsUsed, ['order_get'])
  assert.equal(result.intent, '')
  assert.equal(result.success, true)
})

function sseResponse(events) {
  const body = events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')
  const bytes = new TextEncoder().encode(body)
  // 故意按 7 字节切块，模拟事件被拆在多个网络包里。
  return new Response(new ReadableStream({ start(controller) {
    for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
    controller.close()
  } }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

test('streamed chat reports progress events and resolves with the final response', async t => {
  const fetch = globalThis.fetch
  t.after(() => { globalThis.fetch = fetch })
  let sent
  globalThis.fetch = async (url, options) => {
    sent = { url, body: JSON.parse(options.body) }
    return sseResponse([
      { type: 'start', conv_id: 'c1' }, { type: 'delta', text: '订单' }, { type: 'delta', text: '已签收' },
      { type: 'done', response: { conv_id: 'c1', response: '订单已签收', success: true, agent_runs: [{ agent: 'concierge' }] } }
    ])
  }
  const seen = []
  const result = await streamChat({ userId: 'u1001', conversationId: '', endpoints: { python: 'http://test' } }, '查订单', e => seen.push(e))
  assert.equal(sent.url, 'http://test/chat/stream')
  assert.ok(sent.body.client_request_id)
  assert.deepEqual(seen.map(e => e.type), ['start', 'delta', 'delta'])
  assert.equal(result.response, '订单已签收')
  assert.equal(result.conversationId, 'c1')
})

test('streamed chat turns an error event into a thrown error and keeps the retry id', async t => {
  const fetch = globalThis.fetch
  t.after(() => { globalThis.fetch = fetch })
  const ids = []
  globalThis.fetch = async (url, options) => {
    ids.push(JSON.parse(options.body).client_request_id)
    return sseResponse([{ type: 'error', status: 503, detail: '处理已中断' }])
  }
  const settings = { userId: 'u1001', conversationId: 'x', endpoints: { python: 'http://test' } }
  await assert.rejects(streamChat(settings, '重试我', () => {}), error => error.status === 503)
  await assert.rejects(streamChat(settings, '重试我', () => {}))
  assert.equal(ids[0], ids[1])
})
