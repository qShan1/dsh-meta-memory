// 把微信、支付宝赞赏二维码图片嵌入 client.js（离线可用，不增加 HTTP 接口）。
// 用法：node scripts/embed-support-qr.mjs [微信图片路径] [支付宝图片路径]
// 默认读取 assets/reward-qr-wechat.jpg 与 assets/reward-qr-alipay.jpg，也支持 png/jpg/jpeg/webp/svg；
// 建议使用裁剪后的方形二维码图片，并控制在 420×420 左右以兼顾清晰度与体积。

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const pluginDir = resolve(scriptDir, '..')
const clientFile = resolve(pluginDir, 'client.js')
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' }
const MAX_BYTES = 512 * 1024

const targets = [
  {
    label: '微信',
    constant: 'REWARD_QR_WECHAT_DATA_URL',
    file: resolve(process.argv[2] ?? resolve(pluginDir, 'assets', 'reward-qr-wechat.jpg')),
  },
  {
    label: '支付宝',
    constant: 'REWARD_QR_ALIPAY_DATA_URL',
    file: resolve(process.argv[3] ?? resolve(pluginDir, 'assets', 'reward-qr-alipay.jpg')),
  },
]

let source = readFileSync(clientFile, 'utf8')
let changed = false

for (const target of targets) {
  if (!existsSync(target.file)) {
    console.error(`[meta-memory] 找不到${target.label}赞赏二维码图片：${target.file}`)
    process.exit(1)
  }
  const bytes = readFileSync(target.file)
  if (bytes.length === 0) {
    console.error(`[meta-memory] ${target.label}赞赏二维码图片为空。`)
    process.exit(1)
  }
  if (bytes.length > MAX_BYTES) {
    console.error(`[meta-memory] ${target.label}赞赏二维码图片过大（${(bytes.length / 1024).toFixed(1)} KB），请压缩到 512 KB 以内。`)
    process.exit(1)
  }
  const mime = MIME[extname(target.file).toLowerCase()]
  if (!mime) {
    console.error(`[meta-memory] ${target.label}图片仅支持 png、jpg、jpeg、webp、svg。`)
    process.exit(1)
  }
  const pattern = new RegExp(`(const ${target.constant} = ')[^']*(')`)
  if (!pattern.test(source)) {
    console.error(`[meta-memory] client.js 中找不到 ${target.constant} 常量。`)
    process.exit(1)
  }
  const dataUrl = `data:${mime};base64,${bytes.toString('base64')}`
  const next = source.replace(pattern, `$1${dataUrl}$2`)
  if (next !== source) changed = true
  source = next
  console.log(`[meta-memory] 已处理${target.label}赞赏二维码：${target.file}（${bytes.length} 字节，${mime}）`)
}

if (!changed) {
  console.log('[meta-memory] 赞赏二维码未变化。')
} else {
  writeFileSync(clientFile, source, 'utf8')
  console.log(`[meta-memory] 已写入 ${clientFile}`)
}