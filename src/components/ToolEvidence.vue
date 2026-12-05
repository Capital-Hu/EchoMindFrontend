<template>
  <div class="tool-evidence" aria-label="工具执行证据">
    <details v-for="(call, index) in calls" :key="`${call.tool_use_id || 'call'}-${index}`" class="evidence-call">
      <summary class="evidence-heading">
        <strong>{{ call.tool_name || '未命名工具' }}</strong>
        <span :class="['evidence-state', toolState(call).tone]">{{ toolState(call).label }}</span>
        <small>{{ call.latency_ms ?? '—' }} ms</small>
        <span class="evidence-overview">{{ databaseSummary(call) || call.error || call.result?.error || '点击查看实际参数和返回结果' }}</span>
      </summary>
      <div class="evidence-body">
        <p class="evidence-origin">执行 Agent：{{ call.agent_type || '未返回' }} · {{ call.transport === 'stdio' ? 'MCP 独立进程' : call.transport || '执行通道未返回' }}</p>
        <p v-if="call.error || call.result?.error" class="evidence-error" role="status">{{ call.error || call.result.error }}</p>
        <p v-if="call.execution_status === 'unknown'" class="evidence-error">尚未确认是否执行成功，请先查询业务状态。</p>
        <div v-if="call.result?.data?.database" class="evidence-database">
          <h5>数据库操作结果</h5>
          <p>{{ databaseSummary(call) }}</p>
          <dl>
            <dt>操作类型</dt><dd>{{ call.result.data.database.operation === 'write' ? '写入' : '查询' }}</dd>
            <dt>变更行数</dt><dd>{{ call.result.data.database.rows_changed }}</dd>
            <dt>操作编号</dt><dd>{{ call.result.data.database.operation_id }}</dd>
            <dt>数据库文件</dt><dd>{{ call.result.data.database.path }}</dd>
          </dl>
          <small>变更行数不包含调用日志。退货申请提交不代表支付退款到账。</small>
        </div>
        <details class="evidence-json" open>
          <summary>实际参数</summary><pre>{{ formatJson(call.input) }}</pre>
        </details>
        <details class="evidence-json" open>
          <summary>实际返回结果</summary><pre>{{ formatJson(call.result) }}</pre>
        </details>
        <details v-if="call.retrievals?.length" class="evidence-json">
          <summary>检索子查询（{{ call.retrievals.length }}）{{ call.result?.reranked ? ' · 已重排' : '' }}</summary>
          <pre>{{ formatJson(call.retrievals) }}</pre>
        </details>
        <dl class="evidence-receipt">
          <dt>模型调用编号</dt><dd>{{ call.tool_use_id || '未返回' }}</dd>
          <template v-if="call.receipt?.call_id">
            <dt>MCP 调用编号</dt><dd>{{ call.receipt.call_id }}</dd>
            <dt>执行进程 PID</dt><dd>{{ call.receipt.server_pid }}</dd>
            <dt>执行时间</dt><dd>{{ call.receipt.completed_at }}</dd>
          </template>
        </dl>
      </div>
    </details>
    <p v-if="!calls.length" class="evidence-empty">本轮没有工具调用。</p>
  </div>
</template>

<script setup>
import { databaseSummary, toolState } from '../lib/toolEvidence.js'
defineProps({ calls: { type: Array, default: () => [] } })
function formatJson(value) { return value === undefined ? '未返回' : JSON.stringify(value, null, 2) }
</script>

<style scoped>
.tool-evidence { margin-top: 12px; min-width: 0; }
.evidence-call { border: 1px solid var(--line); border-radius: 8px; margin-top: 8px; overflow: hidden; }
.evidence-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 11px; cursor: pointer; font-size: 11px; }
.evidence-heading strong { flex: 1; min-width: 0; overflow-wrap: anywhere; font-weight: 600; }
.evidence-heading small { color: var(--muted); font-size: 10px; }
.evidence-overview { flex-basis: 100%; color: var(--muted); font-size: 10px; line-height: 1.7; overflow-wrap: anywhere; }
.evidence-state { font-size: 10px; padding: 2px 5px; border-radius: 4px; background: var(--soft); white-space: nowrap; }
.evidence-state.success { color: #26734a; }
.evidence-state.danger, .evidence-error { color: var(--danger); }
.evidence-state.neutral { color: var(--muted); }
.evidence-body { padding: 0 11px 11px; }
.evidence-body p { margin: 8px 0; font-size: 11px; line-height: 1.8; overflow-wrap: anywhere; }
.evidence-origin, .evidence-body small { color: var(--muted); font-size: 10px; overflow-wrap: anywhere; }
.evidence-database { padding: 10px; background: var(--soft); border-radius: 6px; margin: 10px 0; }
.evidence-database h5 { margin: 0; font-size: 11px; }
.evidence-body dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; margin: 10px 0; font-size: 10px; line-height: 1.7; }
.evidence-body dt { color: var(--muted); }
.evidence-body dd { margin: 0; overflow-wrap: anywhere; }
.evidence-json { margin-top: 10px; }
.evidence-json summary { cursor: pointer; font-size: 11px; color: var(--muted); }
.evidence-body pre { white-space: pre-wrap; overflow-wrap: anywhere; overflow: auto; max-height: 320px; padding: 10px; background: var(--soft); border-radius: 5px; font-size: 10px; line-height: 1.7; margin: 6px 0; }
.evidence-empty { font-size: 11px; color: var(--muted); }
</style>
