> English translation of the Chinese README: [README.md](./README.md)

# Meta Memory (dsh-meta-memory)

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="Meta Memory dsh-meta-memory: project memory plugin for DeepSeek Harness">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-meta-memory">npm</a> · DSH 0.3.0-rc.2+ · Node.js 20+ · MIT
</p>

Meta Memory provides project-level long-term memory for DeepSeek Harness: project facts, decisions, and handoff summaries are stored in local Markdown (`PROJECT_MEMORY.md` + `.projectmemory/`), injected within budget, retrieved on demand, and written on request. You can also independently enable post-turn memory learning, background distillation, and long-term quality evaluation. All data stays on this machine by default; external models and vector services are used only after explicit configuration or authorization.

## UI Preview

<p align="center">
  <img src="./assets/readme/overview-preview.png" width="100%" alt="Meta Memory single-project overview panel">
</p>

<p align="center">Single-project overview: memory health, injection preview, categorized content flow, cleanup records, and rule-file cards.</p>

## Quick Start

1. Restart DSH, open a project session, and enter the panel from "元记忆" in the top-right or the sidebar.
2. For a new project, click "初始化项目记忆" to generate a minimal `PROJECT_MEMORY.md`; existing memory is not overwritten.
3. After starting a new session, the agent sees the handoff section, pinned entries, and the remaining title indexes within budget; details are retrieved on demand when needed.
4. You can also simply tell the agent what to remember:

> Record "the weekly meeting is fixed for Thursday afternoon, in the third-floor meeting room" under "decisions", merging older entries on the same topic.

## Main Features

