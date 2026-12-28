import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  getSessionOverride, readSessionOverrides, sessionOverridesPath, setSessionOverride,
} from '../engine/session-overrides.js'

test('会话覆盖：按会话保存开关，可读回，未知会话返回空', () => {
  const root = mkdtempSync(join(tmpdir(), 'fm-session-override-'))
  try {
    assert.equal(getSessionOverride(root, 'abc'), null)
    const set = setSessionOverride(root, 'abc', { autoRecall: false }, 1000)
    assert.equal(set.ok, true)
    assert.deepEqual(getSessionOverride(root, 'abc'), { autoRecall: false, updatedAt: 1000 })
    setSessionOverride(root, 'abc', { autoRecall: true }, 2000)
    assert.deepEqual(getSessionOverride(root, 'abc'), { autoRecall: true, updatedAt: 2000 })
    assert.equal(Object.keys(readSessionOverrides(root)).length, 1)
    assert.match(sessionOverridesPath(root), /session-overrides\.json$/)
    assert.equal(setSessionOverride(root, '', { autoRecall: false }).ok, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})