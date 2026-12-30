// Consent lives outside the checkout. A cloned repository cannot opt a user in.
import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync, statSync, unlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { habitsRoot } from './habits.js'
import { digest } from './extract.js'
import { atomicWrite, withLock } from './fsutil.js'

export const MODES = Object.freeze(['off', 'review', 'auto', 'smart'])
export const QUEUE_LIMIT = 60
export const CASE_LIMIT = 40
export const DAY = 86_400_000
export const STATE_LIMIT = 3 * 1024 * 1024
export function learningPath(root) {
  const real = realpathSync.native(resolve(root))
  const stat = statSync(real, { bigint: true })
  if (!stat.isDirectory()) throw Error('INVALID_WORKSPACE')
  const key = digest([process.platform === 'win32' ? real.toLowerCase() : real, String(stat.dev), String(stat.ino)])
  return join(habitsRoot(), 'learning', key + '.json')
}

export function initialLearning() {
  return {
    schema: 1, token: 'empty', generation: '', mode: 'off', handling: 'smart', background: false, evaluation: false, model: null,
    seen: [], groups: [], activity: [], ignored: [], pending: [], cases: [], runs: [], changes: [], delivery: [], report: null,
    stats: { turns: 0, candidates: 0, repeated: 0, accepted: 0, rejected: 0, auto: 0, declined: 0, modelSkipped: 0, expired: 0,
      overflow: 0, modelCalls: 0, modelTokens: 0, modelReported: 0, modelFallbacks: 0, lastTurn: 0, lastError: '' },
  }
}

function readState(path) {
  let st
  try { st = lstatSync(path) } catch (err) {
    if (err?.code === 'ENOENT') return initialLearning()
    throw err
  }
  if (st.isFile() && st.size <= STATE_LIMIT) {
    try {
      const raw = JSON.parse(readFileSync(path, 'utf8'))
      const { integrity, ...state } = raw
      if (raw.schema === 1 && MODES.includes(raw.mode) && ['review', 'smart'].includes(raw.handling) && typeof raw.background === 'boolean' && typeof raw.evaluation === 'boolean'
          && typeof raw.generation === 'string' && raw.stats && Array.isArray(raw.pending)
          && Array.isArray(raw.cases) && integrity === digest(state)) return state
    } catch { /* A damaged state is read-only until the user resets it. */ }
  }
  return { ...initialLearning(), broken: true, token: 'broken-' + digest([st.size, st.mtimeMs]) }
}

export function readLearning(root) {
  return readState(learningPath(root))
}

/** 学习 worker 失败时把错误码写进统计，面板可展示；状态已损坏或落盘失败时静默失败。 */
export async function noteLearningFailure(root, code = 'LOCAL_ERROR') {
  try {
    return await transactLearning(root, (state) => {
      state.stats.lastError = String(code || 'LOCAL_ERROR').slice(0, 32)
      return { save: true, preserveToken: true, value: true }
    })
  } catch {
    return false
  }
}

export async function transactLearning(root, fn) {
  const path = learningPath(root)
  return withLock(path, async () => {
    const state = readState(path)
    const result = await fn(state)
    if (result?.reset) {
      try { unlinkSync(path) } catch (err) { if (err?.code !== 'ENOENT') throw err }
    } else if (result?.save && !state.broken) {
      if (!result.preserveToken) state.token = randomUUID()
      const data = JSON.stringify({ ...state, integrity: digest(state) })
      if (Buffer.byteLength(data) > STATE_LIMIT) throw Error('STATE_LIMIT')
      atomicWrite(path, data, 0o600)
    }
    return result?.value
  })
}

