export const ROLE_LABELS = {
  concierge: '前台 concierge', investigator: '调查 investigator', researcher: '检索 researcher', reviewer: '审核 reviewer',
  general: '通用客服', technical: '技术支持', billing: '账单服务', escalation: '升级处理'
}

export function roleLabel(value) { return ROLE_LABELS[value] || value }