- **Project memory**: `PROJECT_MEMORY.md` holds the entry point and handoff section; other topics are split into shards under `.projectmemory/`. Supports type, applicable condition, occurrence/written date, review date, supersession relation, protection, pinning, per-entry length limits, and sensitive-information scanning.
- **Pinned entries**: Pin key rules and decisions in the directory entry details (up to 30). Each injection places pinned summaries first within budget, then the handoff section and title indexes; the handoff section cannot be pinned.
- **Injection budget**: The handoff section has a hard upper limit that tightens with `maxInjectChars`; pinned entries, handoff section, title indexes, and per-turn recall are measured separately to avoid overflowing the context.
- **Post-compaction recovery**: After detecting the host's native `compaction/end`, the next injection in the same session re-attaches the long-term handoff snapshot and restores summaries of entries recalled or written recently in this session. Restored fragments inherit the sensitive-information, suspicious-instruction, and state filters, and are still subject to the injection budget.
- **Retrieval and recall**: Local lexical retrieval by default; optional semantic vectors (local service or OpenAI-compatible endpoint) and reranking (OpenAI-style `/rerank` or Bailian `qwen3-rerank`), controlled together by the global retrieval-augmentation switch. Supports automatic recall by current question (off by default), project recall aliases, input-box trial estimation, recall statistics, and per-entry opt-out of automatic recall.
- **Tools**: `meta_memory_search` searches project memory, `meta_memory_list` lists the directory in pages, `meta_memory_read` reads an entry, `meta_memory_update` creates/appends/updates/deletes long-term conclusions, and can also use `mode: "preview"` to only check duplicates and estimate the budget. `meta_memory_habit` records stable habits explicitly stated; `meta_memory_settings` reads or edits editable global settings after a one-time authorization; `meta_memory_xiaoyuan` starts a temporary bubble/emoji/outfit interaction. Writes are opened on request for ordinary work; read-only mode, explicit-request mode, learning takeover, and sub-agent policy (read-only / off / inherit) apply separately.
- **Write guardrails**: Before writing, checks external modifications and `expectedRevision`; when the guardrail state file is corrupted, it blocks by default rather than letting writes through; forgotten content is rejected on write-back by hash; protected entries refuse tool rewrites; all disk writes use atomic writes and cross-process locks.
- **Crash and concurrency safety**: Migrations and whole-store replacement write a journal before the write; a crash mid-way can auto-roll back or finish on the next read/write; a failed merge import rolls back written entries; small state files such as quarantine area, history, maintenance state, conflict notes, and recall statistics all have cross-process locks.
- **Review and maintenance**: Health checks, conflict pairing (keep old / keep new / replace / keep both marked coexisting / revert note), review-due and superseded markers, related entries, pre-cleanup baseline, cleanup record diffs and one-click undo, maintenance debt and maintenance reminders; the overview health card's "Merge preview" lists merged body drafts and the preview fingerprint for duplicate / similar / conflict groups; duplicate or similar groups you tick are applied to memory only after a second confirmation (`POST /merge-preview/apply` with `runId` and `expectedRevision`, preceded by a history snapshot that can be rolled back; conflict groups are never merged automatically, and stale previews or revision changes ask you to reselect). Entry metadata supports kind templates (fact● / decision◆ / preference★ / constraint▲ / task✓) and mastery states (unfamiliar / reviewing / mastered); directory rows and category cards show kind glyphs and mastery tags, and category cards are tinted by their dominant kind with a kind breakdown.
- **History and recovery**: Snapshots are saved before every write/import/restore/cleanup; supports diff comparison, single-entry restore, and undoing an entire cleanup; the history page provides a 7-day change-density heatmap and a month calendar you can page through — click a heatmap cell or a calendar date to filter history by day. The overview also shows a read-only memory ledger card: injected characters vs budget, snapshots and cleanup debt, recall hit rate (with 7/30-day windows), and adoption / rejection rate.
- **Unsaved-change protection**: Closing or collapsing the entry metadata editor or habits editor with unsaved edits asks "keep editing / discard changes" first, and leaving or reloading the page with edits triggers the browser's leave warning.
- **Recycle bin and forgetting**: Deleted entries go to the recycle bin first and can be restored or permanently deleted; "full forget" keeps only the content hash, after which the same content will not be auto-written back.
- **Bad-entry quarantine**: Automatically identifies abnormal entries such as empty body, oversized, sensitive information, or suspicious instructions; they are skipped by injection, recall, and tool list, and can be manually quarantined or restored from the health card.
- **Workspace trust gate**: Project memory starts untrusted by workspace path by default; files in the repository cannot enable trust themselves. While untrusted, project memory, automatic recall, project tools, and background learning are not enabled; the panel shows a source notice, and only after user confirmation is it registered to the local user directory, which can also be revoked at any time.
- **Learning and distillation**: Learning is off by default; once enabled, choose manual review or intelligent handling, and optionally enable background knowledge distillation, long-term quality evaluation, and model-assisted judgment. Learning records are stored only in the local user directory; a corrupted state can be reset one-click from the warning card.
- **Panel**: The hub manages multiple projects; the project panel includes **Overview / Directory / Learning** and project settings; global settings manage appearance, Xiaoyuan, language, plugin configuration, retrieval augmentation, global habits, maintenance prompts, and maintenance state in one place.
- **Keyboard operations**: In the project directory or hub, press `Ctrl/Cmd+K` to focus the search box; pressing `/` also searches quickly; shortcuts do not hijack normal input in input boxes, text areas, or editable elements.
- **Lightweight appearance settings**: Under Global settings → Appearance, the background layer can be turned off independently of theme and glow (on by default to keep the current look), and fonts can be chosen for three roles — interface, body and code (sans / serif / kai / mono / Consolas / Fira, each with Chinese fallback fonts). Explicit host font variables always win, and roles left on Default do not override the default font.
- **Relationship graph**: Standalone relationship-graph canvas centered on the PROJECT root node, connecting entries by explicit supersession, `[[title]]` references, and content relevance. Supports search locate, drag, zoom, double-click reset, node jump to details, and ships a text version of the node and edge list for screen readers.
- **Import and export**: The directory card header provides an import wizard for old memory (scans candidates by `##` headings, with preview and progress) that also lists imported origins (source name, entry count, time); revoking an import requires a second confirmation and is a soft revoke only; configuration backups are JSON; before import, "current value → new value" is shown field by field; project memory can be exported as a desensitized portable JSON.
- **Xiaoyuan**: 12 silhouette styles, 8 outfit pieces, expressions/pupils/mouth shapes, behavior and line library, 5 bubble styles (classic / terminal / pixel / minimal / frosted glass), drag tugging and sound effects; sound effects are off by default and can be enabled in global settings.
- **Cross-project habits**: Project habits (`.projectmemory/habits/`) and global habits (`~/.dsh/meta-memory/USER_HABITS.md`) are enabled independently; when both are on, the project scope takes precedence.

