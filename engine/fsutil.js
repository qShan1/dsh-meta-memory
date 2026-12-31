// 文件写入基础设施：临时文件原子替换、失败回滚与跨进程锁。
// 锁文件放在系统临时目录，按记忆根路径哈希隔离；不抢占活跃锁，超时直接报错。

import { randomBytes } from 'node:crypto'
import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { sha1 } from './format.js'

export const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/** 检查 root 内 target 的路径分量，返回第一个符号链接路径；相对路径必须先 join(root, ...)。 */
export function symlinkPathIn(root, target) {
  const base = resolve(String(root ?? ''))
  const full = resolve(String(target ?? ''))
  const rel = relative(base, full)
  if (rel === '' || rel === '.' || rel.startsWith('..') || isAbsolute(rel)) return null
  let current = base
  for (const part of rel.split(/[\\/]+/u)) {
    if (part === '') continue
    current = join(current, part)
    try {
      if (lstatSync(current).isSymbolicLink()) return current
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return null
      return null
    }
  }
  return null
}

/** root 内路径（含中间目录和目标本身）是否包含符号链接。 */
export function hasSymlinkPath(root, target) {
  return symlinkPathIn(root, target) !== null
}

/** 拒绝跟随项目目录内的符号链接，抛出 code=SYMLINK_REFUSED。 */
export function assertNoSymlinkPath(root, target) {
  const hit = symlinkPathIn(root, target)
  if (hit !== null) {
    const error = new Error('记忆路径包含符号链接，已拒绝跟随读写。')
    error.code = 'SYMLINK_REFUSED'
    error.path = hit
    throw error
  }
}

export function atomicWrite(path, text, mode = 0o666) {
  mkdirSync(dirname(path), { recursive: true })
  const temp = `${path}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`
  try {
    writeFileSync(temp, text, { encoding: 'utf8', mode, flag: 'wx' })
    for (let attempt = 0; ; attempt += 1) {
      try {
        renameSync(temp, path)
        break
      } catch (error) {
        if (attempt < 2 && ['EPERM', 'EBUSY', 'EACCES'].includes(error?.code)) { sleepSync(8); continue }
        throw error
      }
    }
  } catch (error) {
    try { unlinkSync(temp) } catch { /* 已清理 */ }
    throw error
  }
}

export function rollbackFiles(backups) {
  for (const item of backups.reverse()) {
    try {
      if (item.text === null) unlinkSync(item.path)
      else atomicWrite(item.path, item.text)
    } catch { /* 尽力回滚 */ }
  }
}

function alive(pid) {
  try { process.kill(pid, 0); return true } catch (error) { return error?.code === 'EPERM' }
}

const heldLocks = new Set()

/** 当前进程是否已经持有该项目根目录的锁（用于读取路径避免重入死锁）。 */
export function isLockHeld(root) {
  return heldLocks.has(lockPathOf(root))
}

/** 同一项目目录的不同写法（相对路径、尾斜杠、Windows 大小写）共用一把锁。 */
export function lockPathOf(root) {
  const full = resolve(String(root ?? ''))
  const key = process.platform === 'win32' ? full.toLowerCase() : full
  return join(tmpdir(), `dsh-memory-${sha1(key)}.lock`)
}

const LOCK_STALE_MS = 200

function lockPid(content) {
  const m = /^(\d+):\d+:.+$/.exec(String(content ?? '').trim())
  if (m === null) return null
  const pid = Number(m[1])
  return Number.isFinite(pid) && pid > 0 ? pid : null
}

function staleUnwrittenLock(lock) {
  try {
    const st = statSync(lock, { throwIfNoEntry: false })
    return st !== undefined && Date.now() - st.mtimeMs > LOCK_STALE_MS
  } catch {
    return false
  }
}

/** 跨进程锁：临时目录里的独占锁文件，持有者已退出或残留空锁/损坏锁过宽限期后回收；超时直接失败。 */
export async function withLock(root, fn) {
  const lock = lockPathOf(root)
  const token = `${process.pid}:${Date.now()}:${randomBytes(6).toString('hex')}`
  const deadline = Date.now() + 1500
  let acquired = false
  for (;;) {
    try {
      const fd = openSync(lock, 'wx')
      try { writeFileSync(fd, token) } finally { closeSync(fd) }
      acquired = true
      break
    } catch (error) {
      // Windows can report access denied while another process closes a deleted lock.
      if (process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error?.code) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        continue
      }
      if (error?.code !== 'EEXIST') throw error
      try {
        const pid = lockPid(readFileSync(lock, 'utf8'))
        if (pid !== null) {
          if (!alive(pid)) { unlinkSync(lock); continue }
        } else if (staleUnwrittenLock(lock)) {
          unlinkSync(lock)
          continue
        }
      } catch (error2) {
        if (error2?.code === 'ENOENT') continue
        /* 锁刚好被释放或暂时不可读，重试 */
      }
      if (Date.now() > deadline) {
        const busy = new Error('另一个窗口正在写入记忆，请稍后重试。')
        busy.code = 'LOCK_TIMEOUT'
        throw busy
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }
  try {
    heldLocks.add(lock)
    return await fn()
  } finally {
    if (acquired) {
      heldLocks.delete(lock)
      try {
        if (readFileSync(lock, 'utf8') === token) unlinkSync(lock)
      } catch { /* 已释放 */ }
    }
  }
}

const SLEEP_CELL = new Int32Array(new SharedArrayBuffer(4))

/** 同步版跨进程锁：供同步的小状态 JSON 读改写使用，短暂自旋等待，超时抛 LOCK_TIMEOUT。 */
export function withLockSync(root, fn) {
  const lock = lockPathOf(root)
  const token = `${process.pid}:${Date.now()}:${randomBytes(6).toString('hex')}`
  const deadline = Date.now() + 1000
  let acquired = false
  for (;;) {
    try {
      const fd = openSync(lock, 'wx')
      try { writeFileSync(fd, token) } finally { closeSync(fd) }
      acquired = true
      break
    } catch (error) {
      if (error?.code !== 'EEXIST' && !(process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error?.code))) throw error
      try {
        if (error?.code === 'EEXIST') {
          const pid = lockPid(readFileSync(lock, 'utf8'))
          if (pid !== null) {
            if (!alive(pid)) { unlinkSync(lock); continue }
          } else if (staleUnwrittenLock(lock)) {
            unlinkSync(lock)
            continue
          }
        }
      } catch (inner) {
        if (inner?.code === 'ENOENT') continue
      }
      if (Date.now() > deadline) {
        const busy = new Error('另一个窗口正在写入记忆，请稍后重试。')
        busy.code = 'LOCK_TIMEOUT'
        throw busy
      }
      Atomics.wait(SLEEP_CELL, 0, 0, 8)
    }
  }
  try {
    heldLocks.add(lock)
    return fn()
  } finally {
    if (acquired) {
      heldLocks.delete(lock)
      try {
        if (readFileSync(lock, 'utf8') === token) unlinkSync(lock)
      } catch { /* 已释放 */ }
    }
  }
}