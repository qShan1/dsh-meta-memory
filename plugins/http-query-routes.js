// 面板只读 GET 查询：概览、章节、历史与注入预览的数据组装。

import { existsSync } from 'node:fs'
import { readMemory, MEMORY_FILE, HANDOFF_TITLE, SHARD_DIR, isHandoffTitle } from '../engine/store.js'
import { parseBoundaryMeta, isReviewDue, memoryMasteryLabel } from '../engine/boundaries.js'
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
import { retentionWithFeedback, halfLifeDays } from '../engine/forgetting.js'
import { listFeedback, summarizeFeedback } from '../engine/usage-feedback.js'
import { buildMergePreview } from '../engine/merge-preview.js'
import { recallLedger } from '../engine/recall-trace.js'
import { tidyReport, readMaintenanceState } from '../engine/maintenance.js'
import { buildLedgerStats } from '../engine/ledger-stats.js'
import { describePostWriteCheck } from '../engine/post-write-check.js'
import { splitAnnotatedConflicts } from '../engine/conflicts.js'
import { isWorkspaceTrusted } from '../engine/workspace-trust.js'
import { readProvenance, provenanceView, legacyImportProvenance, buildLegacyImportSourceMap, legacySourceFromMap } from '../engine/provenance.js'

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
      const feedbackEntries = listFeedback(root)
      const feedbackByTitle = new Map(feedbackEntries.map((item) => [item.title, item]))
      const quarantineDetected = detectBadEntries(memory)
      const quarantineItems = readQuarantine(root)
      const masterLang = projectSettings.memoryLanguage === 'en' ? 'en' : 'zh'
      const provenanceByTitle = readProvenance(root).entries
      const legacySourceMap = buildLegacyImportSourceMap(root)
      const recall = recallLedger(root)
      // 记账统计纯只读：复用上面已读出的记忆、反馈、轨道数据，再读一次历史与维护状态。
      const ledger = buildLedgerStats({
        memory,
        injection: previewProjectInjection(root, { ...config, workspaceTrusted: isWorkspaceTrusted(root) }),
        feedbackEntries,
        recall,
        history: listHistory(root),
        maintenance: readMaintenanceState(root),
      })
      return [200, {
        ok: true,
        revision: memory.revision,
        workspace: root,
        workspaceTrusted: isWorkspaceTrusted(root),
        quarantine: {
          count: quarantineDetected.length,
          items: quarantineDetected,
          stored: quarantineItems.map((item) => ({ id: item.id, title: item.title, reason: item.reason, label: item.label, quarantinedAt: item.quarantinedAt })),
        },
        recallLedger: recall,
        tidyReport: tidyReport(root),
        ledger,
        postWriteCheck: describePostWriteCheck(root),
        usageFeedback: summarizeFeedback(feedbackEntries),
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
            const feedback = feedbackByTitle.get(section.title) ?? null
            return {
              kind: boundary.kind,
              halfLifeDays: halfLifeDays(boundary.kind),
              retention: retentionWithFeedback(section.updatedAt, boundary.kind, feedback),
              feedback: feedback === null ? null : {
                outcome: feedback.outcome,
                adoptedCount: feedback.adoptedCount,
                rejectedCount: feedback.rejectedCount,
                adoptedAt: feedback.adoptedAt,
                lastAt: feedback.lastAt,
              },
              appliesTo: boundary.appliesTo,
              reviewAt: boundary.reviewAt,
              reviewDue: isReviewDue(boundary.reviewAt),
              supersededBy: boundary.supersededBy,
              status: boundary.status,
              superseded: boundary.status === 'superseded',
              resolved: boundary.status === 'resolved',
              occurredAt: boundary.occurredAt || '',
              writtenAt: boundary.writtenAt || dateOfMs(section.updatedAt),
              mastery: boundary.mastery || '',
              masteryLabel: memoryMasteryLabel(boundary.mastery || '', masterLang),
              autoRecallMuted: projectSettings.autoRecallMutedTitles.includes(section.title),
              pinned: projectSettings.pinnedTitles.includes(section.title),
              source: (Object.hasOwn(provenanceByTitle, section.title) ? provenanceByTitle[section.title]?.source : '') || (legacySourceFromMap(legacySourceMap, section.title, section.body) ? 'import' : ''),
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
        mastery: handoff ? '' : (boundary.mastery || ''),
        masteryLabel: handoff ? '' : memoryMasteryLabel(boundary.mastery || '', readProjectSettings(root).memoryLanguage === 'en' ? 'en' : 'zh'),
        provenance: handoff ? null : (provenanceView(root, found.title) ?? legacyImportProvenance(root, found.title, found.body)),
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
      return [200, { ok: true, ...previewProjectInjection(root, { ...config, workspaceTrusted: isWorkspaceTrusted(root) }) }]
    },

    '/merge-preview': ({ root }) => {
      const memory = readMemory(root)
      return [200, { ok: true, ...buildMergePreview(memory) }]
    },
  }
}
