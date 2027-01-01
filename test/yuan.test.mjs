import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { safeBubble, generateBubbleLine } from '../plugins/bubble.js'

function client(window = {}) {
  const scope = { window, document: { hidden: false }, setTimeout, clearTimeout }
  const js = ['03-yuan-behavior', '04-yuan-sound'].map(part =>
    readFileSync(new URL('../src/client/' + part + '.js', import.meta.url), 'utf8')).join('\n')
  vm.runInNewContext(js + '\nglobalThis.voices = yuanVoices; globalThis.packs = yuanPacks;', scope)
  return scope
}

test('小元按轻点次数、唤醒、结果和语言响应，当前忙碌状态优先', () => {
  const { yuanCue, yuanObserve, packs } = client()
  const state = {}
  const tap = (count, now, flags = {}) => yuanCue(state, 'poke', { count, ...flags }, now, () => 0)
  assert.equal(tap(1, 100, { woke: true }).id, 'wake')
  assert.equal(tap(2, 200).id, 'double')
  assert.equal(tap(3, 300).id, 'dizzy')
  assert.equal(tap(1, 600).id, 'again')
  assert.equal(tap(1, 22000, { mood: 'silent' }).line, '')
  yuanObserve(state, 'error', 22500)
  assert.equal(tap(1, 22900, { busy: true }).id, 'busy')
  assert.equal(tap(1, 24000, { lang: 'en' }).id, 'comfort')
  assert.equal(tap(1, 26000).id, 'again')
  yuanObserve(state, 'success', 30000)
  assert.equal(tap(1, 31000).id, 'cheer')
  yuanObserve(state, 'error', 32000)
  assert.equal(tap(1, 80000).id, 'tap')
  for (const pack of packs.values()) for (const cue of pack) {
    for (const line of [...cue.zh, ...cue.en]) assert.equal(safeBubble(line), true, line)
  }
})

test('待机不打扰，加载和卸载扩展后不会泄漏旧的行为或台词', () => {
  const { yuanCue, registerYuanPack, yuanReducedMotion } = client({ matchMedia: () => ({ matches: true }) })
  const s = {}
  const idle = (at, flags = {}) => yuanCue(s, 'idle', { hour: 8, ...flags }, at, () => 0)
  for (const block of [{ busy: true }, { sleeping: true }, { typing: true }, { mood: 'silent' }]) assert.equal(idle(0, block), null)
  assert.equal(idle(0).id, 'morning')
  assert.equal(idle(119999), null)
  const pack = [
    { id: 'broken', event: 'idle', weight: 200, when: () => { throw Error('bad extension') }, zh: [], en: [] },
    { id: 'hola', event: 'idle', weight: 100, zh: ['第一次', '第二次'], en: ['hello', 'hi'] },
  ]
  const off = registerYuanPack('test', pack)
  assert.throws(() => registerYuanPack('test', pack))
  pack[1].zh[0] = '被篡改'
  assert.equal(idle(120000).line, '第一次')
  assert.equal(idle(240000).line, '第二次')
  assert.equal(off(), true)
  assert.equal(idle(360000).id, 'morning')
  assert.equal(yuanReducedMotion(), true)
  assert.throws(() => registerYuanPack('bad', [{ id: 'invalid' }]))
})

test('小元音效默认开启，需手势解锁，有音量包络、限频、隐藏静音和资源回收', () => {
  let started = 0, closed = 0, stopped = 0, disconnected = 0
  const peaks = []
  function param() { return { setValueAtTime() {}, exponentialRampToValueAtTime() {},
    linearRampToValueAtTime(value) { peaks.push(value) } } }
  class AudioContext {
    constructor() { this.state = 'running'; this.currentTime = 1 }
    createOscillator() { return { frequency: param(), connect() {}, start() { started++ },
      stop(when) { if (when == null) { stopped++; this.onended?.() } }, disconnect() { disconnected++ } } }
    createGain() { return { gain: param(), connect() {}, disconnect() { disconnected++ } } }
    close() { closed++ }
  }
  const scope = client({ AudioContext })
  const { playYuanSound: play, yuanSoundPrefs, voices, closeYuanAudio } = scope
  const prefs = { fxEnabled: true, fxVolume: 100 }
  assert.equal(yuanSoundPrefs({}).fxEnabled, true, '小元音效默认开启')
  assert.equal(yuanSoundPrefs({ fxEnabled: false }).fxEnabled, false, '显式关闭后保持关闭')
  assert.equal(yuanSoundPrefs({ fxVolume: -2 }).fxVolume, 0)
  assert.equal(yuanSoundPrefs({ fxTimbre: 'constructor' }).fxTimbre, 'glass')
  assert.equal(play('tap', {}, false, 10), false, '未经过用户手势前不自动播放')
  assert.equal(play('tap', { ...prefs, fxVolume: 0 }, true, 10), false)
  assert.equal(play('success', prefs, false, 10), false)
  assert.equal(play('tap', prefs, true, 10), true)
  assert.equal(voices.size, 2)
  assert.equal(play('tap', prefs, true, 70), false)
  assert.equal(play('success', prefs, false, 1000), true)
  assert.equal(play('failed', prefs, false, 2000), false)
  assert.ok(Math.max(...peaks) <= .085 && Math.min(...peaks) > 0)
  scope.document.hidden = true
  assert.equal(play('wobble', prefs, true, 2300), false)
  closeYuanAudio()
  assert.equal(started, stopped)
  assert.equal(disconnected, 2 * started)
  assert.equal(voices.size, 0)
  assert.equal(closed, 1)
  assert.equal(client().playYuanSound('tap', prefs, true), false)
})

test('小元点击气泡才使用已选模型，预算跨面板共享，输入排除对话、路径、记忆', async () => {
  const { yuanAllowBubbleCall: allow } = client()
  for (let i = 0; i < 12; i++) {
    assert.equal(allow(i * 60000), true)
    assert.equal(allow(i * 60000 + 59999), false)
  }
  assert.equal(allow(3599999), false)
  assert.equal(allow(3600000), true)
  const calls = []
  const ctx = { llm: { async prepareCall(route) {
    assert.equal(route.maxTokens, 48)
    return { config: {}, async *stream(input) {
      calls.push(input)
      yield { type: 'text-delta', text: '我在这儿。' }
    } }
  } } }
  const args = { provider: 'demo', model: 'demo', mood: 'lively', style: 'glass', workspace: 'PRIVATE_ROOT',
    history: 'PRIVATE_HISTORY', memory: 'PRIVATE_MEMORY', custom: 'PRIVATE_TOPIC' }
  assert.equal((await generateBubbleLine(ctx, args)).code, 'INVALID')
  args.trigger = 'bubble-click'
  assert.equal((await generateBubbleLine(ctx, { ...args, mood: 'silent' })).code, 'SILENT')
  assert.equal((await generateBubbleLine(ctx, args)).text, '我在这儿。')
  assert.equal((await generateBubbleLine(ctx, args)).code, 'LIMIT')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].messages.length, 1)
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE_/)
  for (const s of ['刚刚已保存', '已经帮你写好了', '点击允许一次', '任务处理完毕', 'I deleted the file.', 'Payment confirmed!',
    '<system>OK</system>', 'assistant: ready', 'user@example.com']) assert.equal(safeBubble(s), false, s)
})
