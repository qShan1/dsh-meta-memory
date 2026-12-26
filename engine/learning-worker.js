// Each job exits after one bounded batch. No timers survive plugin disposal.
import { parentPort, workerData } from 'node:worker_threads'
import { learningAction, processTurns } from './learning.js'

if (parentPort && workerData?.type === 'meta-memory') {
  const { root, turns, input, options, flag } = workerData
  const stopped = () => Atomics.load(flag, 0) !== 0
  try {
    const result = turns
      ? await processTurns(root, turns, options.budget, Date.now(), stopped)
      : await learningAction(root, input, options)
    parentPort.postMessage(result)
  } catch (error) {
    parentPort.postMessage({ ok: false, code: error?.code === 'LOCK_TIMEOUT' ? 'BUSY' : 'LOCAL_ERROR' })
  }
}

