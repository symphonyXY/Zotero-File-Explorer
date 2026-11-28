# Electron development rules

- This project was explicitly migrated in place to Electron/React/TypeScript. Keep the current branch; do not restore the retired Qt runtime. Python checkpoint bcfca9c is available only in the original local repository or external history backups, not the new public root commit.
- Follow [the development handbook](docs/development/README.md). shared owns pure domain logic; main owns OS integration; its worker owns networking, indexing, filesystem checks and card operations. preload exposes allow-listed actions; renderer owns views and motion.
- Zotero reads stay on loopback HTTP /api/, GET-only, proxy-free and redirect-free. Only the Paper Cards service may request Zotero 10 local write authorization. Never open/write Zotero databases, modify/move/delete original attachments or mirror the library.
- Preserve instance/library/item identity. Incremental sync fences versions, removals and instance changes. Stars, overrides and drafts remain independent of replaceable metadata.
- Runtime data belongs in app.getPath('userData') or explicit test directories. Do not migrate Python caches. Use atomic writes and preserve malformed files.
- Use offline assets and centralized CSS tokens. Respect system motion/transparency, pause hidden/inactive decoration, keep drag hit areas fixed, avoid per-row animation objects and nested backdrop filters. Markdown must not execute HTML or load remote resources.
- Keep contextIsolation, sandboxing and nodeIntegration:false. Validate IPC senders, payloads and indexed file identities. Copy uses verified CF_HDROP and Preferred DropEffect=Copy; dragging uses verified paths and Electron startDrag. Receiver acceptance requires interactive tests.
- Use npm.cmd / npx.cmd in PowerShell. Pin dependencies and lock file. No node-gyp, Rust or local C++ builds. NSIS must bundle the complete offline runtime, fonts, icons and notices.
- Validate typecheck, test, build, smoke and check:docs npm scripts. build:exe performs packaged acceptance with isolated synthetic data. Real Zotero writes and external mouse drops are separate manual checks.
- Benchmark synthetic 500/5000/20000-paper libraries. Separate projection, query, paint, event-loop and display FPS; never infer FPS from query timing.
- Inspect Git and make scoped checkpoints before structural changes. Preserve concurrent user work. Retired icon candidates and the Qt candidate export script are archived externally; they are not Electron runtime dependencies.
- Version source/assets/fixtures/install definitions/docs; ignore node_modules/out/release/caches/binaries. Use SemVer and CHANGELOG Unreleased. Record factual local deliveries in docs/releases; do not invent tags or remote releases.
- Finish every task with [maintenance](docs/development/maintenance.md): clean.ps1 preview then -Apply for verified task outputs. Other cleanup needs saved manifests, absolute boundary and reparse/hard-link validation. Never delete unknown files or clean while builds/tests run.
- Final reports distinguish passed/failed/unexecuted checks, deleted/retained files and manifest paths. One authoritative topic page, relative links and return links.
