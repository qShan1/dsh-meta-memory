> English translation of the Chinese README: [README.md](./README.md)

# Meta Memory (dsh-meta-memory)

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="Meta Memory dsh-meta-memory: an auditable local-first long-term memory system for AI coding agents">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-meta-memory">npm</a> · DSH 0.3.0-rc.2+ · Node.js 20+ · MIT
</p>

**An auditable, correctable long-term brain for AI coding agents — so every new session does not have to start from onboarding.**

Meta Memory is not "search for chat logs," and it is more than a `PROJECT_MEMORY.md` file. It turns the experience worth keeping in a project — facts, decisions, constraints, preferences, lessons learned, and handoff progress — into a **local-first, human-readable, traceable, reversible long-term memory system**. It delivers memory to the agent within budget at the right moment, and lets people inspect and correct it when memories conflict, expire, or go wrong.

## Why long-term memory needs a product, not just storage

Start a new session and the agent often asks again: which framework does this project use? Why did we abandon that approach last time? What must be checked before release? Which pitfalls are already known? Once context is compacted or you switch clients, all of it resets.

But "remember everything" is wrong too. The real problems are:

1. **What deserves remembering**: not whole transcripts, but conclusions that will affect future decisions.
2. **When to recall it**: stuffing everything into every turn blows up the context; relying on the model to search voluntarily misses too often.
3. **What to do when it is wrong**: old decisions get superseded, conflicts need explanations, and bad writes need rollback.
4. **Why to trust it**: where memory lives, whether it was injected, what changed, and who enabled it should all be visible.

Meta Memory closes the loop: **capture → review/distill → inject/recall → adoption feedback → maintain/supersede/roll back**. Being remembered is only the start; **keeping memory trustworthy, restrained, and maintainable** is the reason it exists.

## How it differs from common approaches

| Dimension | Common approach | Meta Memory |
| --- | --- | --- |
| Memory substrate | Black-box vector DB, SQLite, hosted cloud | **Local Markdown as the single source of truth**: `PROJECT_MEMORY.md` + `.projectmemory/` shards, Git-diffable, hand-editable, exportable |
| Writing | Model extracts and inserts directly | Auto-learning is supported but off by default; review, trial extraction, dedupe, preview, write guardrails and confirmation |
| Maintenance | Grow-only; old and new facts coexist | Status (active/resolved/superseded), review due dates, supersession, conflict resolution with co-existence notes, forget hashes, recycle bin |
| Injection | Dump everything or rely only on voluntary tool calls | Separate budgets for handoff, pinned entries, title index and per-turn recall; post-compaction recovery; injection preview in the panel |
| History and correction | Only current content is visible | Snapshot before every write, diff, single-entry restore, undo a whole cleanup, merge preview and rollbackable apply |
| Safety and boundaries | Trust every workspace, send as much as possible to cloud | Workspaces trusted by default with an explicit opt-out, sensitive-content and suspicious-instruction quarantine, `<private>` tag exclusion, local-first retrieval, read-only MCP by default |
| Cross-client use | Tied to one editor or chat product | Built-in tools plus an MCP bridge and redacted import/export, sharing the same project memory across clients |
| Quality feedback | Little evaluation; wrong memories go unnoticed | Adopt / not-adopted feedback feeds the forgetting curve; recall stats, long-term quality evaluation and learning experiments are observable |

It does not replace `AGENTS.md`: **`AGENTS.md` is for rules that must be followed; Meta Memory carries project experience that grows, evolves, needs retrieval and rollback.** Use them together — one owns the rules, the other owns the memory.

Nor is it just a cute desktop pet: **Xiaoyuan is an optional low-interruption companion layer** that gives memory state, write receipts, recall references and emotional feedback a visible home. The core is always long-term memory itself.

## Who it is for

- **Long-running projects** where every new session means re-explaining context and hitting the same pitfalls again.
- **Decision-heavy, long-context projects** that need to know "why is it A now and not B?"
- **People using several clients** who want DSH, MCP clients or other tools to share one project memory.
- **People who care about data ownership**: local plain text you can read, edit, back up, and use with external models disabled at any time.
- **People who treat memory as a quality problem**: not just "did it remember?" but recall hit rate, adoption feedback, expiry cleanup and correcting wrong memories.

## Design principles

- **Local-first, plain-text-first**: memory is your file first, not a row in a vendor database.
- **Humans make the final call**: automatic capture helps, but what is written, when it becomes effective, and whether it replaces something must be reviewable, pausable and reversible.
- **Inject within budget, not by dumping**: remembering everything does not mean stuffing everything into context.
- **Every memory is traceable**: source, timestamps, change history, injection and recall are visible in the panel.
- **Memory expires and gets corrected**: forgetting curves, review dates, supersession and conflict handling are first-class features, not patches.
- **The core works without the cloud**: local lexical retrieval works out of the box; semantic search, reranking and model-assisted judgment are opt-in with explicit authorization.

## Quick Start