## Installation and Updates

Requires DeepSeek Harness `0.3.0-rc.2+`, Node.js `20+`.

In the DSH sidebar open **Plugins → Add Plugin**, enter `dsh-meta-memory`, enable after install and fully restart DSH:

```sh
dsh plugin --profile desktop add dsh-meta-memory
```

Replace `desktop` with the actual profile. To upgrade, re-run the add command, or click "安装更新" in panel settings → announcements bar → version update (both update install and forced update require secondary confirmation). Uninstall with the `remove` subcommand.

<details>
<summary>Update method notes</summary>

- Desktop prefers updating in place via the DSH host plugin manager, the same path as "Settings → Plugins"; after completion, refresh or restart as prompted; fully exiting DSH first is not required.
- If the host manager is unavailable or a restart is needed, fall back in order to a plugin marketplace exposing a public update API, then plugin-directory replacement; only the most recent old version backup is kept for rollback; rollback uses atomic replacement, and a failed new directory is quarantined first then restored.
- When the fallback path hits a desktop profile managed by pnpm on Windows, it prompts to fully exit DSH before running `dsh plugin --profile <profile> add dsh-meta-memory@<版本> --save-exact --ignore-scripts --config.minimum-release-age=0`, to avoid running-file locks, lockfile drift, and pnpm new-package cooldown interception.
- Local source-linked installs are not auto-overwritten and need manual update.
- Version checks reach npm and GitHub; they can be turned off in global settings.

</details>

<details>
<summary>Local source installation</summary>

Run `node scripts/install.mjs` in the repo directory (on Windows, `install.ps1` or `install.bat` also works); fully restart DSH after install or upgrade; uninstall with `node scripts/uninstall.mjs`. Installation uses directory links; uninstall only removes the link, not the repo source.

</details>

## Memory Files

`PROJECT_MEMORY.md` keeps only the entry point and handoff section:

```markdown
# Project Memory

## Handoff

- Goal　Finish pagination and filtering for the export module.
- Next step　Add empty states and error messages for export tasks.
- Acceptance　`npm test`, `node scripts/build-client.mjs --check`.
```

Other topics go in separate shards under `.projectmemory/`:

```markdown
# Weekly Meeting Schedule

> Type: Decision｜Applies: current project｜Occurred: 2026-12-30

- The weekly meeting is fixed for Thursday afternoon, in the third-floor meeting room.
```

- The handoff section accepts both `## 接手` and `## Handoff`; no line starting with `## ` may appear in the body.
- Backtick or tilde code fences in topic bodies are handled as Markdown; `## ` examples inside fences are not split into new entries; in the handoff section, prefer `###` or list items for subheadings.
- The write preview splits multiple conclusions by line breaks and common sentence-ending punctuation, then checks exact duplicates, partial duplicates, and possible numerical updates; when replacing an existing entry, the budget is computed by net change.
- The leading `>` metadata on an entry is optional: type, applies/condition, occurredAt, writtenAt, reviewAt, supersededBy, status; when reading, the applicable condition is checked first.
- Per-entry body limit 8000 characters, title 200 characters; the handoff section hard limit tightens with the injection budget (at most 1000 characters).
- Deleting a DSH session does not delete project memory; after removing the project directory, local learning state and global habits may still remain.

