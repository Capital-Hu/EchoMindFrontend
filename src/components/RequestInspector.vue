<template>
  <div class="request-inspector">
    <section class="inspector-section">
      <div class="inspector-section-heading">
        <h3>请求追踪</h3>
        <span class="state-label">
          <i :class="{ working: busy, complete: lastResponse && !busy }"></i>
          {{ busy ? '处理中' : lastResponse ? '已完成' : '待开始' }}
        </span>
      </div>
      <p class="inspector-intro">{{ busy ? '正在等待服务返回处理结果。' : lastResponse ? isMultiAgent ? '本次请求中各 Agent 的分工与调用关系。' : '本次请求的处理路径与路由结果。' : '发送一条消息，查看 Agent 的处理过程。' }}</p>
      <ol v-if="isMultiAgent" class="agent-chain" aria-label="Agent 调用链">
        <li v-for="(run, index) in lastResponse.agentRuns" :key="index" :class="['agent-run', { nested: run.parent, failed: !run.success }]">
          <div class="agent-run-heading">
            <strong>{{ roleLabel(run.agent) }}</strong>
            <span :class="['agent-run-state', runTone(run)]">{{ runLabel(run) }}</span>
            <small>{{ runDuration(run) }}</small>
          </div>
          <p v-if="run.parent" class="agent-run-origin">{{ originText(run.parent) }}</p>
          <details v-if="run.parent && run.task" class="agent-run-task">
            <summary>收到的任务</summary>
            <p>{{ run.task }}</p>
          </details>
          <p v-if="run.tools_used?.length" class="agent-run-tools">{{ run.tools_used.join(' · ') }}</p>
          <p v-if="run.agent === 'reviewer' && reviewReason(run)" class="agent-run-review">{{ reviewReason(run) }}</p>
          <p v-if="run.error" class="agent-run-error">{{ run.error }}</p>
        </li>
      </ol>
      <ol v-else class="trace-steps" :class="{ complete: lastResponse && !busy }">
        <li>
          <span class="trace-step-icon">
            <AppIcon name="search" />
          </span>
          <div>
            <strong>意图识别</strong>
            <p>{{ lastResponse?.intent || '理解客户的问题' }}</p>
          </div>
        </li>
        <li>
          <span class="trace-step-icon">
            <AppIcon name="book" />
          </span>
          <div>
            <strong>知识检索</strong>
            <p>{{ lastResponse ? lastResponse.knowledgeUsed ? '已使用知识库' : '未使用知识库' : '查找相关业务知识' }}</p>
          </div>
        </li>
        <li>
          <span class="trace-step-icon">
            <AppIcon name="route" />
          </span>
          <div>
            <strong>Agent 路由</strong>
            <p>{{ lastResponse ? lastResponse.primaryAgent || lastResponse.agentType || '未返回 Agent' : '分配给合适的 Agent' }}</p>
          </div>
        </li>
        <li>
          <span class="trace-step-icon">
            <AppIcon name="chat" />
          </span>
          <div>
            <strong>生成回复</strong>
            <p>{{ busy ? '等待回复' : lastResponse ? lastResponse.escalated ? '建议人工介入' : '回复已生成' : '等待新的请求' }}</p>
          </div>
        </li>
      </ol>
      <div class="request-metrics">
        <div>
          <span>响应耗时</span>
          <strong>
            {{ lastResponse ? lastResponse.latencyMs : '—' }}
            <small v-if="lastResponse"> ms</small>
          </strong>
        </div>
        <div v-if="isMultiAgent">
          <span>模型调用</span>
          <strong>
            {{ lastResponse.usage?.llm_calls ?? '—' }}
            <small v-if="lastResponse.usage"> / {{ lastResponse.usage.budget }}</small>
          </strong>
        </div>
        <div v-else>
          <span>路由置信度</span>
          <strong>{{ lastResponse ? formatPercent(lastResponse.routingConfidence) : '—' }}</strong>
        </div>
      </div>
      <p v-if="isMultiAgent && lastResponse.usage" class="routing-note">
        输入 {{ lastResponse.usage.input_tokens }} tokens · 输出 {{ lastResponse.usage.output_tokens }} tokens{{ lastResponse.escalated ? ' · 已记录人工交接' : '' }}
      </p>
      <p v-else-if="lastResponse?.routingReason" class="routing-note">{{ lastResponse.routingReason }}</p>
    </section>
    <section v-if="lastTrace?.trace" class="inspector-section" aria-label="工具执行记录">
      <div class="inspector-section-heading">
        <h3>工具执行记录</h3>
        <span class="count-tag">{{ lastTrace.trace.toolCalls?.length || 0 }} 次</span>
      </div>
      <ToolEvidence :calls="lastTrace.trace.toolCalls || []" />
    </section>
    <section v-if="lastResponse?.backend === 'python'" class="inspector-section problem-record" aria-label="问题处理记录">
      <div class="inspector-section-heading">
        <h3>问题处理记录</h3>
        <span v-if="problemRecord" class="problem-status">{{ problemStatus }}</span>
      </div>
      <p v-if="lastResponse.problemRecordError" class="alert-note" role="status">{{ lastResponse.problemRecordError }}</p>
      <template v-if="problemRecord">
        <h4 class="problem-title">{{ problemRecord.title }}</h4>
        <p v-if="problemRecord.last_agents?.length" class="problem-agent">上一轮参与：{{ problemRecord.last_agents.map(roleLabel).join('、') }}</p>
        <div v-if="problemRecord.facts?.length" class="problem-group">
          <h5>用户描述（尚未核实）</h5>
          <ul><li v-for="(item, index) in problemRecord.facts" :key="index">{{ item.text }}</li></ul>
        </div>
        <div v-if="problemRecord.verified_facts?.length" class="problem-group">
          <h5>工具核实结果</h5>
          <p class="evidence-note">以下是工具执行时的结果。申请提交不代表退款到账，退货原因仍是用户描述。</p>
          <details v-for="item in problemRecord.verified_facts" :key="item.call_id" class="problem-tool-fact">
            <summary>{{ item.tool_name }} · 第 {{ item.turn }} 轮</summary>
            <small>{{ item.observed_at }} · {{ roleLabel(item.agent_type) }}</small>
            <pre>{{ item.data_truncated ? item.data_excerpt : formatJson(item.data) }}</pre>
            <p v-if="item.data_truncated" class="evidence-note">记录只保留部分结果，完整结果见对应回复的执行证据。</p>
            <small>MCP 调用编号：{{ item.call_id }}</small>
          </details>
        </div>
        <div v-if="problemRecord.taken_steps?.length" class="problem-group">
          <h5>用户已尝试</h5>
          <ul><li v-for="(item, index) in problemRecord.taken_steps" :key="index">
            {{ item.action }} <span class="problem-result">{{ resultLabel(item.result) }}</span>
          </li></ul>
        </div>
        <div v-if="problemRecord.feedback?.length" class="problem-group">
          <h5>最近反馈</h5>
          <p>{{ problemRecord.feedback[problemRecord.feedback.length - 1].text }}</p>
        </div>
        <div v-if="problemRecord.unresolved?.length" class="problem-group">
          <h5>待解决</h5>
          <ul><li v-for="(item, index) in problemRecord.unresolved" :key="index">{{ item }}</li></ul>
        </div>
        <div v-if="problemRecord.next_step" class="problem-group">
          <h5>下一步</h5><p>{{ problemRecord.next_step }}</p>
        </div>
        <details v-if="problemRecord.last_reply || problemRecord.suggestions?.length" class="problem-replies">
          <summary>客服建议与上次回复</summary>
          <ul v-if="problemRecord.suggestions?.length">
            <li v-for="(item, index) in problemRecord.suggestions" :key="index">{{ item.text }}</li>
          </ul>
          <p v-if="problemRecord.last_reply">{{ problemRecord.last_reply }}</p>
          <small>客服建议不代表用户已执行。</small>
        </details>
      </template>
      <p v-else-if="!lastResponse.problemRecordError" class="runtime-note">本轮没有关联的问题记录。</p>
    </section>
    <section class="inspector-section">
      <div class="inspector-section-heading">
        <h3>运行状态</h3>
        <button class="icon-button" @click="$emit('refresh')" aria-label="刷新运行状态" title="刷新运行状态">
          <AppIcon name="refresh" />
        </button>
      </div>
      <div class="runtime-metrics">
        <div>
          <span>请求</span>
          <strong>{{ monitorData.loaded ? totalRequests : '—' }}</strong>
        </div>
        <div>
          <span>Agent</span>
          <strong>{{ monitorData.loaded ? agentCount : '—' }}</strong>
        </div>
        <div>
          <span>告警</span>
          <strong :class="{ danger: activeAlerts.length }">{{ monitorData.loaded ? activeAlerts.length : '—' }}</strong>
        </div>
      </div>
      <p v-if="activeAlerts.length" class="alert-note">
        <AppIcon name="alert" />
        {{ activeAlerts[0].message || activeAlerts[0].detail || activeAlerts[0].title }}
      </p>
      <p v-else class="runtime-note">{{ monitorData.loaded ? '当前没有活跃告警' : '连接服务后查看运行状态' }}</p>
    </section>
  </div>
