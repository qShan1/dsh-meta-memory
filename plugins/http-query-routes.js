// 面板只读 GET 查询：概览、章节、历史与注入预览的数据组装。

import { existsSync } from 'node:fs'
import { readMemory, MEMORY_FILE, HANDOFF_TITLE, SHARD_DIR, isHandoffTitle } from '../engine/store.js'
import { parseBoundaryMeta, isReviewDue } from '../engine/boundaries.js'
import { relatedEntries } from '../engine/search.js'
import { buildMemoryGraph } from '../engine/graph.js'
import { reviewMemory } from '../engine/review.js'
import { listHistory, readHistorySnapshot, diffMemorySections, HISTORY_LIMIT, pruneHistory } from '../engine/history.js'
import { hasProjectFiles, readProjectSettings } from '../engine/project-settings.js'
import { readAgentRules } from '../engine/rules.js'
import { listWorkspaces } from '../engine/host.js'
import { previewProjectInjection } from './inject.js'
import { previewOf, statusOf, habitsInfo, projectHabitsInfo } from './http-shared.js'
import { detectBadEntries, readQuarantine } from '../engine/quarantine.js'
import { retentionPercent, halfLifeDays } from '../engine/forgetting.js'
import { recallLedger } from '../engine/recall-trace.js'
import { tidyReport } from '../engine/maintenance.js'
import { splitAnnotatedConflicts } from '../engine/conflicts.js'

function dateOfMs(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n <= 0) return ''
  const d = new Date(n)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 只读 GET 查询处理表：path → ({ root, query }) => [status, payload] */