## Advanced Notes

### Learning and Automatic Extraction

Go to the project's **Learning** page. Learning is off by default; scenarios only adjust focus content and writing style and do not enable learning on their own. In project settings, you can set **write timing** to **explicit request only**, recording only content explicitly requested to be written.

| Item | Default | Behavior when enabled |
| --- | --- | --- |
| Memory scenario | Standard | Standard / dev / chat / design / learning / daily / custom; only changes the focus |
| Memory writing style | Standard | Minimal / concise / caveman / standard / detailed; affects only the detail of written bodies |
| Automatic memory extraction | Off | After the main session completes, filters user original utterances, skipping temporary tasks, paraphrases, refusals to record, and identifiable sensitive content; optional manual review or intelligent handling |
| Background knowledge distillation | Off | After a turn, checks existing material as needed, identifying conflicts, same-topic evidence, and duplicates; only auto-compresses exact duplicate lines, never deletes whole entries |
| Long-term quality evaluation | Off | Keeps at most 40 positive/negative examples; tracks hits, false recalls, and historical regressions |
| Model-assisted judgment | Off | Authorized separately after extraction is on; only judges filtered original utterances, cannot draft bodies itself or perform writes; at most 4 sentences and 480 characters per batch, output cap 192 tokens, at most 12 times per project per day |
| Recall by current question | Off | Picks excerpts locally by project rules to provide to the main session in the current request |

First enabling automatic extraction defaults to intelligent handling; candidates can also be reviewed one by one; pending candidates are kept for about 30 days at most. The learning page provides a pending queue, quality evaluation, learning reports, intelligent-handling decisions, and activity records; when learning state is corrupted, the warning card offers one-click reset (with secondary confirmation). Disabling only stops new processing; existing learning data is retained.

### Retrieval and Entry Protection

