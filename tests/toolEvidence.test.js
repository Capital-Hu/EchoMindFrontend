import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { parse, compileScript } from '@vue/compiler-sfc'
import { databaseSummary, toolState } from '../src/lib/toolEvidence.js'

const require = createRequire(import.meta.url)
const filename = new URL('../src/components/ToolEvidence.vue', import.meta.url)
const { descriptor } = parse(readFileSync(filename, 'utf8'))
const compiled = compileScript(descriptor, { id: 'tool-evidence-test', inlineTemplate: true }).content
  .replaceAll('from "vue"', `from ${JSON.stringify(new URL(`file://${require.resolve('vue')}`).href)}`)
  .replace("from '../lib/toolEvidence.js'", `from ${JSON.stringify(new URL('../src/lib/toolEvidence.js', import.meta.url).href)}`)
const component = (await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)).default

function call(changes = {}) {
  return { tool_name: 'return_submit', tool_use_id: 'tool-1', agent_type: 'billing',
    input: { preparation_id: 'PREP-DEMO' }, success: true, transport: 'stdio', execution_status: 'succeeded',
    result: { success: true, data: { return: { return_id: 'RET-DEMO', refund_status: 'not_issued' },
      database: { path: '/app/data/business/business.sqlite3', operation_id: 26, operation: 'write', rows_changed: 5 } } },
    receipt: { call_id: 'mcp-real-call', server_pid: 17, completed_at: '2026-10-31T22:00:00+00:00' }, ...changes }
}

test('renders actual parameters, result and database receipt', async () => {
  const html = await renderToString(createSSRApp(component, { calls: [call()] }))
  for (const text of ['PREP-DEMO', 'RET-DEMO', 'not_issued', '变更 5 行', '26', 'business.sqlite3', 'mcp-real-call', '17']) {
    assert.ok(html.includes(text), `missing ${text}`)
  }
})

test('zero writes and cache hits are not presented as new changes', () => {
  const original = call()
  original.result.data.replayed = true
  original.result.data.database.rows_changed = 0
  assert.equal(databaseSummary(original), '复用已有记录，业务数据未重复写入')
  assert.equal(toolState(call({ cached: true, execution_status: 'cached' })).label, '使用缓存')
})

test('unknown, rejected and failed calls remain distinct', async () => {
  assert.equal(toolState(call({ execution_status: 'rejected' })).label, '未执行')
  assert.equal(toolState(call({ execution_status: 'failed' })).label, '执行失败')
  assert.equal(toolState(call({ execution_status: 'refused' })).label, '业务规则拒绝')
  const html = await renderToString(createSSRApp(component, { calls: [call({
    success: false, execution_status: 'unknown', result: { success: false, data: null }, error: 'MCP 连接中断'
  })] }))
  assert.ok(html.includes('结果未确认'))
  assert.ok(html.includes('MCP 连接中断'))
  assert.ok(!html.includes('事务已提交'))
})

test('returned text is escaped instead of being inserted as HTML', async () => {
  const html = await renderToString(createSSRApp(component, { calls: [call({
    result: { success: true, data: '<script>alert(1)</script>' }
  })] }))
  assert.ok(!html.includes('<script>alert'))
  assert.ok(html.includes('&lt;script&gt;'))
})
