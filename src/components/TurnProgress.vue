<template>
  <div class="turn-progress" role="status">
    <div class="turn-stage">
      <span class="thinking-dots"><i></i><i></i><i></i></span>
      <span>{{ STAGE_LABELS[progress.stage] || '连接中' }}</span>
    </div>
    <ol v-if="progress.agents.length" class="turn-agents">
      <li v-for="run in progress.agents" :key="run.runId" :class="['turn-agent', run.status, { nested: run.agent !== 'concierge' }]">
        <span class="turn-dot" aria-hidden="true"></span>
        <div>
          <strong>{{ roleLabel(run.agent) }}</strong>
          <small v-if="run.status !== 'running' && run.durationMs">{{ (run.durationMs / 1000).toFixed(1) }} s</small>
          <small v-else-if="run.status === 'running'">{{ run.tools.some(t => t.status === 'running') ? '调用工具' : '思考中' }}</small>
          <p v-if="run.task" class="turn-task">{{ run.task }}</p>
          <span v-for="tool in run.tools.filter(t => t.tool !== 'delegate')" :key="tool.id" :class="['turn-tool', tool.status]">{{ tool.tool }}</span>
        </div>
      </li>
    </ol>
  </div>
</template>

<script setup>
import { STAGE_LABELS } from '../lib/chatStream.js'
import { roleLabel } from '../lib/roles.js'

defineProps({ progress: { type: Object, required: true } })
</script>