- **Recall by current question**: Enable in **Project Settings → Recall by current question**. When the main session receives a new user message, it attaches at most 3 excerpts, totaling no more than 480 UTF-16 code units; recall itself does not use a remote model.
- **Project recall aliases**: Fill mappings such as `线上 = 生产环境` line by line in recall settings; they are used only for local recall and trial estimation, and do not alter the user's original message.
- **Current-turn references**: The top-right status menu lists entries actually used by this turn's automatic recall; you can jump to details or set a single entry to "never auto-recall next time"; manual search still shows it.
- **Usage feedback**: In "Used this turn", each recalled entry can be marked "Used" or "Not used". Marking an entry as used restarts its retention curve from that moment and lengthens its half-life with each adoption (+25% per adoption, capped at 2×); "Not used" never subtracts retention. Feedback is stored in `.projectmemory/.usage-feedback.json` and only affects the panel retention estimate, not retrieval or injection.
- **Adoption heatmap**: The overview health card shows daily adopted / not-used counts for the last 4 weeks (28 days) from `GET /overview`'s `usageFeedback` field. It is display-only and read-only: nothing is written, and retrieval and injection are unchanged. The data file keeps only each entry's latest adopted / not-used time, so each entry counts once at that time.
- **Score breakdown for current-turn references**: Each item in "Used this turn" can be expanded to show its match path (lexical / semantic / RRF / rerank), total score, lexical score, semantic similarity, rerank score, freshness, relatedness, and whether RRF fusion applied; the panel is read-only and issues no write requests.
- **Pinned entries**: **Directory → Entry details → Pin to every injection**; pinned summaries enter the injection budget before the handoff section; at most 120 characters per entry, at most 30 entries; the handoff section cannot be pinned.
- **Cleanup records**: After copying the cleanup/maintenance prompt from Overview or project settings, a pre-cleanup snapshot is recorded automatically; after cleanup, the new/modified/removed diffs can be viewed in the "Cleanup records" card, where you can choose "Undo cleanup" or "End record".
- **Current-turn write receipt**: The top-right status menu shows the titles and actions of entries written/updated/deleted via tools this turn; the most recent snapshot-backed write supports secondary-confirmation undo, which after removal only drops that one receipt.
- **Review and supersession**: In entry details under entry info, set a review date (`YYYY-MM-DD`, due inclusive of that day) and the entry that supersedes it; due or superseded entries are weakened and skipped from automatic recall, but are not deleted.
- **Protected entries**: In entry details, enable "protect this entry, forbid tool rewriting". Manual editing, general file tools, whole-store import, conflict handling, and history restore can still change the file.
- **Automatic recall skip rules**: Skips sub-agents, pure tool steps, multi-user-message batches, requests over 1200 characters, and partly suspected sensitive content; the applicable condition must appear explicitly in the question.
- **Tool scope**: Ordinary work rounds keep read-only tools resident, and open writes when not explicit-request / not learning takeover / not read-only / not sub-agent; settings tool, Xiaoyuan tool, and habit tool are opened separately by configuration and explicit request.
- **Tool fault tolerance**: `meta_memory_read` supports title normalization and unique close match, and returns candidates by similarity when nothing is found; `meta_memory_search` returns close titles on zero hits; directory and read results mark pinned entries.
- **Pagination and overwrite**: The tool directory lists 10 entries per page, reading about 1600 UTF-16 units per page; after reading to the last page of a body you get `revision`; overwriting a long entry must carry `expectedRevision`.
- **State, recycle bin, and forgetting**: Supports active / resolved / superseded states; deletions go to the recycle bin first and can be restored or permanently deleted; after "full forget", the same content will not be auto-written back.
- **Bad-entry quarantine**: Automatically identifies abnormal entries such as empty body, oversized, sensitive information, or suspicious instructions; they are skipped by injection, recall, and tool list, and can be manually quarantined or restored from the health card.
- **Relationship graph**: Standalone relationship-graph canvas side by side with the directory, supporting `[[title]]` references, explicit supersession, and content-relevance edges; supports search, zoom (Ctrl+wheel), drag, double-click reset, node details, and a text node/edge list for screen readers.
- **Import and backup**: The directory card header "Import memory" opens the import wizard (scan candidates by `##` headings, preview, select scope and progress; you may enter a source name, auto-filled when picking a file; existing titles and duplicates within the batch are skipped by default; successful imports register source fingerprints, queryable and revocable via `POST /memory-import` actions `origins` / `revoke-origin`); global settings provide configuration backup; before import, each field's current value and new value are previewed, excluding API Keys, plugin global switch, and panel interface switch.

### Configuration

Common global plugin configuration items (defaults come from `engine/config.js`):

| Key | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | Global switch (takes effect after reload) |
| `inject` | `true` | Whether to inject project memory prompts |
| `maxInjectChars` | `1000` | Memory content budget, 200–4000 characters; tools, descriptions, and per-turn recall are counted separately |
| `tools` | `true` | Provide tools per the current request |
| `readOnlyTools` | `false` | Restrict tools to reading, retrieval, and directory |
| `settingsTool` | `false` | Provided only on explicit settings request; each time needs separate confirmation |
| `xiaoyuanTool` | `false` | Xiaoyuan temporary interaction tool, still constrained by the interface switch |
| `xiaoyuanOutfit` | `false` | Allow temporary outfit changes; requires enabling the Xiaoyuan interaction tool first |
| `httpApi` | `true` | Whether to register the panel interface and event stream (takes effect after reload; loopback-only access with origin validation) |
| `autoHabits` | `false` | Cross-project habit summary and habit tool |
| `autoEvolve` | `false` | Write and cleanup prompts, configured separately from background distillation |
| `memoryLimitChars` | `0` | Cleanup reminder threshold; 0 disables |
| `subagentMode` | `readonly` | Sub-agent policy: read-only / off / inherit |
| `ragEnabled` | `true` | Retrieval augmentation global switch; when off, falls back to pure keywords, keeping semantic and rerank configuration |
| `embeddingMode` | `local` | Semantic source: `local` local deployment / `openai` compatible cloud / `off` disabled (legacy `auto`/`ollama` normalize to `local`) |
| `ollamaUrl` | `http://127.0.0.1:11434` | Local deployment service address, compatible with Ollama and OpenAI-style local services |
| `embeddingBaseUrl` / `embeddingModel` / `embeddingApiKey` | empty | OpenAI-compatible embedding endpoint address, model, and Key |
| `rerankMode` | `off` | Rerank: off / OpenAI-style `/rerank` / Bailian `qwen3-rerank`; can be used independently of semantic recall |
| `rerankBaseUrl` / `rerankModel` / `rerankApiKey` / `rerankTopN` | empty / empty / empty / `10` | Rerank address, model, Key, and candidate count (3–20) |

