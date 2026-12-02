[简体中文](README.md)

<div align="center">
  <img src="assets/icons/app.png" width="88" height="88" alt="Zotero File Explorer icon">
  <h1>Zotero File Explorer</h1>
  <p>Find your Zotero originals in seconds. Connect paper search, file sharing and reading notes.</p>
  <p>Windows x64 · 1.0.2 · MIT</p>
</div>

## Your papers, within reach

- **Find originals quickly**: Search titles, authors, years, DOIs, tags and filenames. Narrow results by library, collection and attachment status.
- **Copy or drag real files**: Expand attachments, select with Ctrl / Shift and press Ctrl+C. Open, reveal or drag files into other apps.
- **Browse offline and star papers**: Search your synced library without a connection, and keep important papers close with local stars.
- **A clearer sidebar**: Consistent 14px navigation, a wider default layout and nested collections make libraries easier to browse.

![Light workspace with paper details and a card preview](docs/screenshots/workspace-light.png)

## Paper Cards that follow your thinking

Start with **Quick Summary**, **Deep Reading**, **Literature Review** or **Blank Note**. Save your own note structure as a custom template and make it the default for new cards. When notes already contain content, choose whether to replace them or append the template.

**Block cards** let you edit, collapse and reorder individual sections. The **split editor** pairs a Markdown toolbar with live preview. Add sections for research questions, methods or limitations at any time, and insert the paper title, authors, year and DOI with one click. Switch to **focused reading** to review the complete note.

Drafts are protected locally, with multiple papers open at once. When you save, the card becomes a Markdown attachment in Zotero.

![Paper Card studio with editable blocks and template controls](docs/screenshots/studio-blocks.png)

## A shortcut from anywhere

Press **Ctrl+Alt+Z** to open a separate search window. Type a keyword, navigate with the arrow keys, press Enter to open, Ctrl+C to copy and Esc to hide. Keep the files you need close while writing or discussing research.

![Independent quick search window](docs/screenshots/quick-search.png)

Choose system, light, dark or eye care themes, with Chinese and English interfaces. Preview glass transparency as you adjust it. Windows 11 22H2 and later support desktop acrylic; the app respects system transparency and animation preferences.

![Dark appearance and attachment rule settings](docs/screenshots/settings-dark.png)

## Get started in three steps

1. **Install the app.** For the local 1.0.2 build, open `release/v1.0.2/`, compare the installer hash with `SHA256.txt`, then run `ZoteroFileExplorer-v1.0.2-Setup.exe`. The installer includes the runtime, fonts and icons. The public 1.0.1 release is available on GitHub. [Verification instructions](docs/development/installer.md#分发文件与校验) · [GitHub v1.0.1](https://github.com/symphonyXY/Zotero-File-Explorer/releases/tag/v1.0.1)
2. **Connect Zotero**: Start Zotero, enable local application communication in its settings and click Sync. The default endpoint is `http://127.0.0.1:23119/api/`. Connection and attachment directories can be adjusted in the app settings.
3. **Find files and take notes**: Select a paper to copy or drag its original attachment. Open Paper Cards and choose a template to start writing.

Closing the main window hides it to the tray by default. Use Quit in the tray menu to exit completely. See the [user guide](docs/user/user-guide.md) for more details.

## Privacy and data safety

Metadata is fetched through the read-only local API. The app never opens or modifies Zotero databases and never moves, deletes or rewrites original PDFs. Only an explicit Paper Card save requests local write authorization for a **Zotero 10+ personal library**.

Indexes, settings, stars and drafts stay on your computer in `%APPDATA%/ZoteroFileExplorer-Electron`; attachments are not mirrored. Markdown previews do not execute HTML, load remote images or open executable links. See [Security](SECURITY.md). This is an independent project with no official affiliation to Zotero.

## Run from source and contribute

Use Windows x64, Node.js 26, npm and Git. In PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

Common checks are `typecheck`, `test`, `build`, `smoke`, `check:docs` and `check:repo`. Use `benchmark` to measure search performance on synthetic libraries. From the project directory, run `npm.cmd run build:exe` to build the installer and `npm.cmd run release:verify` to check its hash. After building, reproduce the showcase images with `node scripts/capture-readme-screenshots.mjs`.

The project separates domain logic in `src/shared/`, system integration and background services in `src/main/`, the allow-listed bridge in `src/preload/` and React views in `src/renderer/`. Read the [development handbook](docs/development/README.md) and [architecture](docs/ARCHITECTURE.md) for details. File an Issue for feedback; review [Contributing](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) before making changes.

## Working with a non-developer maintainer

Start with this README. Explain choices in plain language and give the reason for a recommendation. Propose a plan in Chinese for new projects. Implement an agreed plan directly and preserve a recovery point before restructuring existing work. Investigate errors and explain their impact and remedy. For each delivery, tell the maintainer where to open the result, how to try it and which checks still require a real device.

[Changelog](CHANGELOG.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
