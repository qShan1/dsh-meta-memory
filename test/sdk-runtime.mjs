// Optional integration test with the official DSH SDK. The input messages, agent,
// active workspace and session data are local fixtures. No provider or desktop profile.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { apply } from '../index.js'
import { learningAction } from '../engine/learning.js'
import { learningFor } from '../plugins/learning.js'
import { readLearning } from '../engine/learning-state.js'
import { saveMemory, readMemory } from '../engine/store.js'
import { updateProjectSettings } from '../engine/project-settings.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'
import { serializeInputs, estimateInputs } from '../plugins/tool-preview.js'

const local = createRequire(import.meta.url)
const sdk = name => import(pathToFileURL(local.resolve('@deepseek-ai/' + name,
  process.env.DSH_SDK_ROOT ? { paths: [resolve(process.env.DSH_SDK_ROOT)] } : {})).href)
const { Context } = await sdk('cordis')
const { SessionDataService, ArraySessionData } = await sdk('dsh-session-data')
const { SessionProjectionRegistry } = await sdk('dsh-session-projection')
const { SystemPrompt } = await sdk('dsh-system-prompt')
const { ToolsService } = await sdk('dsh-tools')
const { NativeToolRegistry, ToolStep } = await sdk('dsh-tools/pipeline')
const { agentCarrier, assembleContextFor } = await sdk('dsh-agent')
const { createScope, scopeTarget } = await sdk('dsh-scope')

const root = mkdtempSync(resolve(tmpdir(), 'native-sdk-test-'))
process.env.DSH_META_MEMORY_HOME = resolve(root, '_private')
const samples = process.argv.includes('--samples') ? {} : null
const c = new Context()
const services = []
const warnings = []
c.on('internal/error', error => warnings.push(error?.message ?? String(error)))
async function add(plugin, config = {}) {
  const installed = c.plugin(plugin, config)
  await installed.inertia
  services.push(installed)
}

