import * as monaco from 'monaco-editor'
import { computeFixes, type Fix } from './quickFix'
import { getLanguage, t } from '../shared/i18n'

// Hovering a marked line (or pressing Ctrl/⌘+. on it) offers to fix it there.

export interface ErrorFixOptions {
  editor: () => monaco.editor.IStandaloneCodeEditor | null
  isJsonLines: () => boolean
  // null when AI Repair isn't set up.
  aiName: () => string | null
  onAiRepair: () => void
}

interface LineFixes {
  fixes: Fix[] // offsets in the whole document
  all: Fix | null
}

// Working out the fixes reads the whole document, which would freeze a huge one.
const MAX_LENGTH = 2 * 1024 * 1024

let cache: { key: string; fixes: ReturnType<typeof computeFixes> } | null = null

function documentFixes(model: monaco.editor.ITextModel) {
  // Fix titles are written in the current language.
  const key = `${model.uri.toString()}@${model.getVersionId()}@${getLanguage()}`
  if (cache?.key !== key) cache = { key, fixes: computeFixes(model.getValue()) }
  return cache.fixes
}

function fixesAt(model: monaco.editor.ITextModel, line: number, isJsonLines: boolean): LineFixes {
  if (isJsonLines) {
    // Every record is its own document.
    const start = model.getOffsetAt({ lineNumber: line, column: 1 })
    const found = computeFixes(model.getLineContent(line))
    if (!found || found.repaired.includes('\n')) return { fixes: [], all: null }
    const length = model.getLineContent(line).length
    return {
      fixes: found.fixes.map(f => ({ ...f, start: start + f.start, end: start + f.end })),
      all: found.fixes.length === 1 ? null : { start, end: start + length, text: found.repaired, title: t('Fix this record') }
    }
  }

  if (model.getValueLength() > MAX_LENGTH) return { fixes: [], all: null }
  const found = documentFixes(model)
  if (!found) return { fixes: [], all: null }
  const lineOf = (f: Fix) => model.getPositionAt(f.start).lineNumber
  let near = found.fixes.filter(f => lineOf(f) === line)
  if (near.length === 0) {
    // A missing comma is reported on the next line: look just above.
    let above = line - 1
    while (above > 1 && !model.getLineContent(above).trim()) above--
    near = found.fixes.filter(f => lineOf(f) === above)
  }
  const end = model.getValueLength()
  const onlyOne = found.fixes.length === 1 && near.length === 1
  return {
    fixes: near,
    all: onlyOne ? null : { start: 0, end, text: found.repaired, title: t('Fix the whole document') }
  }
}

// `slack` also counts lines that far from the mark: the cursor is often just
// past the mistake, where JSON.parse reports it.
function markedAt(model: monaco.editor.ITextModel, line: number, slack = 0): boolean {
  return monaco.editor
    .getModelMarkers({ resource: model.uri })
    .some(m => m.severity >= monaco.MarkerSeverity.Warning && line >= m.startLineNumber - slack && line <= m.endLineNumber + slack)
}

function rangeOf(model: monaco.editor.ITextModel, fix: Fix): monaco.Range {
  return monaco.Range.fromPositions(model.getPositionAt(fix.start), model.getPositionAt(fix.end))
}

const escapeMarkdown = (text: string) => text.replace(/[\\`*_{}[\]()#+\-.!<>|~]/g, '\\$&')

export function registerErrorFixes(options: ErrorFixOptions): monaco.IDisposable {
  // Only the main editor, and only while it can be typed in.
  const editable = (model: monaco.editor.ITextModel) => {
    const editor = options.editor()
    return editor?.getModel() === model && !editor.getOption(monaco.editor.EditorOption.readOnly) ? editor : null
  }

  const link = (title: string, command: string, args: unknown[]) =>
    `[${escapeMarkdown(title)}](command:${command}?${encodeURIComponent(JSON.stringify(args))})`

  // Arguments name the fix; it is recomputed so a stale hover can't misapply it.
  const apply = monaco.editor.registerCommand('jamp.applyFix', (_, versionId: number, line: number, index: number) => {
    const editor = options.editor()
    const model = editor?.getModel()
    if (!editor || !model || !editable(model) || model.getVersionId() !== versionId) return
    const found = fixesAt(model, line, options.isJsonLines())
    const fix = index < 0 ? found.all : found.fixes[index]
    if (!fix) return
    editor.pushUndoStop()
    editor.executeEdits('jamp-fix', [{ range: rangeOf(model, fix), text: fix.text }])
    editor.pushUndoStop()
    editor.focus()
  })

  const ai = monaco.editor.registerCommand('jamp.aiFix', () => options.onAiRepair())

  const hover = monaco.languages.registerHoverProvider('json', {
    provideHover(model, position) {
      const line = position.lineNumber
      if (!editable(model) || !markedAt(model, line)) return null
      const found = fixesAt(model, line, options.isJsonLines())
      const version = model.getVersionId()
      const links = found.fixes
        .slice(0, 4)
        .map((f, i) => link(t('Fix: {fix}', { fix: f.title }), 'jamp.applyFix', [version, line, i]))
      if (found.all) links.push(link(found.all.title, 'jamp.applyFix', [version, line, -1]))
      const aiName = options.aiName()
      if (aiName) links.push(link(t('Fix with AI ({name})', { name: aiName }), 'jamp.aiFix', []))
      if (links.length === 0) links.push(escapeMarkdown(t('No automatic fix for this error. Set up AI Repair in Settings.')))
      return {
        range: new monaco.Range(line, 1, line, model.getLineMaxColumn(line)),
        contents: [{ value: links.join('  \n'), isTrusted: true }]
      }
    }
  })

  const actions = monaco.languages.registerCodeActionProvider('json', {
    provideCodeActions(model, range) {
      const line = range.startLineNumber
      const none = { actions: [], dispose() {} }
      if (!editable(model) || !markedAt(model, line, options.isJsonLines() ? 0 : 1)) return none
      const found = fixesAt(model, line, options.isJsonLines())
      const all = found.all ? [...found.fixes, found.all] : found.fixes
      return {
        actions: all.map(fix => ({
          title: fix.title,
          kind: 'quickfix',
          edit: {
            edits: [{
              resource: model.uri,
              textEdit: { range: rangeOf(model, fix), text: fix.text },
              versionId: model.getVersionId()
            }]
          }
        })),
        dispose() {}
      }
    }
  })

  return {
    dispose() {
      apply.dispose()
      ai.dispose()
      hover.dispose()
      actions.dispose()
    }
  }
}
