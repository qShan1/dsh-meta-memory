#!/usr/bin/env node
// 零依赖构建：把 src/client/*.js 片段按文件名顺序拼回宿主加载的单文件 client.js。
// 用法：node scripts/build-client.mjs [--check]

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptFile = fileURLToPath(import.meta.url)
const root = resolve(dirname(scriptFile), '..')
const sourceDir = join(root, 'src', 'client')
const outputFile = join(root, 'client.js')
const FRAGMENT_RE = /^(\d{2})-[a-z0-9-]+\.js$/

export function buildClient() {
  if (!existsSync(sourceDir)) throw new Error(`客户端源目录不存在：${sourceDir}`)
  const candidates = readdirSync(sourceDir).filter((name) => name.endsWith('.js')).sort()
  if (candidates.length === 0) throw new Error(`客户端源目录没有片段：${sourceDir}`)
  const invalid = candidates.filter((name) => !FRAGMENT_RE.test(name))
  if (invalid.length > 0) throw new Error(`客户端源目录有命名不规范的片段：${invalid.join(', ')}`)
  const prefixes = new Map()
  for (const name of candidates) {
    const prefix = name.slice(0, 2)
    if (prefixes.has(prefix)) {
      throw new Error(`客户端片段序号重复：${prefixes.get(prefix)} 与 ${name}`)
    }
    prefixes.set(prefix, name)
  }
  const content = candidates.map((name) => readFileSync(join(sourceDir, name), 'utf8')).join('')
  return { files: candidates, content }
}

function main() {
  const { files, content } = buildClient()
  const checkOnly = process.argv.includes('--check')
  if (checkOnly) {
    const current = existsSync(outputFile) ? readFileSync(outputFile, 'utf8') : ''
    if (current !== content) {
      console.error(`client.js 不是最新构建结果，请运行 node scripts/build-client.mjs`)
      process.exit(1)
    }
    console.log(`client.js 已是最新（${files.length} 个片段，${Buffer.byteLength(content)} 字节）`)
    return
  }
  writeFileSync(outputFile, content, 'utf8')
  console.log(`已生成 client.js（${files.length} 个片段，${Buffer.byteLength(content)} 字节）`)
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(scriptFile)) main()