1. Restart DSH, open a project session, and enter the panel from "元记忆" in the top-right or the sidebar.
2. For a new project, click "初始化项目记忆" to generate a minimal `PROJECT_MEMORY.md`; existing memory is not overwritten.
3. After starting a new session, the agent sees the handoff section, pinned entries, and the remaining title indexes within budget; details are retrieved on demand when needed.
4. You can also simply tell the agent what to remember:

> Record "the weekly meeting is fixed for Thursday afternoon, in the third-floor meeting room" under "decisions", merging older entries on the same topic.

Wrap text you do not want auto-captured in `<private>…</private>`; automatic learning skips the tagged span, while an explicit request to save is still honored as your direct instruction.

## Feature Map

### Memory lifecycle

- **Project memory and shards**: `PROJECT_MEMORY.md` keeps the entry point and handoff section; other topics live in `.projectmemory/` shards. Supports type, applicable conditions, occurred/written dates, review dates, supersession, protection, pinning, per-entry length limits, and sensitive-information scanning.
- **Source trail**: each entry detail shows where it came from (manual write / auto learning / import / merge write-back / restore), when it was created and last changed, plus the last 12 changes. Entries imported before source tracking fall back to the recorded import source name; metadata edits never overwrite the original source, and full forget or purging a recycled entry clears the trail too.
- **Auto capture and learning**: learning is off by default; when enabled, pick scene focus and writing style, with manual review or intelligent handling, background distillation, long-term quality evaluation and model-assisted judgment. Learning state lives in the local user directory and can be reset from the warning card if corrupted.
- **Write guardrails and cleanup**: checks external changes and `expectedRevision` before writing, dedupe and budget preview; pre-cleanup baseline, diff, one-click undo cleanup, merge preview (read-only draft; apply requires second confirmation and a matching revision).
- **Pinned entries and budgeted injection**: up to 30 pinned summaries enter each injection first; the handoff section has a hard upper limit that tightens with `maxInjectChars`; pinned entries, handoff, title index and per-turn recall are measured separately, with live injection preview in the panel.
- **On-demand recall**: local lexical retrieval out of the box; optional local/compatible semantic retrieval and reranking; full-text results first show the matched excerpt, BM25 score and an estimated token count if expanded, with the page total visible, and open the full entry on click; automatic recall by current question (off by default), project aliases, trial estimation, recall statistics, and per-entry opt-out.
- **Feedback and maintenance**: adopt / not-adopted feedback adjusts the forgetting curve; review-due, superseded, conflict pairing, cleanup records, health checks and maintenance debt point to what needs cleanup.

### Reliable, safe, recoverable

- **Workspace trust switch**: workspaces are trusted by default; you can untrust one at any time from the Project memory card in project settings. Only an explicitly untrusted workspace shows the trust notice in Overview and stops injection, recall, project tools and background learning until trust is restored. The untrusted list lives in the local user directory, not in the repository.
- **Privacy boundaries**: sensitive-information scanning, suspicious-instruction quarantine, redacted exports; automatic learning excludes `<private>` spans; external model, vector or rerank services are used only after configuration or explicit authorization.
- **Bad-entry quarantine**: empty, oversized, sensitive or suspicious entries are skipped by injection, recall and tool lists, and can be manually quarantined or restored from the health card.
- **Recycle bin and full forget**: deletes go to the recycle bin first; full forget keeps only a content hash so the same content is not auto-written back.
- **Concurrency and crash consistency**: atomic writes, cross-process locks, write-ahead journals; interrupted migrations or whole-store replacement recover on the next read/write, failed merge imports roll back, and small state files for quarantine/history/recall stats are locked too.
- **Unsaved-change protection**: closing the habits editor asks "keep editing / discard changes", and reload/close triggers a browser leave warning. Entry detail metadata is read-only and maintained automatically by the AI/system.
- **Safe MCP defaults**: the MCP bridge is read-only by default; writing requires explicit `--allow-write`; workspaces are trusted by default and expose no tools after being untrusted in settings (use `--trust-workspace` to restore); single-line input has a size limit.

### Workbench and visualization