API Keys can also use environment variables `META_MEMORY_EMBED_KEY`, `META_MEMORY_RERANK_KEY`; `DASHSCOPE_API_KEY` is used only when requesting Alibaba Cloud Bailian endpoints or `dashscope` rerank, and is not sent to other endpoints. Snapshots, tool returns, and the panel do not echo plaintext keys. Service addresses accept only `http`/`https` and cannot embed username/password. Other project settings are saved in `.projectmemory/settings.json`; the project-level `postWriteCheck` (off by default), when enabled, runs a delayed check about 1.5s after a tool write for duplicate content, type markers and other metadata, sensitive information, and memory size; problems are reminded once in the next injection/write prompt, without blocking the write or auto-modifying memory; the Overview "post-write check" card can clear results with "got it". Learning authorization, candidates, and statistics are stored separately in the local user directory (default `~/.dsh/meta-memory/learning/`); project files cannot enable learning on their own.

### Sharing with Other Clients (MCP)

The repo ships an MCP bridge (using only Node built-in modules, stdio + NDJSON, JSON-RPC 2.0), letting MCP clients such as Claude Code, Codex, Cursor read and write the same project memory:

```sh
node bin/meta-memory-mcp.mjs --workspace <项目目录>
node bin/meta-memory-mcp.mjs --workspace <项目目录> --allow-write
node bin/meta-memory-mcp.mjs --workspace <项目目录> --trust-workspace --allow-write
```

- New workspaces do not expose MCP memory tools by default. After confirming the repository source, add `--trust-workspace` to write the local trust registration, then use read-only or `--allow-write` mode as needed. Default read-only (only search / list / read); writing requires explicit `--allow-write`, and entries and forget state are still rechecked before writing.
- The workspace can also be specified via environment variable `META_MEMORY_WORKSPACE`; when the project has no established memory or settings are disabled, an empty tool list is returned.
- Single-line input has a 1 MiB cap; this bridge is only suitable for trusted local clients.

### CLI Scripts

- `node scripts/export.mjs [workspace] [--out <file>]`: export desensitized portable JSON (`meta-memory/v2`).
- `node scripts/import.mjs <workspace> <file.json> [--replace]`: merge import or full replacement; a mid-merge failure rolls back automatically; accepts only the current `meta-memory/v2` format; unknown versions are rejected before writing.
- Missing required paths in import/export commands show usage directly and fail; an empty path is not treated as the current working directory.
- `node scripts/doctor.mjs [--profile <dir>] [--json]`: checks installation and profile state.
- `npm run mcp`: start the MCP bridge.
- `npm run evaluate:tools`: outputs current tool input definitions and reference tokens from the DeepSeek V4.1 Flash tokenizer; for strict acceptance run `npm run evaluate:tools -- --strict`; unmeasured items or registered tools not included in the sample all fail.
- The current benchmark is generated using the [official DeepSeek V4.1 Flash tokenizer](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash/blob/main/tokenizer.json); the tool schema text itself does not ship the tokenizer file with the package.

