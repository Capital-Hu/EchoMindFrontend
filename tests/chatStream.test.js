import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyTurnEvent, createTurnProgress, emphasisParts, parseSse } from '../src/lib/chatStream.js'

test('SSE parser keeps an unfinished event for the next chunk', () => {
  const first = parseSse('event: stage\ndata: {"type":"stage","stage":"run_agents"}\n\nevent: delta\ndata: {"type":"del')
  assert.deepEqual(first.events, [{ type: 'stage', stage: 'run_agents' }])
  const second = parseSse(first.rest + 'ta","text":"你好"}\r\n\r\n')
  assert.deepEqual(second.events, [{ type: 'delta', text: '你好' }])
  assert.equal(second.rest, '')
})

test('turn progress follows agents, tools and the streamed draft', () => {
  const progress = createTurnProgress()
  const events = [
    { type: 'stage', stage: 'run_agents' },
    { type: 'agent_start', run_id: 'c', agent: 'concierge', task: '' },
    { type: 'delta', run_id: 'c', text: '我先查一下' },
    { type: 'reset', run_id: 'c' },
    { type: 'tool_start', run_id: 'c', tool: 'delegate', tool_use_id: 't1' },
    { type: 'agent_start', run_id: 'i', agent: 'investigator', task: '查订单' },
    { type: 'tool_start', run_id: 'i', tool: 'order_get', tool_use_id: 't2' },
    { type: 'tool_end', run_id: 'i', tool: 'order_get', tool_use_id: 't2', success: false, status: 'refused' },
    { type: 'agent_end', run_id: 'i', agent: 'investigator', success: true, duration_ms: 1500 },
    { type: 'tool_end', run_id: 'c', tool: 'delegate', tool_use_id: 't1', success: true, status: 'succeeded' },
    { type: 'delta', run_id: 'c', text: '订单已' },
    { type: 'delta', run_id: 'c', text: '签收' }
  ]
  for (const event of events) applyTurnEvent(progress, event)
  assert.equal(progress.stage, 'run_agents')
  assert.equal(progress.draft, '订单已签收')
  assert.deepEqual(progress.agents.map(a => [a.agent, a.status]), [['concierge', 'running'], ['investigator', 'done']])
  assert.equal(progress.agents[1].tools[0].status, 'refused')
  assert.equal(progress.agents[0].tools[0].status, 'done')
})

test('bold markers become parts and unfinished markers stay as text', () => {
  assert.deepEqual(emphasisParts('审核 **1-3 个工作日**后退回'), [
    { text: '审核 ', bold: false }, { text: '1-3 个工作日', bold: true }, { text: '后退回', bold: false }
  ])
  assert.deepEqual(emphasisParts('还在 **输出'), [{ text: '还在 **输出', bold: false }])
})