export function queryRoutes(ctx, config) {
  return {
    '/overview': ({ root }) => {
      const memory = readMemory(root)
      const review = reviewMemory(memory)
      const split = splitAnnotatedConflicts(root, review.conflicts)
      const keptBothCount = split.annotated.length
      const reviewView = keptBothCount > 0
        ? {
          ...review,
          conflicts: split.pending,
          issues: split.pending.length === 0 ? review.issues.filter((issue) => issue?.code !== 'conflicting_values') : review.issues,
        }
        : review
      const handoffSection = memory.sections.find((section) => isHandoffTitle(section.title))
      const handoff = handoffSection?.body ?? ''
      const projectSettings = readProjectSettings(root)
      const quarantineDetected = detectBadEntries(memory)
      const quarantineItems = readQuarantine(root)
      return [200, {
        ok: true,
        revision: memory.revision,
        workspace: root,
        quarantine: {
          count: quarantineDetected.length,
          items: quarantineDetected,
          stored: quarantineItems.map((item) => ({ id: item.id, title: item.title, reason: item.reason, label: item.label, quarantinedAt: item.quarantinedAt })),
        },
        recallLedger: recallLedger(root),
        tidyReport: tidyReport(root),
        projects: listWorkspaces(ctx).filter((item) => existsSync(item)),
        file: MEMORY_FILE,
        layout: memory.layout,
        shardDir: SHARD_DIR,
        handoff,
        handoffTitle: handoffSection?.title ?? null,
        hasProjectFiles: hasProjectFiles(root),
        review: {
          count: reviewView.issues.length,
          issues: reviewView.issues.map((issue) => ({ code: issue.code, label: issue.label, message: issue.message })),
          conflicts: Array.isArray(reviewView.conflicts) ? reviewView.conflicts.slice(0, 30) : [],
          conflictCount: Array.isArray(reviewView.conflicts) ? reviewView.conflicts.length : 0,
        },
        conflictNotes: split.annotated.map((note) => ({
          sig: note.sig, titles: [note.aTitle, note.bTitle], aTitle: note.aTitle, bTitle: note.bTitle,
          aLine: note.aLine, bLine: note.bLine, at: note.at,
        })),
        tree: {
          exists: memory.exists,
          unreadable: memory.unreadable,
          entries: memory.sections.length,
          chars: memory.chars,
          totalLines: memory.totalLines,
          updatedAt: memory.updatedAt,
          sections: memory.sections.map((section) => {
            const boundary = parseBoundaryMeta(section.body)
            return {
              kind: boundary.kind,
              halfLifeDays: halfLifeDays(boundary.kind),
              retention: retentionPercent(section.updatedAt, boundary.kind),
              appliesTo: boundary.appliesTo,
              reviewAt: boundary.reviewAt,
              reviewDue: isReviewDue(boundary.reviewAt),
              supersededBy: boundary.supersededBy,
              status: boundary.status,
              superseded: boundary.status === 'superseded',
              resolved: boundary.status === 'resolved',
              occurredAt: boundary.occurredAt || '',
              writtenAt: boundary.writtenAt || dateOfMs(section.updatedAt),
              autoRecallMuted: projectSettings.autoRecallMutedTitles.includes(section.title),
              pinned: projectSettings.pinnedTitles.includes(section.title),
              title: section.title,
              file: section.source,
              lines: section.lines,
              chars: section.chars,
              updatedAt: section.updatedAt ?? 0,
              preview: previewOf(section.body),
            }
          }),
        },
        status: statusOf(config),
        habits: habitsInfo(config),
        projectSettings,
        projectHabits: projectHabitsInfo(root, projectSettings),
        rules: readAgentRules(root),
      }]
    },

    '/section': ({ root, query }) => {
      const requested = query.get('title') || ''
      const memory = readMemory(root)
      const wantsHandoff = requested === '' || isHandoffTitle(requested)
      const found = wantsHandoff
        ? (memory.sections.find((section) => isHandoffTitle(section.title)) ?? null)
        : (memory.sections.find((section) => section.title === requested) ?? null)
      if (found === null) {
        const shown = requested || HANDOFF_TITLE
        return [404, { ok: false, code: 'NOT_FOUND', message: `没有找到「${shown}」`, revision: memory.revision }]
      }
      const boundary = parseBoundaryMeta(found.body)
      const handoff = isHandoffTitle(found.title)
      return [200, {
        ok: true,
        revision: memory.revision,
        updatedAt: memory.updatedAt,
        file: found.source ?? MEMORY_FILE,
        title: found.title,
        content: found.body,
        lines: found.lines,
        chars: found.chars,
        kind: handoff ? '' : boundary.kind,
        appliesTo: handoff ? '' : boundary.appliesTo,
        reviewAt: handoff ? '' : boundary.reviewAt,
        reviewDue: handoff ? false : isReviewDue(boundary.reviewAt),
        supersededBy: handoff ? '' : boundary.supersededBy,
        superseded: handoff ? false : boundary.status === 'superseded',
        status: handoff ? 'active' : boundary.status,
        occurredAt: handoff ? '' : (boundary.occurredAt || ''),
        writtenAt: handoff ? '' : (boundary.writtenAt || dateOfMs(found.updatedAt)),
        related: handoff ? [] : relatedEntries(memory, found.title, 3),
      }]
    },

    '/graph': ({ root }) => {
      const memory = readMemory(root)
      return [200, buildMemoryGraph(memory)]
    },

    '/history': ({ root, query }) => {
      const id = query.get('id') || ''
      const memory = readMemory(root)
      if (id === '') {
        const settings = readProjectSettings(root)
        const retentionDays = settings.historyRetentionDays ?? 0
        const pruned = pruneHistory(root, retentionDays)
        return [200, {
          ok: true,
          revision: memory.revision,
          limit: HISTORY_LIMIT,
          retentionDays,
          pruned,
          entries: listHistory(root),
        }]
      }
      const snapshot = readHistorySnapshot(root, id)
      if (snapshot === null) {
        return [404, { ok: false, code: 'HISTORY_NOT_FOUND', message: '没有找到这条历史快照，可能已被清理。' }]
      }
      const { sections, ...meta } = snapshot
      return [200, {
        ok: true,
        currentRevision: memory.revision,
        snapshot: meta,
        diff: diffMemorySections(memory.sections, sections),
      }]
    },

    '/injection-preview': ({ root }) => {
      return [200, { ok: true, ...previewProjectInjection(root, config) }]
    },
  }
}