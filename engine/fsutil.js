// 文件写入基础设施：临时文件原子替换、失败回滚与跨进程锁。
// 锁文件放在系统临时目录，按记忆根路径哈希隔离；不抢占活跃锁，超时直接报错。

import { randomBytes } from 'node:crypto'
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { sha1 } from './format.js'

export const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

export function atomicWrite(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  const temp = `${path}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`
  try {
    writeFileSync(temp, text, 'utf8')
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
  try { process.kill(pid, 0); return true } catch { return false }
}

/** 跨进程锁：临时目录里的独占锁文件，持有者已退出则回收；超时直接失败，不抢活跃锁。 */
export async function withLock(root, fn) {
  const lock = join(tmpdir(), `dsh-memory-${sha1(String(root))}.lock`)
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
      if (error?.code !== 'EEXIST') throw error
      try {
        const content = readFileSync(lock, 'utf8')
        const pid = Number.parseInt(content.split(':')[0], 10)
        if (Number.isFinite(pid) && pid > 0 && !alive(pid)) { unlinkSync(lock); continue }
      } catch { /* 锁刚好被释放或不可读，重试 */ }
      if (Date.now() > deadline) {
        const busy = new Error('另一个窗口正在写入记忆，请稍后重试。')
        busy.code = 'LOCK_TIMEOUT'
        throw busy
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }
  try {
    return await fn()
  } finally {
    if (acquired) {
      try {
        if (readFileSync(lock, 'utf8') === token) unlinkSync(lock)
      } catch { /* 已释放 */ }
    }
  }
}