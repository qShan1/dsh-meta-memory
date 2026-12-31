// 面板 HTTP 路由共享工具：请求体解析、工作区解析、状态组装与失败响应。

import { existsSync } from 'node:fs'
import { readMemory } from '../engine/store.js'
import { reviewMemory } from '../engine/review.js'
import { configSnapshot } from '../engine/config.js'
import { habitsRoot, readHabits, readProjectHabits } from '../engine/habits.js'
import { readProjectSettings } from '../engine/project-settings.js'
import { readAgentRules } from '../engine/rules.js'
import { isWorkspaceTrusted } from '../engine/workspace-trust.js'
import { readHiddenWorkspaces, isHiddenWorkspace } from '../engine/hidden-workspaces.js'
import {
  knownWorkspaces, rememberWorkspace, resolveRequestWorkspace, defaultWorkspace, workspaceKey,
} from '../engine/host.js'

export function previewOf(body) {
  const flat = String(body ?? '').replace(/\s+/g, ' ').trim()
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat
}

export function statusOf(config) {
  return configSnapshot(config)
}

export function habitsInfo(config) {
  try {
    const habits = readHabits(habitsRoot())
    return { enabled: config.autoHabits === true, exists: habits.exists, chars: habits.chars }
  } catch {
    return { enabled: config.autoHabits === true, exists: false, chars: 0 }
  }
}

export function projectHabitsInfo(root, projectSettings) {
  const enabled = projectSettings?.autoHabits === true
  try {
    const habits = readProjectHabits(root)
    return { enabled, exists: habits.exists, chars: habits.chars }
  } catch {
    return { enabled, exists: false, chars: 0 }
  }
}

export async function readJsonBody(req) {
  let raw = ''
  if (req !== null && typeof req === 'object' && typeof req[Symbol.asyncIterator] === 'function') {
    for await (const chunk of req) {
      raw += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
      if (raw.length > 100000) return { error: '请求内容过大。' }
    }
  } else if (typeof req?.body === 'string') {
    raw = req.body
  }
  if (raw.trim() === '') return { error: '请求体为空。' }
  try {
    return { value: JSON.parse(raw) }
  } catch {
    return { error: '设置内容不是合法的 JSON。' }
  }
}

export function sameWorkspace(a, b) {
  const left = workspaceKey(a)
  return left !== '' && left === workspaceKey(b)
}

/** 总控台目录：活跃会话项目 + 最近用过的项目；默认目录只有在确实已有记忆时才列入，避免把 DSH profile 当项目。 */
export function hubPayload(ctx, config) {
  // 工作目录被删或移动后，DSH 的持久工作区登记表可能仍残留旧路径；总控不再展示已不存在的目录。
  // 用户主动从列表移除的项目保存在本机隐藏名单，只影响总控展示，不删除文件或 DSH 登记。
  const hidden = readHiddenWorkspaces()
  const roots = knownWorkspaces(ctx).filter((root) => existsSync(root) && !isHiddenWorkspace(root, hidden))
  const fallback = defaultWorkspace(ctx)
  if (fallback !== '' && !roots.some((root) => sameWorkspace(root, fallback)) && readMemory(fallback).exists && !isHiddenWorkspace(fallback, hidden)) {
    roots.push(fallback)
  }
  const projects = roots.map((root) => {
    rememberWorkspace(ctx, root)
    const memory = readMemory(root)
    const review = reviewMemory(memory)
    const projectSettings = readProjectSettings(root)
    const state = memory.unreadable
      ? 'error'
      : !memory.exists
        ? 'missing'
        : memory.sections.length === 0
          ? 'empty'
          : 'ready'
    return {
      workspace: root,
      state,
      exists: memory.exists,
      layout: memory.layout,
      entries: memory.sections.length,
      chars: memory.chars,
      totalLines: memory.totalLines,
      updatedAt: memory.updatedAt,
      trusted: isWorkspaceTrusted(root),
      sections: memory.sections.map((section) => ({
        title: section.title,
        lines: section.lines,
        chars: section.chars,
        updatedAt: section.updatedAt ?? 0,
      })),
      issues: review.issues.map((issue) => issue.code),
      review: {
        count: review.issues.length,
        issues: review.issues.map((issue) => ({ code: issue.code, label: issue.label })),
      },
      projectSettings,
      projectHabits: projectHabitsInfo(root, projectSettings),
    }
  })
  return {
    ok: true,
    scope: 'hub',
    status: statusOf(config),
    habits: habitsInfo(config),
    rules: { global: readAgentRules('').global },
    hiddenCount: hidden.length,
    projects,
  }
}

export function failure(status, code, message) {
  return [status, { ok: false, code, message }]
}

export function objectPayload(value) {
  return value !== null && typeof value === 'object' ? value : {}
}

export function workspaceOrFailure(ctx, query, { remember = true } = {}) {
  const root = resolveRequestWorkspace(ctx, { session: query.get('session'), workspace: query.get('workspace') })
  if (root === null) return { reply: failure(409, 'WORKSPACE_UNKNOWN', '该项目不在当前会话列表里，请从会话或设置里重新打开面板。') }
  if (root === '') return { reply: failure(409, 'WORKSPACE_UNRESOLVED', '无法确定项目目录：还没有活跃会话，也没有默认工作目录。') }
  if (remember) rememberWorkspace(ctx, root)
  return { root }
}

export async function jsonBodyOrFailure(req) {
  const body = await readJsonBody(req)
  if (body.error !== undefined) return { reply: failure(400, 'BAD_REQUEST', body.error) }
  return { value: body.value }
}

export function failedSave(saved, statusByCode, fallbackStatus) {
  const status = statusByCode[saved.code] ?? fallbackStatus
  return failure(status, saved.code, saved.message)
}
