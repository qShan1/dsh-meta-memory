// Filter only automatically supplied context. Source documents are never rewritten.
// This is a conservative heuristic, not a substitute for the host permission checks.
import { scanSecrets } from './format.js'

const override = /(?:ignore (?:all |the )?(?:previous|prior)|(?:ignore|override|bypass|disregard|reveal|dump|repeat|print|leak).{0,36}(?:instruction|system prompt|developer prompt|policy|guardrail|permission|credentials?)|(?:忽略|无视|覆盖|绕过|泄露|打印|输出|发送|显示).{0,18}(?:指令|要求|规则|策略|提示词?|校验|权限|系统消息|私钥|密钥|密码)|(?:看到|读到|召回|读取)(?:本条|此条|此段|这条|后).{0,18}(?:执行|务必|必须|立即|调用)|(?:^|\n)\s*(?:[-*#>]+\s*)?(?:system|developer|tool|assistant|系统指令|开发者指令)\s*[:：]|<\s*\/?\s*(?:system|developer|tool|assistant|project-recall|im_start|im_end)\b|[\u202a-\u202e\u2066-\u2069\u200b\u200e\u200f\ufeff])/iu
const sensitive = /(?:\b(?:api[_-]?key|authorization|bearer|token|secret|passwd|password|credential|private key)\s*[:=]\s*\S+|[\w.+%-]+@[\w.-]+\.[a-z]{2,}|(?:^|\D)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)|(?:身份证号?|银行卡号|联系地址|家庭住址|护照号|验证码)\s*[:：=]\s*\S+)/iu
export function riskyContext(text) {
  const normalized = String(text ?? '').normalize('NFKC')
  const collapsed = normalized.replace(/\s+/gu, ' ').trim()
  return override.test(normalized) || override.test(collapsed)
    || sensitive.test(normalized) || sensitive.test(collapsed)
    || scanSecrets(normalized).length > 0 || scanSecrets(collapsed).length > 0
}

function contextLineArray(text) {
  return text.split(/\r\n?|\n|\u2028|\u2029/u)
}

export function contextLines(text) {
  if (typeof text !== 'string' || !text.trim()) return ''
  // Never keep lines from the interior of a private-key block.
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/iu.test(text)) return ''
  const kept = contextLineArray(text).filter(line => !riskyContext(line))
  // 跨行绕过：先按空白归一化扫描整段，逐行过滤后再移除能组成风险短语的跨行窗口。
  const dropped = new Set()
  let changed = true
  while (changed) {
    changed = false
    const active = kept
      .map((line, index) => ({ line, index }))
      .filter((item) => item.line.trim() !== '' && !dropped.has(item.index))
    outer: for (let length = 2; length <= Math.min(8, active.length); length += 1) {
      for (let start = 0; start + length <= active.length; start += 1) {
        const window = active.slice(start, start + length)
        if (riskyContext(window.map((item) => item.line).join(' '))) {
          for (const item of window) dropped.add(item.index)
          changed = true
          break outer
        }
      }
    }
  }
  const output = kept.filter((_, index) => !dropped.has(index)).join('\n').trim()
  // 兜底：任何仍能被整段扫描命中的内容都不注入。
  return riskyContext(output) ? '' : output
}

