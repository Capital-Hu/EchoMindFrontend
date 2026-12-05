import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequestState } from '../src/lib/requestState.js'
import { applyTurnEvent, createTurnProgress } from '../src/lib/chatStream.js'

function state() { return { backend:'python', userId:'a', conversationId:'', endpoints:{python:'/py',java:'/java'} } }

test('switching away and back invalidates old responses', () => {
  const settings = state()
  const requests = createRequestState(settings)
  const old = requests.begin('stats')
  settings.backend = 'java'; requests.invalidate()
  settings.backend = 'python'; requests.invalidate()
  assert.equal(old.isCurrent(), false)
  assert.equal(requests.begin('stats').isCurrent(), true)
})

test('latest request wins within each slot and request settings are snapshots', () => {
  const settings = state()
  const requests = createRequestState(settings)
  const old = requests.begin('stats')
  const fresh = requests.begin('stats')
  requests.begin('monitor')
  assert.equal(old.isCurrent(), false)
  assert.equal(fresh.isCurrent(), true)
  settings.endpoints.python = '/changed'
  assert.equal(fresh.settings.endpoints.python, '/py')
  assert.equal(fresh.isCurrent(), false)
})

const source = fs.readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
function loadFunction(name, context) {
  const start = source.indexOf(`async function ${name}(`)
  const next = source.slice(start + 1).search(/\n(?:async )?function /)
  const end = next < 0 ? source.indexOf('</script>',start) : start + 1 + next
  vm.runInContext(source.slice(start,end),context)
}

for (const [name, requestName, field, result] of [
  ['loadStats','requestKnowledgeStats','knowledgeCount',{total_chunks: 99}],
  ['loadMonitor','requestMonitor','monitorData',{agent_stats:{old:true}}],
  ['loadSkills','requestSkills','skillsData',{skills:['old']}],
]) {
  for (const fail of [false,true]) {
    test(`${name}: stale ${fail ? 'error' : 'success'} cannot overwrite switched state`, async () => {
      const settings = state()
      const requests = createRequestState(settings)
      let resolve, reject
      const pending = new Promise((a,b)=>{resolve=a;reject=b})
      const context = vm.createContext({settings,requestState:requests,[field]:{value:'new'},[requestName]:()=>pending})
      loadFunction(name,context)
      const task = context[name]()
      settings.backend='java'; requests.invalidate()
      if (fail) reject(new Error('old')); else resolve(result)
      await task
      assert.equal(context[field].value,'new')
    })
  }
}

test('stale eval response does not clear a new operation busy state', async () => {
  const settings=state(), requests=createRequestState(settings)
  let resolve
  const context=vm.createContext({settings, requestState:requests, busy:{value:false},evalData:{value:'new'},
    statusText:{value:''}, showToast:()=>assert.fail('stale toast'), requestEvaluation:()=>new Promise(a=>{resolve=a})})
  loadFunction('runEvaluation',context)
  const task=context.runEvaluation()
  settings.backend='java'; requests.invalidate(); context.busy.value=true
  resolve({avg_scores:{accuracy:0.5}})
  await task
  assert.equal(context.evalData.value,'new')
  assert.equal(context.busy.value,true)
})

test('Python chat streams into one message and finishes with its own evidence', async () => {
  const settings = state(), requests = createRequestState(settings)
  const calls = [{ tool_name: 'return_submit', input: { preparation_id: 'PREP-1' }, result: { data: { return_id: 'RET-1' } } }]
  const drafts = []
  const context = vm.createContext({ settings, requestState: requests, createTurnProgress, applyTurnEvent,
    draft: { value: '确认提交' }, busy: { value: false }, messages: { value: [] },
    lastResponse: { value: null }, lastTrace: { value: null }, messageList: { value: null },
    nextTick: async fn => fn?.(), createMessageId: () => 'message', persist: () => {}, loadMonitor: async () => {},
    scrollToEnd: () => {},
    streamChat: async (_settings, _message, onEvent) => {
      for (const text of ['申请', '已提交']) {
        onEvent({ type: 'delta', text })
        drafts.push(context.messages.value[1].content)
      }
      return { backend: 'python', response: '申请已提交', toolTraces: calls, toolsUsed: ['return_submit'] }
    },
    requestChat: () => assert.fail('Python must stream'),
    loadToolTrace: () => assert.fail('Python must use the evidence returned by chat')
  })
  loadFunction('sendMessage', context)
  await context.sendMessage()
  assert.deepEqual(drafts, ['申请', '申请已提交'])
  assert.equal(context.messages.value.length, 2)
  assert.equal(context.messages.value[1].progress, null)
  assert.equal(context.lastTrace.value.trace.toolCalls, calls)
  assert.equal(context.messages.value[1].trace.toolCalls, calls)
})
