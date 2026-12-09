[简体中文](README.md)

<div align="center">
  <img src="assets/icons/app.png" width="88" height="88" alt="Zotero File Explorer icon">
  <h1>Zotero File Explorer</h1>
  <p>Find your Zotero originals in seconds. Connect paper search, file sharing and fast-recall Paper Cards.</p>
  <p>Windows x64 · 1.0.0 · MIT</p>
</div>

## Your papers, within reach

- **Find originals quickly**: Search titles, authors, years, DOIs, tags, abstracts and filenames. Narrow results by library, collection, reading status and attachment state.
- **Clean 3-column table with originals on top**: Focused columns for title/authors, status and Paper Card state with 1:1 column resizing; expanded attachment rows always sort original files above translations and review files.
- **Copy or drag real files**: Multi-select with Ctrl / Shift and press Ctrl+C to copy real files, or open, reveal and drag them into other apps, with full offline browsing and local stars.
- **Apple OS 27 Liquid Glass UI**: Edge-to-edge Liquid Glass sidebar paired with a high-contrast solid content canvas, four Apple accent palettes and light, dark and eye-care themes.

![Light workspace with paper details and recall card](docs/screenshots/workspace-light.png)

## Paper Cards built for instant recall

- **Top-anchored recall panel**: Edit a one-sentence summary, reading status, importance stars and recall keywords right in the inspector, alongside Zotero abstracts and PDF highlight clues. Hover any card badge in the table for an instant preview popover, or press Space for Quick Look.
- **Zotero-direct Markdown**: Saved `PaperCard.md` files live directly inside Zotero storage (single source of truth, no duplicate local copies), with move-to-Zotero-Trash, single/batch Markdown export and 100% offline AI prompt copy and paste-to-fill.
- **Live drag-and-drop Studio**: Start with Quick Summary, Deep Reading, Literature Review, Blank Note or custom templates; reorder blocks live with spring FLIP animation, switch seamlessly between block cards, split Markdown editor and focused reading, with crash-safe unsaved draft recovery.

![Paper Card studio with editable blocks and template controls](docs/screenshots/studio-blocks.png)

## A shortcut from anywhere

Press **Ctrl+Alt+Z** to open the split Spotlight search window: search papers on the left while previewing Paper Cards on the right. Use arrow keys to navigate, Enter to open, Ctrl+C to copy, Ctrl+Enter to jump into Studio and Esc to hide.

![Independent quick search window](docs/screenshots/quick-search.png)

Open the macOS-style Settings Center to live-preview language, visual theme pattern cards, accent palettes and glass transparency. Windows 11 22H2 and later support native desktop acrylic while respecting system transparency and reduced-motion preferences.

![Dark appearance and settings center](docs/screenshots/settings-dark.png)

## Get started in three steps

1. **Install the app**: Open `release/v1.0.0/`, verify `SHA256.txt` and run `ZoteroFileExplorer-v1.0.0-Setup.exe`. The HiDPI offline installer bundles the runtime, fonts and icons. [Verification instructions](docs/development/installer.md#分发文件与校验)
2. **Connect Zotero**: Start Zotero, enable local application communication in its settings and click Sync. The default endpoint is `http://127.0.0.1:23119/api/`; paths and connection settings can be adjusted in Settings.
3. **Find files and recall notes**: Copy or drag original attachments directly, or hover/open Paper Cards to capture what each paper is about. Remembered Zotero 10 authorizations are encrypted via Windows DPAPI so restarts do not re-prompt, and can be revoked anytime in Settings.

Closing the main window hides it to the tray by default. Use Quit in the tray menu to exit completely. See the [user guide](docs/user/user-guide.md) for more details.

## Privacy and data safety

Metadata is fetched through the read-only loopback API. The app never opens or modifies Zotero databases and never moves, deletes or rewrites original PDFs. File verification resolves real paths, enforces a document extension allow-list and blocks UNC/device paths. Only explicit Paper Card saves or move-to-trash actions request local write authorization for a **Zotero 10+ personal library**.

Indexes, settings, stars, crash-recovery drafts and DPAPI-encrypted auth tokens stay on your computer in `%APPDATA%/ZoteroFileExplorer-Electron`; attachments are not mirrored. Markdown previews never execute HTML, load remote images or open executable links. See [Security](SECURITY.md). This is an independent project with no official affiliation to Zotero.

## Run from source and contribute

Use Windows x64, Node.js 26, npm and Git. In PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

Common checks are `typecheck`, `test`, `build`, `smoke`, `check:docs` and `check:repo`. Use `benchmark` to measure search performance on synthetic libraries. Run `npm.cmd run build:exe` to build and smoke-test the installer, and `npm.cmd run release:verify` to verify its checksum. Reproduce showcase screenshots after building with `node scripts/capture-readme-screenshots.mjs`.

The project separates domain logic in `src/shared/`, system integration and background services in `src/main/`, the allow-listed bridge in `src/preload/` and React views in `src/renderer/`. Read the [development handbook](docs/development/README.md) and [architecture](docs/ARCHITECTURE.md) for details. File an Issue for feedback; review [Contributing](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) before making changes.

## Working with a non-developer maintainer

Start with this README. Explain choices in plain language and give the reason for a recommendation. Propose a plan in Chinese for new projects. Implement an agreed plan directly and preserve a recovery point before restructuring existing work. Investigate errors and explain their impact and remedy. For each delivery, tell the maintainer where to open the result, how to try it and which checks still require a real device.

[Changelog](CHANGELOG.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
