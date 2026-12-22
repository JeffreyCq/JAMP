# JAMP — JSON Any Modifier

A fast, native desktop app for viewing, formatting, repairing, and transforming JSON — built with Electron, React, and Monaco.

## Features

### Editing
- **Multi-file tabs** — open and edit several JSON files at once, with drag-to-reorder.
- **Drag & drop** — drop JSON, JSON Lines, YAML, CSV, TSV, `.log` or `.txt` files anywhere on the window to open them.
- **Session restore** — reopens your tabs (including unsaved edits) after a restart.
- **Import YAML and CSV** — they open as new JSON documents; the original file is never overwritten.
- **Edit from the tree** — double-click a value (or press `F2`); only that value changes in the text.
- Long numbers (64-bit ids, long decimals) keep their digits when formatting, minifying or sorting.
- Files up to 300 MB.
- **Auto-save** — files already linked to a path on disk can save automatically as you type.
- **JSON Lines / NDJSON mode** — line-by-line parsing and navigation for JSONL files.

### Transform & repair
- Format (pretty-print), minify, sort keys, escape/unescape embedded strings.
- Rule-based repair (offline) for common JSON syntax errors.
- Hover a marked line (or press `Ctrl/⌘+.`) to fix that one error in place.
- AI-powered repair with your own API key — Anthropic, OpenAI, Google Gemini, OpenRouter or any OpenAI-compatible server — for malformed JSON that rule-based repair can't fix. Keys are stored encrypted on your computer.

### Inspect
- **JSONPath queries** — filters, wildcards and recursive search; jump to a match or open the results in a new tab.
- Interactive tree view with search, expand/collapse, and per-node copy (value, path, formatted).
- Automatic detection of embedded JSON inside string values, expandable in place.
- **Compare / diff** — side-by-side comparison between any two open files.
- **Search across all open files**, grouped by file with jump-to-match.
- **JSON Schema validation** against a pasted schema, with per-path error messages.

### Export
- Export the active file as **YAML** or **CSV** (CSV requires an array of objects).

### Interface
- English and Spanish, following the system language unless you choose one.
- **Settings**: theme, language, interface size, layout, editor text and font, indentation, auto-save, session restore and AI provider.
- Five themes: **Dark**, **Light**, **Matrix**, **Pink Flamingo**, **Sunset**.
- **Command palette** with every action.
- Toolbar organized into **File / Transform / Tools** dropdown menus, plus an optional icon-only quick-access bar.
- Remembers window size and position across launches.
- Native macOS integrated title bar.

## Keyboard shortcuts

| Action | Shortcut |
|---|---|
| Command palette | `Ctrl/⌘+Shift+P`, `F1` |
| Settings | `Ctrl/⌘+,` |
| Open file / New file | `Ctrl/⌘+O` / `Ctrl/⌘+T` |
| Save / Save as | `Ctrl/⌘+S` / `Ctrl/⌘+Shift+S` |
| Copy document | `Ctrl/⌘+Shift+C` |
| Close / Reopen tab | `Ctrl/⌘+W` / `Ctrl/⌘+Shift+T` |
| Next / Previous tab, tab 1–9 | `Ctrl+Tab` / `Ctrl+Shift+Tab`, `Ctrl/⌘+1…9` |
| Format / Minify | `Ctrl/⌘+Shift+F` / `Ctrl/⌘+Shift+M` |
| Repair / AI Repair | `Ctrl/⌘+Shift+R` / `Ctrl/⌘+Shift+A` |
| Sort keys | `Alt+Shift+S` |
| Query with JSONPath | `Alt+Shift+Q` |
| Edit the value selected in the tree | `F2` |
| JSON Lines mode | `Alt+Shift+L` |
| Next error / Fix it | `F8` / `Ctrl/⌘+.` |
| Compare files / Search all / Validate schema | `Ctrl/⌘+Shift+D` / `H` / `J` |
| Show or hide the tree / Search it | `Ctrl/⌘+B` / `Ctrl/⌘+Shift+E` |
| Editor text size | `Ctrl/⌘++` / `-` / `0` |

## Installation

Download the latest build for your platform from the [Releases](../../releases) page.

**macOS:** builds are signed with a local certificate, which prevents "app is damaged" errors but does not satisfy Gatekeeper's identified-developer check for downloaded files. On first launch, right-click the app and choose **Open**, or ask your IT team to run:
```bash
sudo spctl --add --label "JAMP" /Applications/JAMP.app
```

**Windows:** run the installer (`JAMP Setup.exe`) or use the portable build.

## Development

```bash
npm install
npm run dev          # start in development mode
npm run build         # production build (renderer + main)
npm run typecheck
npm test              # unit tests
npm run test:e2e      # build, then drive the real app (opens a window)
npm run dist:mac      # package macOS .dmg/.zip (Intel + Apple Silicon)
npm run dist:win      # package Windows installer + portable .exe
npm run dist:store:win  # Microsoft Store package
npm run dist:store:mac  # Mac App Store package (on a Mac)
```

### macOS code signing

Production `.dmg`/`.zip` builds are signed with a local self-signed certificate ("JAMP Internal Code Signing") configured via `build.mac.identity` in `package.json`. This certificate only exists in the keychain of the machine that created it — CI does not build or sign macOS artifacts for this reason (see `.github/workflows/build.yml`). macOS releases are built and uploaded locally:

```bash
npm run dist:mac
gh release upload <tag> release/*.dmg release/*.zip --clobber
```

### App store distribution

See [PUBLISHING.md](PUBLISHING.md) for the steps to submit JAMP to the Microsoft Store and the Mac App Store, and [PRIVACY.md](PRIVACY.md) for the privacy policy.

## Relationship to JAM

JAMP is a public-distribution fork of [JAM](https://github.com/JeffreyCq/JAM) with the CRM Builder feature removed (that feature is specific to internal company workflows and isn't included here). The two repositories are independent — changes aren't automatically synced between them.

## Tech stack

- [Electron](https://www.electronjs.org/) + [electron-vite](https://electron-vite.org/)
- [React](https://react.dev/) + TypeScript
- [Monaco Editor](https://microsoft.github.io/monaco-editor/) (editor + diff view)
- [ajv](https://ajv.js.org/) (JSON Schema validation)
- [js-yaml](https://github.com/nodeca/js-yaml) (YAML import and export)
- [jsonrepair](https://github.com/josdejong/jsonrepair) (offline repair)
- [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-typescript) (AI repair)
