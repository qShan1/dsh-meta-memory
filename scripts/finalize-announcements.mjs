#!/usr/bin/env node
// 发布前收敛当前版本公告标题：把「更新」改为「已发布」，让 npm 包内公告与仓库 main 一致。
// 内部维护版本没有对应公告条目时直接跳过；脚本可重复执行。
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function finalizeZh(value) {
  if (typeof value !== 'string' || value.includes('已发布')) return value
  return value.replace(/更新(\s*)$/, '已发布$1')
}

function finalizeEn(value) {
  if (typeof value !== 'string' || /\breleased\b/i.test(value)) return value
  return value.replace(/\b(?:update|updated)\b(\s*)$/i, 'released$1')
}

/** 纯函数：把当前版本公告条目的中英文标题收敛为已发布。 */
export function finalizeAnnouncementsData(data, version) {
  const items = Array.isArray(data?.items) ? data.items : []
  const item = items.find((entry) => entry && (entry.version === version || entry.id === version))
  if (!item) return { found: false, changed: false }
  if (!item.title || typeof item.title !== 'object') return { found: true, changed: false }
  const zh = finalizeZh(item.title.zh)
  const en = finalizeEn(item.title.en)
  const changed = zh !== item.title.zh || en !== item.title.en
  if (changed) item.title = { ...item.title, zh, en }
  return { found: true, changed }
}

/** 读取并原地更新 announcements.json；返回是否命中与是否改动。 */
export function finalizeAnnouncementsFile(file, version) {
  if (!existsSync(file)) return { found: false, changed: false }
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const result = finalizeAnnouncementsData(data, version)
  if (result.changed) writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  return result
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const version = String(process.argv[2] || JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version).trim()
  const file = join(root, 'announcements.json')
  const result = finalizeAnnouncementsFile(file, version)
  if (!result.found) {
    console.log(`v${version} 没有公告条目（内部维护），跳过公告标题收敛。`)
    return
  }
  console.log(result.changed ? `v${version} 公告标题已收敛为已发布。` : `v${version} 公告标题已是最终态。`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