- **Hub**: cross-project overview, search/filter, collapsible project cards and last-opened project hint; one place to see which projects need cleanup.
- **Project panel**: **Overview / Directory / Learning**; the overview health card gathers health summary, freshness, adoption heatmap, injection preview, local injection budget, category flow, conflicts, merge preview and cleanup records; the trust notice appears only when a workspace was explicitly untrusted. History snapshot rows are clickable as a whole to expand diffs, and cards in project/global settings share one fold interaction with height transitions.
- **Directory and relationship graph**: tree directory, full-text search, entry details with read-only metadata, source trail, history snapshots, recycle bin; a standalone graph links entries by supersession, `[[title]]` references and content relevance, with wheel zoom, drag, keyboard navigation and a screen-reader text list.
- **History**: full-month 7-column 35-day heatmap, click a cell to filter by day; snapshot diffs, single-entry restore and pagination hints.
- **Settings workbench**: global settings are grouped into General / Memory maintenance and more, with short cards paired into two columns and long configuration cards full width; global Appearance & motion owns theme (light / dark / follow DSH), UI density, theme accent (4-column swatches), background layer and glow, font previews, UI sounds, the motion master switch and five detail toggles, plus the Xiaoyuan studio; project settings keep only per-project preferences such as the default tab and auto-refresh and link to global appearance (project settings inside a conversation show a global-appearance note instead); language, plugin configuration, retrieval augmentation, global habits, maintenance prompts, config backup and update announcements round out the page. Every settings card folds via a single chevron with a height transition, collapsed panels clip their full height and leave the tab order so no content leaks even with motion disabled; injection preview shows a 172px excerpt with an expand button by default; JSON theme presets bundle appearance, accent, density, fonts, background layer and motion for sharing with per-field validation on import.
- **Xiaoyuan**: 12 silhouettes, 8 outfit pieces, configurable facial features and expression details, continuous radial drag following the pointer, click/idle reactions, 5 bubble styles and sound effects (on by default, individually switchable); the appearance page uses full-width stacked groups, shape previews and the stage bot keep fixed centered sizes, fold headers use only a rotating chevron with a live value summary, and tabs slide horizontally. It gives long-term memory a visible feedback surface, but the memory workbench does not depend on it.

### Interoperability

- **Tools**: `meta_memory_search`, `meta_memory_list`, `meta_memory_read`, `meta_memory_update` (with `mode: "preview"` for dedupe and budget estimation), `meta_memory_habit`, `meta_memory_settings` (editable settings after one-time authorization), and `meta_memory_xiaoyuan`.
- **MCP bridge**: `bin/meta-memory-mcp.mjs` lets other MCP-capable clients share the same project memory, read-only by default with explicit write authorization.
- **Import/export**: old-memory import wizard scanning `##` headings, source registration and soft revoke; config backup shows "current value → new value" per field; project memory exports as redacted JSON.
- **Keyboard efficiency**: `Ctrl/Cmd+K` and `/` focus search in the directory and hub without hijacking typing in inputs.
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
- The leading `>` metadata on an entry is optional: type, applies/condition, occurredAt, writtenAt, reviewAt, mastery, supersededBy, status; writes, learning, merges and adopted feedback automatically fill dates and maintain review/mastery state, shown read-only in entry details; when reading, the applicable condition is checked first.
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
- **Review and supersession**: Entry details show review date, mastery state and supersession as read-only tags maintained automatically by the AI/system on writes, learning write-back and adopted feedback; due or superseded entries are weakened and skipped from automatic recall, but are not deleted.
- **Protected entries**: In entry details, enable "protect this entry, forbid tool rewriting". Manual editing, general file tools, whole-store import, conflict handling, and history restore can still change the file.
- **Automatic recall skip rules**: Skips sub-agents, pure tool steps, multi-user-message batches, requests over 1200 characters, and partly suspected sensitive content; the applicable condition must appear explicitly in the question.
- **Tool scope**: Ordinary work rounds keep read-only tools resident, and open writes when not explicit-request / not learning takeover / not read-only / not sub-agent; settings tool, Xiaoyuan tool, and habit tool are opened separately by configuration and explicit request.
- **Tool fault tolerance**: `meta_memory_read` supports title normalization and unique close match, and returns candidates by similarity when nothing is found; `meta_memory_search` returns close titles on zero hits; directory and read results mark pinned entries.
- **Pagination and overwrite**: The tool directory lists 10 entries per page, reading about 1600 UTF-16 units per page; after reading to the last page of a body you get `revision`; overwriting a long entry must carry `expectedRevision`.
- **State, recycle bin, and forgetting**: Supports active / resolved / superseded states; deletions go to the recycle bin first and can be restored or permanently deleted; after "full forget", the same content will not be auto-written back.
- **Bad-entry quarantine**: Automatically identifies abnormal entries such as empty body, oversized, sensitive information, or suspicious instructions; they are skipped by injection, recall, and tool list, and can be manually quarantined or restored from the health card.
- **Relationship graph**: Standalone relationship-graph canvas side by side with the directory, supporting `[[title]]` references, explicit supersession, and content-relevance edges; supports search, direct wheel zoom, drag, double-click empty space to reset; single-click selects a node, double-click or the toolbar button opens details, with a text node/edge list and arrow-key navigation for screen readers.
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

- Workspaces are trusted by default and expose MCP memory tools; if you untrusted one in project settings, add `--trust-workspace` to restore it, then use read-only or `--allow-write` mode as needed. Default read-only (only search / list / read); writing requires explicit `--allow-write`, and entries and forget state are still rechecked before writing.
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
- **Local user directory**: Global habits `~/.dsh/meta-memory/USER_HABITS.md`, workspace trust registration `~/.dsh/meta-memory/trusted-workspaces.json`, and learning state `~/.dsh/meta-memory/learning/<项目键>.json`; the root directory can be changed with `DSH_META_MEMORY_HOME`. Learning state contains switches, candidate original utterances, test questions, reports, and counts; a panel reset only clears learning state, and content already written to the project must be restored or deleted separately. The trust registration file stores only explicitly untrusted workspaces and is not placed in the repository, and repository content cannot change its own trust state.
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
