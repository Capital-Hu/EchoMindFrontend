// Python 后端 /chat/stream 的 SSE 解析与过程状态。纯函数，便于 node --test 直接测试。

export const STAGE_LABELS = {
  load_context: '读取会话记忆',
  prepare_problem: '整理问题记录',
  run_agents: 'Agent 协作处理',
  save_problem_reply: '保存处理记录',
  save_exchange: '保存对话'
}

// 把新到的文本接到上次剩下的半截后面，切出完整的 SSE 事件；未结束的部分原样返回。
export function parseSse(buffer) {
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n')
  const rest = blocks.pop()
  const events = []
  for (const block of blocks) {
    const data = block.split('\n')
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).replace(/^ /, ''))
      .join('\n')
    if (data) events.push(JSON.parse(data))
  }
  return { events, rest }
}

export function createTurnProgress() {
  return { stage: '', agents: [], draft: '' }
}

// 按事件更新过程状态，返回同一个对象（Vue 的响应式代理会跟踪这些修改）。
export function applyTurnEvent(progress, event) {
  const agent = progress.agents.find(item => item.runId === event.run_id)
  switch (event.type) {
    case 'stage':
      progress.stage = event.stage
      break
    case 'agent_start':
      progress.agents.push({ runId: event.run_id, agent: event.agent, task: event.task || '', status: 'running', tools: [] })
      break
    case 'agent_end':
      if (agent) Object.assign(agent, { status: event.success ? 'done' : 'failed', durationMs: event.duration_ms })
      break
    case 'tool_start':
      agent?.tools.push({ id: event.tool_use_id, tool: event.tool, status: 'running' })
      break
    case 'tool_end': {
      const tool = agent?.tools.find(item => item.id === event.tool_use_id)
      if (tool) tool.status = event.status === 'refused' ? 'refused' : event.success ? 'done' : 'failed'
      break
    }
    case 'delta':
      progress.draft += event.text
      break
    case 'reset':
      progress.draft = ''
      break
  }
  return progress
}

// 模型回复里常带 **加粗**：拆成文本片段交给模板渲染，不使用 v-html。流式中途未闭合的 ** 原样显示。
export function emphasisParts(text) {
  return String(text || '').split(/\*\*([^*\n]+?)\*\*/).map((part, index) => ({ text: part, bold: index % 2 === 1 })).filter(part => part.text)
}
