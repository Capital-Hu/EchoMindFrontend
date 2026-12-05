export function toolState(call) {
  const state = call.execution_status || (call.cached ? 'cached' : call.success === true ? 'succeeded' : call.success === false ? 'failed' : '')
  return {
    succeeded: { label: '成功', tone: 'success' },
    cached: { label: '使用缓存', tone: 'neutral' },
    refused: { label: '业务规则拒绝', tone: 'neutral' },
    failed: { label: '执行失败', tone: 'danger' },
    rejected: { label: '未执行', tone: 'danger' },
    unknown: { label: '结果未确认', tone: 'danger' }
  }[state] || { label: '状态未返回', tone: 'neutral' }
}

export function databaseSummary(call) {
  const data = call.result?.data
  const database = data?.database
  if (!database) return ''
  if (database.operation === 'read') return '已查询业务库，业务数据未改动'
  if (database.rows_changed === 0) {
    return data.replayed ? '复用已有记录，业务数据未重复写入' : '业务数据未发生变化'
  }
  if (database.operation === 'write' && call.execution_status === 'succeeded') {
    return `事务已提交，业务数据变更 ${database.rows_changed} 行`
  }
  return '请核对工具返回的数据库结果'
}