### Xiaoyuan Extension and Development

In `src/client/03-yuan-behavior.js`, register behavior rules with `registerYuanPack(id, rules)`; the return value is used to remove this group. Rules are selected by weight; they support `poke`, `idle`, with configurable `when`, `reaction`, `sound`, and Chinese/English short line arrays. Note envelope and timbre live in `04-yuan-sound.js`; controls in `05-yuan-controls.js`.

```js
registerYuanPack('morning-hello', [{
  id: 'early', event: 'poke', weight: 45,
  when: c => c.count === 1 && c.hour < 9,
  reaction: 'nod', sound: 'tap',
  zh: ['早呀，伸个懒腰。'], en: ['Morning! Tiny stretch.'],
}])
```

After modifying frontend source, run `npm run build:client` to rebuild `client.js`. Current full acceptance checklist:

```sh
node scripts/build-client.mjs --check
npm test
npm run doctor
npm pack --dry-run
npm run evaluate:tools -- --strict
```

After learning logic changes, run `npm run evaluate:learning` (synthetic extraction, privacy boundary, regression interception, simulated time); you can also run `npm run evaluate`, `node scripts/bench.mjs` (retrieval benchmark), and `node test/sdk-runtime.mjs` (official DSH tool service integration test, no model connection; `DSH_SDK_ROOT` can point to the SDK directory).

## Privacy and License

- **In-repo data**: `PROJECT_MEMORY.md`, shards under `.projectmemory/`, `settings.json`, history snapshots, project habits, quarantine area, recycle bin, conflict notes, recall statistics, crash journal, and write guardrail state. Check these files before sharing or committing the repository.
- **Local user directory**: Global habits `~/.dsh/meta-memory/USER_HABITS.md`, workspace trust registration `~/.dsh/meta-memory/trusted-workspaces.json`, and learning state `~/.dsh/meta-memory/learning/<项目键>.json`; the root directory can be changed with `DSH_META_MEMORY_HOME`. Learning state contains switches, candidate original utterances, test questions, reports, and counts; a panel reset only clears learning state, and content already written to the project must be restored or deleted separately. The trust registration is not placed in the repository, and repository content cannot grant itself permissions.
- **Sent to model or network**: Handoff summaries, pinned summaries, per-turn recall excerpts, tool results, and a small number of user original utterances filtered by learning may enter the current session model; enabling model-assisted judgment is authorized separately, and switching models requires re-authorization. Semantic retrieval and reranking may send the question, candidate memories, and authentication information to the configured service address; use trusted endpoints; the settings tool cannot configure addresses and keys. Xiaoyuan local actions and sound effects do not go online; only after choosing a model bubble and clicking the bubble are role prompt, language, personality, and style sent.
- **Safety checks**: Sensitive-information and prompt-injection detection are heuristic checks and may miss or misjudge; do not write keys, login credentials, or other private materials into memory. Exports desensitize common keys and URL credentials; the panel interface listens on loopback only and validates Host/Origin; symbolic links are rejected before deleting project memory; MCP is read-only by default.
- More notes: [Security notes](./SECURITY.md), [Changelog](./CHANGELOG.md), [Third-party notices](./THIRD_PARTY_NOTICES.md), and [MIT license](./LICENSE).

## Donation Support

If this plugin helps you, you can buy the author a coffee. Donations are completely voluntary and do not affect plugin features or future updates.

<table>
  <tr>
    <td align="center"><img src="./assets/reward-qr-wechat.jpg" width="180" alt="WeChat reward QR code"><br>WeChat</td>
    <td align="center"><img src="./assets/reward-qr-alipay.jpg" width="180" alt="Alipay reward QR code"><br>Alipay</td>
  </tr>
</table>
