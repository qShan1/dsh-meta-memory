// A small, explainable equivalence relation. Keep values case-sensitive (e.g. identifiers).
import { numericSkeleton } from './review.js'

export const nameKey = value => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
const valueKey = value => value.trim().replace(/[。！!]$/u, '').replace(/(\d)\s+(?=秒|毫秒|分钟|小时|天|ms\b|s\b|MB\b|GB\b)/gu, '$1')
const keyValue = /^([^:：=，,。；;\n]{2,48}?)(?:\s*[:：=]\s*|\s*(?:统一为|设置为|改成|更新为|固定为|默认是|默认用|统一使用|改为|设为|必须是|改用|使用|采用|选择|换成|为(?=\s*[\d#])|是(?=\s*[^,，]))\s*|\s+(?:is set to|is fixed at|is now|changed to)\s+)(.+)$/iu
const measurable = /(?:端口|版本|超时|时长|延迟|上限|下限|阈值|限制|数据库|框架|域名|包管理器|语言|有效期|保留期|重试次数|间隔|分支|预算|环境|路径|服务地址|编码|负责人|品牌色|主色|字号|字重|字体|圆角|主色调|测试命令|构建命令|启动命令|接口前缀|回复语言|称呼|timeout|port|version|database|limit|interval|threshold|branch|runtime)$/iu

export function lineFact(raw) {
  const line = raw.trim().replace(/^[-*]\s+/u, '')
  if (line.length < 3 || line.length > 400 || /^(?:[>#]|\d+[.)、]|https?:\/\/)/iu.test(line)) return null
  const name = line.match(/^(?:以后|今后|一直|平时)?(?:请|都|可以)?(?:叫我|称呼我为?|call me\s+)\s*([^，,。.!！\s]{2,24})[。.!！]?$/iu)
  if (name) return { key: '称呼', value: name[1], certain: true }
  const language = line.match(/^(?:以后|今后|一直|默认)?(?:每次|都|请|只|回复我?|回答我?|一律|统一|使用|用|以|\s)*(中文|英文|英语|日语|德语|法语|简体中文|繁体中文)(?:回复我?|回答我?|交流|沟通|输出)?[。！!]?$/u)
  if (language) return { key: '回复语言', value: language[1], certain: true }
  const match = line.match(keyValue)
  if (match) {
    const key = nameKey(match[1])
    if (!key || /^(?:类型|kind|说明|备注|注意|例如|示例|项目|团队|我们|以后|默认|这个项目|目标|下一步|we|the project)$/iu.test(key)) return null
    return { key, value: valueKey(match[2]), certain: measurable.test(key) }
  }
  const skeleton = numericSkeleton(nameKey(line))
  return skeleton ? { key: skeleton, value: valueKey(line), certain: true } : null
}

export function conflictKey(scope, raw) {
  const f = lineFact(raw)
  if (f?.certain) return { key: JSON.stringify([nameKey(scope), f.key]), value: f.value }
  const text = raw.trim().replace(/^[-*]\s+/u, '')
  const skeleton = text.length <= 400 && numericSkeleton(nameKey(text))
  return skeleton ? { key: JSON.stringify([nameKey(scope), skeleton]), value: valueKey(text) } : null
}