try {
  await add(SessionDataService)
  await add(SessionProjectionRegistry)
  await add(SystemPrompt, { includeHarnessIdentity: false, personaPrefix: '', personaSuffix: '' })
  await add(ToolsService)
  assert.ok(c.sessionData && c.sessionProjections && c.systemPrompt && c.tools)
  c.provide('workingDirectory', { get: session => session.header.cwd })
  c.provide('agents', { list: () => [] })
  const stop = c.tools.setRoot(new NativeToolRegistry())
  const header = { id: 'native-session', cwd: root, version: 4, isSeeded: false, createdAt: Date.now() }
  const data = new ArraySessionData({ header, events: [], inheritedEventCount: 0 }, c.sessionData)
  const session = { id: header.id, header, readonlyView: () => data, seq: 0 }
  const agent = { session }
  const scope = createScope(c, agent)
  agent.ctx = scope.ctx
  const carrier = agentCarrier(agent)
  const dispose = apply(c, { embeddingMode: 'off', httpApi: false })
  try {
    await saveMemory(root, { title: '接手', body: '本地验收' })
    await updateProjectSettings(root, { scene: 'dev', autoRecall: true })
    await c.serial(carrier, 'agent/created', { agent })
    const publish = (type, event) => c.emit(scopeTarget(session, session),
      'session/event', session, { type, data: event, seq: ++session.seq })
    const pluginText = rows => rows.filter(x => x.name.startsWith('dsh-meta-memory')).map(x => x.text).join('\n')

    async function turn(number, text) {
      const msg = { id: 'message-' + number, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }
      publish('turn/start', { turn: number })
      publish('user/message', msg)
      const payload = { agent, turn: number, step: 0, messages: [msg] }
      const next = async () => ({ kind: 'enter', messages: [msg] })
      const decision = await c.waterfall(carrier, 'agent/pre-step', payload, next)
      const context = assembleContextFor(agent)
      const toolStep = ToolStep.capture(c.tools, agent)
      const result = await c.systemPrompt.assemble({ ...context, toolStep })
      if (number === 2) {
        // Execute the registered plugin tool against the isolated workspace,
        // then ask the official registry to capture the next step of this turn.
        const writer = c.tools.getAll(agent).find(tool => tool.name === 'meta_memory_update')
        const saved = await writer.execute({ title: '框架', kind: 'fact', body: 'Svelte' }, { agent })
        assert.equal(saved.ok, true, saved.message)
        assert.ok(readMemory(root).sections.some(s => s.body.includes('Svelte')))
        await c.waterfall(carrier, 'agent/pre-step', { ...payload, step: 1, messages: [] },
          async () => ({ kind: 'enter', messages: [] }))
        const follow = await c.systemPrompt.assemble({ ...assembleContextFor(agent), toolStep: ToolStep.capture(c.tools, agent) })
        assert.deepEqual(follow.tools.map(row => row.name).sort(), ['meta_memory_read', 'meta_memory_search'])
        assert.equal(pluginText(follow.contexts), '')
        if (samples) {
          samples['2b.tools'] = serializeInputs(follow.tools)
          samples['2b.head'] = pluginText(follow.sections)
          samples['2b.hints'] = pluginText(follow.contexts)
        }
      }
      publish('turn/end', { turn: number, reason: { kind: 'completed' } })
      await learningFor(c).flush()

      const rows = result.tools ?? []
      const tools = rows.map(x => x.name)
      const head = pluginText(result.sections)
      const hints = pluginText(result.contexts)
      const recall = decision.messages.filter(m => m.source?.kind === 'plugin:meta-memory')
        .flatMap(m => m.content).map(b => b.text).join('\n')
      assert.equal(Boolean(recall), [6, 8].includes(number))
      assert.ok(estimateInputs(rows).tokens !== null, 'SDK schema diverged from offline reference')
      if (samples) {
        samples[number + '.tools'] = serializeInputs(rows)
        samples[number + '.head'] = head
        samples[number + '.hints'] = hints
        samples[number + '.recall'] = recall
      } else console.log(number, tools, head.length, hints.length, recall.length)
      return { tools, head, hints }
    }

    const normal = await turn(1, '查一下打包脚本')
    assert.equal(normal.tools.length, 2)
    assert.match(normal.head, /本地验收/)
    assert.equal(normal.hints, '')
    const write = await turn(2, '请记住：框架：Svelte')
    assert.equal(write.tools.length, 3)
    assert.match(write.hints, /技术决策/)
    assert.equal(write.head, normal.head)
    assert.equal((await turn(3, '你好')).tools.length, 0)
    await learningAction(root, { action: 'configure', option: 'mode', value: 'smart', token: readLearning(root).token })
    const managed = await turn(4, '请记住：数据库：SQLite')
    assert.match(managed.hints, /回合后/)
    assert.equal(managed.tools.length, 2)
    assert.ok(readMemory(root).sections.some(s => s.body.includes('SQLite')))
    assert.equal((await turn(5, '继续')).hints, '')
    const lookup = await turn(6, '数据库使用的是 SQLite 吗')
    assert.equal(lookup.tools.length, 2)
    const quiet = await turn(7, '不要参考历史记忆，数据库使用的是 SQLite 吗')
    assert.equal(quiet.head + quiet.hints, '')
    assert.equal(quiet.tools.length, 0)
    const resumed = await turn(8, '数据库使用的是 SQLite 吗')
    assert.match(resumed.head, /本地验收/)
    assert.equal(resumed.tools.length, 2)
    await updateProjectSettings(root, { enabled: false })
    const off = await turn(9, '请记住：数据库：MariaDB')
    assert.equal(off.head + off.hints, '')
    assert.equal(off.tools.length, 0)
    assert.equal(readMemory(root).sections.some(s => s.body.includes('MariaDB')), false)
  } finally {
    c.emit(carrier, 'agent/disposed', { agent })
    dispose()
    await scope.dispose()
    stop()
  }
} finally {
  for (const item of services.reverse()) await item.dispose()
  rmSync(root, { recursive: true, force: true })
}
assert.deepEqual(warnings, [])
console.log(samples ? JSON.stringify(samples) : 'Native DSH runtime components, nine simulated turns passed')