</template>

<script setup>
import { roleLabel } from '../lib/roles.js'
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import ToolEvidence from './ToolEvidence.vue'

const props = defineProps({
  lastResponse: { type: Object, default: null },
  lastTrace: { type: Object, default: null },
  busy: { type: Boolean, default: false },
  monitorData: { type: Object, required: true }
})
defineEmits(['refresh'])
const problemRecord = computed(() => props.lastResponse?.problemRecord || null)
const problemStatus = computed(() => ({
  in_progress: '处理中', awaiting_user: '等待反馈', resolved: '用户已反馈解决', handoff_requested: '请求人工'
}[problemRecord.value?.status] || '处理中'))
function resultLabel(value) {
  return { failed: '无效', succeeded: '有效', unknown: '结果待确认' }[value] || '结果待确认'
}
const isMultiAgent = computed(() => Boolean(props.lastResponse?.agentRuns?.length))
function reviewDecision(run) {
  try { return JSON.parse(String(run.output || '').trim().split('\n').pop()) } catch { return null }
}
function reviewReason(run) { return reviewDecision(run)?.reason || '' }
function runLabel(run) {
  if (!run.success) return '失败'
  if (run.agent !== 'reviewer') return '完成'
  return { approve: '放行', reject: '驳回' }[reviewDecision(run)?.decision] || '已审核'
}
function runTone(run) {
  if (!run.success || (run.agent === 'reviewer' && reviewDecision(run)?.decision === 'reject')) return 'danger'
  return 'success'
}
function originText(parent) {
  return parent.tool_name === 'delegate'
    ? `由${roleLabel(parent.agent)}委派`
    : `审核${roleLabel(parent.agent)}的 ${parent.tool_name} 操作`
}
function runDuration(run) {
  return run.started_at && run.ended_at ? `${((run.ended_at - run.started_at)).toFixed(1)} s` : ''
}
const activeAlerts = computed(() => props.monitorData.active_alerts || [])
// Python 后端按角色统计（agent_stats.roles），Java 后端按 Agent 实例统计。
const agentStats = computed(() => props.monitorData.agent_stats?.roles || props.monitorData.agent_stats || {})
const agentCount = computed(() => Object.keys(agentStats.value).length)
const totalRequests = computed(() => agentStats.value.concierge
  ? Number(agentStats.value.concierge.runs || 0)
  : Object.values(agentStats.value).reduce((sum, item) => sum + Number(item.total || 0), 0))
function formatPercent(value) {
  const number = Number(value || 0)
  return `${(number <= 1 ? number * 100 : number).toFixed(1)}%`
}
function formatJson(value) { return JSON.stringify(value ?? {}, null, 2) }
</script>
