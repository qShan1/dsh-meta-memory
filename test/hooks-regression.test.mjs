// 回归测试：防止 Hook 嵌套调用，以及公告弹窗关闭残留 modal inert。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function stripJsNoise(input) {
  let out = ''
  let i = 0
  let state = 'code'
  while (i < input.length) {
    const c = input[i]
    const n = input[i + 1]
    if (state === 'code') {
      if (c === '/' && n === '/') { state = 'line'; i += 2; continue }
      if (c === '/' && n === '*') { state = 'block'; i += 2; continue }
      if (c === "'" || c === '"' || c === '`') { state = c; i += 1; continue }
      out += c
      i += 1
      continue
    }
    if (state === 'line') {
      if (c === '\n') { state = 'code'; out += c }
      i += 1
      continue
    }
    if (state === 'block') {
      if (c === '*' && n === '/') { state = 'code'; i += 2 } else i += 1
      continue
    }
    if (c === '\\') { i += 2; continue }
    if (c === state) state = 'code'
    i += 1
  }
  return out
}

function nestedEffectHookCalls(text) {
  const code = stripJsNoise(text)
  const hits = []
  const marker = 'useEffect('
  let at = code.indexOf(marker)
  while (at >= 0) {
    const arrow = code.indexOf('=>', at + marker.length)
    if (arrow < 0) break
    const open = code.indexOf('{', arrow)
    if (open < 0) break
    let depth = 0
    let close = -1
    for (let i = open; i < code.length; i += 1) {
      if (code[i] === '{') depth += 1
      else if (code[i] === '}') {
        depth -= 1
        if (depth === 0) { close = i; break }
      }
    }
    if (close > open) {
      const body = code.slice(open + 1, close)
      const nested = /\buse(?:State|Effect|Ref|Callback|Memo|Reducer|Context|LayoutEffect)\s*\(/.exec(body)
      if (nested) hits.push(nested[0])
    }
    at = code.indexOf(marker, at + marker.length)
  }
  return hits
}

test('前端回归：Hook 调用不嵌套在 Effect 回调内', () => {
  const clientDir = join(root, 'src', 'client')
  const files = readdirSync(clientDir).filter((name) => name.endsWith('.js'))
  for (const file of files) {
    const text = readFileSync(join(clientDir, file), 'utf8')
    assert.deepEqual(nestedEffectHookCalls(text), [], `${file} 不应在 useEffect 回调内再次调用 Hook`)
  }
  const built = readFileSync(join(root, 'client.js'), 'utf8')
  assert.deepEqual(nestedEffectHookCalls(built), [], '构建产物 client.js 不应在 useEffect 回调内再次调用 Hook')
})

test('前端回归：关闭公告弹窗先调用 dialog.close() 再卸载', () => {
  const built = readFileSync(join(root, 'client.js'), 'utf8')
  const popupStart = built.indexOf('function AnnouncementPopup')
  assert.ok(popupStart >= 0)
  const closeAt = built.indexOf('const close = useCallback', popupStart)
  assert.ok(closeAt >= 0)
  const closeEnd = built.indexOf('}, [])', closeAt)
  assert.ok(closeEnd > closeAt)
  const closeBlock = built.slice(closeAt, closeEnd)
  assert.ok(closeBlock.includes('dialog.close()'), '关闭回调应显式退出模态弹窗')
  assert.ok(closeBlock.indexOf('dialog.close()') < closeBlock.indexOf('setPopup(null)'), '应先 dialog.close() 再 setPopup(null)')
})