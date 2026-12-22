import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import Editor, { DiffEditor } from '@monaco-editor/react'
import loader from '@monaco-editor/loader'
import * as monaco from 'monaco-editor'
import { Toolbar } from './components/Toolbar'
import { JsonTree, type TreeEditing } from './components/JsonTree'
import { StatusBar } from './components/StatusBar'
import { Tip } from './components/Tip'
import { Welcome, type RecentFile } from './components/Welcome'
import { ErrorState, EmptyState } from './components/DocumentState'
import { Modal } from './components/Modal'
import { Icon } from './components/Icon'
import { EditorSkeleton } from './components/EditorSkeleton'
import { JsonLinesNav } from './components/JsonLinesNav'
import { SettingsDialog, type SettingsSection } from './components/SettingsDialog'
import { CommandPalette, type PaletteItem } from './components/CommandPalette'
import { QueryDialog } from './components/QueryDialog'
import { locate } from './utils/jsonLocate'
import { packSession, type SessionData, type SessionEntry } from './shared/session'
import { importAsJson, IMPORT_EXTS } from './utils/importers'
import type { Segment } from './utils/jsonPath'
import { applyEditorTheme, EDITOR_THEME } from './utils/editorTheme'
import { registerErrorFixes } from './utils/errorFixes'
import { fontStack, loadSettings, useSettings, MAX_FONT, MIN_FONT, DEFAULT_SETTINGS } from './settings'
import { isDarkTheme, THEMES } from './themes'
import { COMMANDS, commandForEvent, shortcutFor, type CommandHandler, type CommandId } from './commands'
import { providerDef, consentKey, destinationHost, normalizeBaseUrl, type AiKeyStatus } from './shared/ai'
import { reportAiUrl } from './shared/support'
import jamIcon from './assets/jam-icon.png'
import { resolveLanguage, setLanguage, t } from './shared/i18n'
import {
  format,
  minify,
  repair,
  sortKeys,
  escapeJson,
  unescapeJson,
  parseLines,
  parseExact,
  toYaml,
  toCsv,
  validateWithSchema,
  errorPosition,
  friendlyError,
  formatBytes,
  type TextPosition,
  type LinesResult,
  type SchemaError
} from './utils/jsonUtils'

// Use bundled Monaco (no CDN)
loader.config({ monaco })

const RECENTS_KEY = 'recent_files'
const RECENTS_MAX = 8
const CLOSED_MAX = 10
// Where earlier versions kept the Anthropic key, unencrypted.
const LEGACY_KEY = 'anthropic_api_key'

function loadRecents(): RecentFile[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function saveRecents(list: RecentFile[]): void {
  localStorage.setItem(RECENTS_KEY, JSON.stringify(list))
}

// Where earlier versions kept the open tabs.
const SESSION_KEY = 'session_v1'
// Above these sizes, work that reads the whole document waits longer for a pause.
const BIG = 2 * 1024 * 1024
const HUGE = 20 * 1024 * 1024

const pauseFor = (length: number, normal: number) => (length > HUGE ? 2500 : length > BIG ? 1200 : normal)

const DROPPABLE_EXTS = /\.(json|jsonl|ndjson|log|txt|ya?ml|csv|tsv)$/i

function loadSession(): SessionData {
  const stored = window.electronAPI?.session.load()
  if (stored) return stored
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? JSON.parse(raw) : { entries: [], activeIndex: 0 }
  } catch {
    return { entries: [], activeIndex: 0 }
  }
}

interface FileTab extends SessionEntry {
  id: string
  selectedLine: number
}

let tabSeq = 0
function nextTabId(): string {
  tabSeq += 1
  return `tab-${tabSeq}`
}

let untitledSeq = 0
function nextUntitledName(): string {
  untitledSeq += 1
  return `Untitled-${untitledSeq}.json`
}

function makeTab(name: string, content: string, filePath: string | null = null): FileTab {
  return {
    id: nextTabId(),
    name,
    filePath,
    content,
    savedContent: content,
    isJsonLines: false,
    selectedLine: 0
  }
}

interface IncomingFile {
  path: string | null
  name: string
  content: string
  // Converted from another format: not saved anywhere yet.
  unsaved?: boolean
}

// Merges newly opened files into the existing tab list: files already open (by path)
// are refreshed and focused instead of duplicated, and the very first file opened
// replaces a still-untouched default tab instead of piling on top of it.
function computeNextFiles(
  prev: FileTab[],
  incoming: IncomingFile[]
): { files: FileTab[]; focusId: string | null } {
  let next = prev
  let focusId: string | null = null
  for (const f of incoming) {
    const existingIdx = f.path ? next.findIndex(tab => tab.filePath === f.path) : -1
    if (existingIdx !== -1) {
      const existing = next[existingIdx]
      next = next.map((tab, i) => (i === existingIdx ? { ...tab, content: f.content, savedContent: f.content } : tab))
      focusId = existing.id
      continue
    }
    const tab = makeTab(f.name, f.content, f.path)
    if (f.unsaved) tab.savedContent = ''
    const onlyPristineTabOpen =
      next.length === 1 && next[0].filePath === null && next[0].content === next[0].savedContent
    next = onlyPristineTabOpen ? [tab] : [...next, tab]
    focusId = tab.id
  }
  return { files: next, focusId }
}

function getInitialSession(): { files: FileTab[]; activeId: string } {
  const session = loadSession()
  // With "reopen last session" off, unsaved work still comes back.
  const entries = loadSettings().restoreSession
    ? session.entries
    : session.entries.filter(e => e.content !== e.savedContent)
  if (entries.length === 0) return { files: [], activeId: '' }
  const restored: FileTab[] = entries.map(e => ({ ...e, id: nextTabId(), selectedLine: 0 }))
  // New untitled files must not repeat the names of restored ones.
  untitledSeq = Math.max(0, ...restored.map(f => Number(f.name.match(/^Untitled-(\d+)\.json$/)?.[1] ?? 0)))
  const activeIdx = Math.min(Math.max(session.activeIndex, 0), restored.length - 1)
  return { files: restored, activeId: restored[activeIdx].id }
}

export default function App() {
  const [settings, updateSettings] = useSettings()
  // Set before anything below renders, so every t() call agrees.
  const lang = resolveLanguage(settings.language, navigator.language)
  setLanguage(lang)
  const [initialSession] = useState(getInitialSession)
  const [files, setFiles] = useState<FileTab[]>(() => initialSession.files)
  const [activeId, setActiveId] = useState<string>(() => initialSession.activeId)
  const [recentFiles, setRecentFiles] = useState<RecentFile[]>(() => loadRecents())
  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null)
  const [dragOverTabId, setDragOverTabId] = useState<string | null>(null)
  const [showCompare, setShowCompare] = useState(false)
  const [compareLeftId, setCompareLeftId] = useState<string>('')
  const [compareRightId, setCompareRightId] = useState<string>('')
  const [showSearchAll, setShowSearchAll] = useState(false)
  const [globalSearch, setGlobalSearch] = useState('')
  const [showSchema, setShowSchema] = useState(false)
  const [schemaText, setSchemaText] = useState(() => localStorage.getItem('json_schema_draft') ?? '')
  const [schemaResult, setSchemaResult] = useState<{ valid: boolean; errors: SchemaError[] } | null>(null)
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null)
  const [showPalette, setShowPalette] = useState(false)
  const [parsedData, setParsedData] = useState<unknown>(null)
  const [error, setError] = useState<string | null>(null)
  const [treeKey, setTreeKey] = useState(0)
  const [search, setSearch] = useState('')
  const [linesResult, setLinesResult] = useState<LinesResult | null>(null)
  const [notification, setNotification] = useState<{ msg: string; kind: 'info' | 'error' } | null>(null)
  const notifyTimer = useRef<ReturnType<typeof setTimeout>>()
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const [editorReady, setEditorReady] = useState(false)
  const treeSearchRef = useRef<HTMLInputElement>(null)
  const [leftPct, setLeftPct] = useState(50)
  // Id of the tab AI Repair is working on, if any.
  const [aiTabId, setAiTabId] = useState<string | null>(null)
  const aiLoading = aiTabId !== null
  const aiRequest = useRef<string | null>(null)
  const [keyStatus, setKeyStatus] = useState<AiKeyStatus | null>(null)
  const [askConsent, setAskConsent] = useState(false)
  const [showQuery, setShowQuery] = useState(false)
  const [query, setQuery] = useState('')
  const [pendingCloseId, setPendingCloseId] = useState<string | null>(null)
  const closedTabs = useRef<SessionEntry[]>([])
  const dragging = useRef(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const isMac = window.electronAPI?.platform === 'darwin'

  const activeFile = files.find(f => f.id === activeId)
  // Lets async handlers see the tabs as they are now, not as when they started.
  const filesRef = useRef(files)
  filesRef.current = files

  const indent: number | string = settings.indent === 'tab' ? '\t' : settings.indent
  const stacked = settings.layout === 'stacked'

  const provider = providerDef(settings.aiProvider)
  const aiModel = settings.aiModels[settings.aiProvider] || provider.defaultModel
  const aiReady = !!aiModel && (provider.id === 'custom' ? !!settings.aiBaseUrl : !!keyStatus?.saved[provider.id])
  const aiName = aiReady ? (provider.id === 'custom' ? aiModel : provider.shortName) : null

  // Tags <html> so CSS can reserve room for macOS's traffic-light buttons
  // in the tab bar (the window uses titleBarStyle: 'hiddenInset' there).
  useEffect(() => {
    if (isMac) document.documentElement.classList.add('is-mac')
  }, [isMac])

  const pushRecent = useCallback((path: string, name: string) => {
    setRecentFiles(prev => {
      const next = [{ path, name }, ...prev.filter(r => r.path !== path)].slice(0, RECENTS_MAX)
      saveRecents(next)
      return next
    })
  }, [])

  // One-time, on mount: restored tabs that are disk-backed and clean carry
  // whatever content they had at last save — quietly refresh them from disk in
  // case the file changed elsewhere between sessions. Dirty/untitled tabs are
  // left untouched since their persisted content IS the source of truth.
  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    initialSession.files.forEach(f => {
      if (!f.filePath || f.content !== f.savedContent) return
      api.readFile(f.filePath).then(result => {
        if (result && result.content !== f.content) {
          updateFile(f.id, { content: result.content, savedContent: result.content })
        }
      })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persist the open tabs (including unsaved edits) so relaunching restores
  // the session instead of always starting from the welcome screen.
  const session = useRef<SessionData>({ entries: [], activeIndex: 0 })
  session.current = { entries: files, activeIndex: Math.max(0, files.findIndex(f => f.id === activeId)) }
  const sessionFailed = useRef(false)
  useEffect(() => {
    const size = files.reduce((sum, f) => sum + f.content.length, 0)
    const timer = setTimeout(() => {
      window.electronAPI?.session.save(packSession(session.current, !window.electronAPI?.sandboxed)).then(saved => {
        if (saved) localStorage.removeItem(SESSION_KEY)
        else if (!sessionFailed.current) notify(t('Couldn\'t keep the open tabs for next time'), 'error')
        sessionFailed.current = !saved
      })
    }, pauseFor(size, 500))
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, activeId])

  // Whatever changed since the last pause is written as the window closes.
  useEffect(() => {
    const flush = () => { window.electronAPI?.session.saveNow(packSession(session.current, !window.electronAPI?.sandboxed)) }
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [])

  // Lets async/event-driven handlers (IPC file-open events, tab close) update
  // `files` via the functional setState form and still know which tab to focus
  // afterward, without depending on possibly-stale `files`/`activeId` closures.
  const focusIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (focusIdRef.current) {
      setActiveId(focusIdRef.current)
      focusIdRef.current = null
    }
  }, [files])

  // Apply theme to <html> element ('dark' is the base look defined on :root,
  // every other theme is an override keyed by data-theme)
  useEffect(() => {
    const root = document.documentElement
    if (settings.theme === 'dark') {
      root.removeAttribute('data-theme')
    } else {
      root.setAttribute('data-theme', settings.theme)
    }
    applyEditorTheme(isDarkTheme(settings.theme))
    window.electronAPI?.setDarkFrame(isDarkTheme(settings.theme))
  }, [settings.theme])

  useEffect(() => {
    document.documentElement.lang = lang
    window.electronAPI?.setLanguage(lang)
  }, [lang])

  useEffect(() => {
    window.electronAPI?.setZoom(settings.uiScale)
  }, [settings.uiScale])

  // Indentation belongs to the model, so set it on whichever one is showing.
  useEffect(() => {
    editorRef.current?.getModel()?.updateOptions({
      tabSize: settings.indent === 'tab' ? 4 : settings.indent,
      insertSpaces: settings.indent !== 'tab'
    })
  }, [settings.indent, activeFile?.id, editorReady])

  // JSON diagnostics would underline every line after the first in JSON Lines.
  useEffect(() => {
    monaco.languages.json.jsonDefaults.setDiagnosticsOptions({ validate: !activeFile?.isJsonLines })
  }, [activeFile?.isJsonLines])

  // ...so in that mode the broken records are marked here, one by one.
  useEffect(() => {
    const model = editorRef.current?.getModel()
    if (!model) return
    const bad = activeFile?.isJsonLines ? linesResult?.errors ?? [] : []
    monaco.editor.setModelMarkers(
      model,
      'jamp-jsonl',
      bad.filter(r => r.line <= model.getLineCount()).map(r => ({
        severity: monaco.MarkerSeverity.Error,
        message: r.error ?? t('Invalid JSON'),
        startLineNumber: r.line,
        startColumn: 1,
        endLineNumber: r.line,
        endColumn: model.getLineMaxColumn(r.line)
      }))
    )
  }, [linesResult, activeFile?.id, activeFile?.isJsonLines, editorReady])

  useEffect(() => {
    localStorage.setItem('json_schema_draft', schemaText)
  }, [schemaText])

  // Parse the active tab's JSON. Switching tabs re-parses immediately (it's a
  // discrete click, not a keystroke); typing still debounces at 300ms. Only the
  // active tab is ever parsed — background tabs stay as plain strings, so having
  // many files open costs no extra CPU/memory until you actually visit them.
  const prevActiveIdRef = useRef<string | undefined>(activeFile?.id)
  useEffect(() => {
    if (!activeFile) {
      setParsedData(null)
      setError(null)
      setLinesResult(null)
      return
    }
    const isTabSwitch = prevActiveIdRef.current !== activeFile.id
    prevActiveIdRef.current = activeFile.id
    const delay = isTabSwitch ? 0 : pauseFor(activeFile.content.length, 300)
    const timer = setTimeout(() => {
      // An empty file is a starting point, not a syntax error.
      if (!/\S/.test(activeFile.content)) {
        setParsedData(null)
        setError(null)
        setLinesResult(null)
        return
      }
      if (activeFile.isJsonLines) {
        const res = parseLines(activeFile.content)
        setLinesResult(res)
        const idx = Math.min(activeFile.selectedLine, res.records.length - 1)
        const clamped = Math.max(0, idx)
        if (clamped !== activeFile.selectedLine) {
          setFiles(prev => prev.map(f => (f.id === activeFile.id ? { ...f, selectedLine: clamped } : f)))
        }
        setParsedData(res.records[clamped]?.value ?? null)
        setError(res.errors.length > 0 ? t(res.errors.length === 1 ? '{count} line with errors' : '{count} lines with errors', { count: res.errors.length }) : null)
      } else {
        try {
          const parsed = parseExact(activeFile.content)
          setParsedData(parsed)
          setError(null)
        } catch (e) {
          setParsedData(null)
          setError((e as Error).message)
        }
      }
    }, delay)
    return () => clearTimeout(timer)
  }, [activeFile?.id, activeFile?.content, activeFile?.isJsonLines, activeFile?.selectedLine])

  // Info messages fade on their own; errors stay until dismissed or replaced.
  const notify = useCallback((msg: string, kind: 'info' | 'error' = 'info') => {
    clearTimeout(notifyTimer.current)
    setNotification({ msg, kind })
    if (kind === 'info') notifyTimer.current = setTimeout(() => setNotification(null), 2000)
  }, [])

  const updateFile = useCallback(
    (id: string, patch: Partial<FileTab> | ((f: FileTab) => Partial<FileTab>)) => {
      setFiles(prev =>
        prev.map(f => (f.id === id ? { ...f, ...(typeof patch === 'function' ? patch(f) : patch) } : f))
      )
    },
    []
  )

  // Learn which providers have a key, moving an old plain-text one into the
  // encrypted store on the way.
  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    const legacy = localStorage.getItem(LEGACY_KEY)?.trim()
    const status = legacy
      ? api.ai.setKey('anthropic', legacy).then(s => {
          if (s.encrypted) localStorage.removeItem(LEGACY_KEY)
          return s
        })
      : api.ai.keyStatus()
    status.then(setKeyStatus, e => notify(t('AI settings: {error}', { error: friendlyError(e) }), 'error'))
  }, [notify])

  // Auto-save: only for tabs already linked to a file on disk — untitled tabs
  // still require an explicit Save so the user picks a location once.
  useEffect(() => {
    if (!settings.autoSave || !activeFile?.filePath) return
    if (activeFile.content === activeFile.savedContent) return
    const api = window.electronAPI
    if (!api) return
    const fileId = activeFile.id
    const filePath = activeFile.filePath
    const content = activeFile.content
    const timer = setTimeout(() => {
      api.saveFile(content, filePath).then(
        result => {
          if (result) updateFile(fileId, { savedContent: content })
        },
        e => notify(t('Auto-save failed: {error}', { error: friendlyError(e) }), 'error')
      )
    }, 800)
    return () => clearTimeout(timer)
  }, [settings.autoSave, activeFile?.id, activeFile?.content, activeFile?.savedContent, activeFile?.filePath, updateFile, notify])

  const addOrFocusFiles = useCallback((incoming: IncomingFile[]) => {
    setFiles(prev => {
      const { files: next, focusId } = computeNextFiles(prev, incoming)
      focusIdRef.current = focusId
      return next
    })
  }, [])

  // Opens files read from disk. YAML and CSV arrive as new JSON documents, so
  // saving never overwrites the original with a different format.
  const openIncoming = useCallback((opened: OpenedFile[]) => {
    const incoming: IncomingFile[] = []
    for (const file of opened) {
      if (!IMPORT_EXTS.test(file.name)) {
        incoming.push(file)
      } else {
        try {
          const { indent } = loadSettings()
          incoming.push({ ...importAsJson(file.name, file.content, indent === 'tab' ? '\t' : indent), path: null, unsaved: true })
        } catch (e) {
          notify(t('Couldn\'t import {name}: {error}', { name: file.name, error: (e as Error).message }), 'error')
          continue
        }
      }
      pushRecent(file.path, file.name)
    }
    if (incoming.length === 0) return 0
    addOrFocusFiles(incoming)
    return incoming.length
  }, [addOrFocusFiles, pushRecent, notify])

  const reorderTabs = useCallback((draggedId: string, targetId: string) => {
    if (draggedId === targetId) return
    setFiles(prev => {
      const fromIdx = prev.findIndex(f => f.id === draggedId)
      const toIdx = prev.findIndex(f => f.id === targetId)
      if (fromIdx === -1 || toIdx === -1) return prev
      const next = [...prev]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      return next
    })
  }, [])

  const handleOpenCompare = useCallback(() => {
    if (files.length < 2) { notify(t('Open at least 2 files to compare')); return }
    const left = activeId || files[0].id
    const right = files.find(f => f.id !== left)?.id ?? files[0].id
    setCompareLeftId(left)
    setCompareRightId(right)
    setShowCompare(true)
  }, [files, activeId, notify])

  // Search across every open tab's raw content — deliberately text-based
  // rather than reusing the tree's key/value matcher, since background tabs
  // are never parsed (that's what keeps having many files open cheap).
  const searchResults = useMemo(() => {
    const term = globalSearch.trim().toLowerCase()
    if (!term) return []
    return files
      .map(f => {
        const matches = f.content
          .split('\n')
          .map((text, i) => ({ line: i + 1, text: text.trim() }))
          .filter(m => m.text.toLowerCase().includes(term))
          .slice(0, 30)
        return { file: f, matches }
      })
      .filter(r => r.matches.length > 0)
  }, [files, globalSearch])

  const handleJumpToMatch = useCallback((fileId: string) => {
    setActiveId(fileId)
    setSearch(globalSearch)
    setShowSearchAll(false)
  }, [globalSearch])

  const handleValidateSchema = useCallback(() => {
    if (!activeFile) return
    try {
      const data = JSON.parse(activeFile.content)
      setSchemaResult(validateWithSchema(data, schemaText))
    } catch (e) {
      setSchemaResult({ valid: false, errors: [{ path: '/', message: (e as Error).message }] })
    }
  }, [activeFile, schemaText])

  const handleExport = async (extension: 'yaml' | 'csv', convert: (json: string) => string) => {
    if (!activeFile) return
    const api = window.electronAPI
    if (!api) { notify(t('File API not available'), 'error'); return }
    try {
      const text = convert(activeFile.content)
      const defaultName = `${activeFile.name.replace(/\.[^./\\]+$/, '')}.${extension}`
      const result = await api.saveFile(text, null, defaultName)
      if (result) notify(t('Exported {name}', { name: result.path.split(/[/\\]/).pop() ?? '' }))
    } catch (e) {
      notify(t('Export error: {error}', { error: friendlyError(e) }), 'error')
    }
  }
  const handleExportYaml = () => handleExport('yaml', toYaml)
  const handleExportCsv = () => handleExport('csv', toCsv)

  const apply = useCallback(
    (fn: (current: string) => string, msg: string, failure = t('Error')) => {
      if (!activeFile) return
      try {
        const result = fn(activeFile.content)
        updateFile(activeFile.id, { content: result })
        setTreeKey(k => k + 1)
        notify(msg)
      } catch (e) {
        notify(`${failure}: ${(e as Error).message}`, 'error')
      }
    },
    [activeFile, updateFile, notify]
  )

  // Listen for files opened via double-click / file association / "Open With"
  useEffect(() => {
    const api = window.electronAPI
    if (!api?.onFileOpen) return
    const offError = api.onFileOpenError(message => notify(t('Couldn\'t open file: {error}', { error: friendlyError(message) }), 'error'))
    const offOpen = api.onFileOpen((fileContent, filePath) => {
      const name = filePath.split(/[/\\]/).pop() ?? filePath
      if (openIncoming([{ path: filePath, name, content: fileContent }])) notify(`${name}`)
    })
    return () => { offOpen(); offError() }
  }, [openIncoming, notify])

  // Drag & drop files from Finder anywhere onto the window
  useEffect(() => {
    const api = window.electronAPI
    if (!api?.getPathForFile) return
    let dragDepth = 0

    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepth += 1
      setIsDraggingOver(true)
    }
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
    }
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      dragDepth = Math.max(0, dragDepth - 1)
      if (dragDepth === 0) setIsDraggingOver(false)
    }
    const onDrop = async (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepth = 0
      setIsDraggingOver(false)
      const droppedFiles = Array.from(e.dataTransfer?.files ?? [])
      const paths = droppedFiles
        .map(f => api.getPathForFile(f))
        .filter(p => DROPPABLE_EXTS.test(p))
      if (paths.length === 0) {
        if (droppedFiles.length > 0) notify(t('Only JSON, JSON Lines, YAML, CSV and text files are supported'), 'error')
        return
      }
      const results = await Promise.all(paths.map(p => api.readFile(p)))
      const opened = results.filter((r): r is NonNullable<typeof r> => r !== null)
      if (opened.length < paths.length) notify(t('Some files couldn\'t be read'), 'error')
      if (opened.length === 0) return
      if (openIncoming(opened) === opened.length && opened.length === paths.length) {
        notify(opened.length === 1 ? opened[0].name : t('Opened {count} files', { count: opened.length }))
      }
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [openIncoming, notify])

  const handleFormat = () => apply(c => format(c, indent), t('Formatted!'))
  const handleMinify = () => apply(c => minify(c), t('Minified!'))
  const handleRepair = () => apply(c => repair(c), t('Repaired!'), t('Couldn\'t repair (try AI Repair in Transform)'))
  const handleSortKeys = () => apply(c => sortKeys(c, indent), t('Keys sorted!'))
  const handleEscape = () => apply(c => escapeJson(c), t('Escaped!'))
  const handleUnescape = () => apply(c => unescapeJson(c), t('Unescaped!'))
  const handleClear = () => {
    if (!activeFile) return
    updateFile(activeFile.id, { content: '' })
    setTreeKey(k => k + 1)
  }
  const handleCopyAll = async () => {
    if (!activeFile) return
    await navigator.clipboard.writeText(activeFile.content)
    notify(t('Copied to clipboard!'))
  }
  const handleToggleJsonLines = () => {
    if (!activeFile) return
    updateFile(activeFile.id, { isJsonLines: !activeFile.isJsonLines })
    setTreeKey(k => k + 1)
  }

  const cancelAi = useCallback(() => {
    if (aiRequest.current) void window.electronAPI?.ai.cancel(aiRequest.current)
  }, [])

  const handleAiRepair = async () => {
    const api = window.electronAPI
    if (!activeFile || aiLoading) return
    if (!api || !aiReady) { setSettingsSection('ai'); return }
    if (!activeFile.content.trim()) return
    if (provider.id === 'custom') {
      const address = normalizeBaseUrl(settings.aiBaseUrl)
      if ('error' in address) { notify(t('AI error: {error}', { error: address.error }), 'error'); return }
    }
    // Nothing is sent anywhere until the user has said it may be.
    if (!settings.aiConsent.includes(consentKey(provider.id, settings.aiBaseUrl))) { setAskConsent(true); return }
    await sendToAi()
  }

  const allowAndSend = () => {
    const key = consentKey(provider.id, settings.aiBaseUrl)
    updateSettings(s => ({ aiConsent: [...s.aiConsent.filter(k => k !== key), key] }))
    setAskConsent(false)
    void sendToAi()
  }

  const sendToAi = async () => {
    const api = window.electronAPI
    if (!api || !activeFile || aiLoading) return
    const targetId = activeFile.id
    const sent = activeFile.content
    const isJsonLines = activeFile.isJsonLines
    const requestId = crypto.randomUUID()
    aiRequest.current = requestId
    setAiTabId(targetId)
    try {
      const result = await api.ai.repair(
        requestId,
        { provider: provider.id, model: aiModel, baseUrl: settings.aiBaseUrl },
        sent,
        isJsonLines
      )
      if (!result.ok) {
        if (result.cancelled) notify(t('AI Repair cancelled'))
        else notify(t('AI error: {error}', { error: result.error }), 'error')
        return
      }
      const fenced = result.text.match(/```(?:json[l]?)?\n?([\s\S]*?)\n?```/)
      const repaired = (fenced ? fenced[1] : result.text).trim()
      let valid = false
      if (isJsonLines) {
        const lines = parseLines(repaired)
        valid = lines.records.length > 0 && lines.errors.length === 0
      } else {
        try {
          JSON.parse(repaired)
          valid = true
        } catch {
          // Reported below.
        }
      }
      if (!valid) {
        notify(t('AI Repair didn\'t return valid JSON — nothing was changed'), 'error')
        return
      }
      const current = filesRef.current.find(f => f.id === targetId)
      if (!current) return
      if (current.content !== sent) {
        notify(t('The file changed while AI Repair was running — nothing was replaced'), 'error')
        return
      }
      updateFile(targetId, { content: repaired })
      setTreeKey(k => k + 1)
      notify(t('AI repaired!'))
    } catch (e) {
      notify(t('AI error: {error}', { error: friendlyError(e) }), 'error')
    } finally {
      aiRequest.current = null
      setAiTabId(null)
    }
  }

  const handleOpenFile = async (kind?: 'import') => {
    const api = window.electronAPI
    if (!api) { notify(t('File API not available'), 'error'); return }
    let opened
    try {
      opened = await api.openFile(kind)
    } catch (e) {
      notify(t('Couldn\'t open file: {error}', { error: friendlyError(e) }), 'error')
      return
    }
    if (!opened || opened.length === 0) return
    if (openIncoming(opened) !== opened.length) return
    notify(opened.length === 1 ? opened[0].name : t('Opened {count} files', { count: opened.length }))
  }

  const handleOpenRecent = useCallback(async (path: string) => {
    const existing = files.find(f => f.filePath === path)
    if (existing) { setActiveId(existing.id); return }
    const api = window.electronAPI
    if (!api) { notify(t('File API not available'), 'error'); return }
    const result = await api.readFile(path)
    if (!result) {
      notify(t('File not found — it may have been moved or deleted'), 'error')
      setRecentFiles(prev => {
        const next = prev.filter(r => r.path !== path)
        saveRecents(next)
        return next
      })
      return
    }
    openIncoming([result])
  }, [files, openIncoming, notify])

  const saveTab = async (file: FileTab, asNewFile = false): Promise<boolean> => {
    const api = window.electronAPI
    if (!api) { notify(t('File API not available'), 'error'); return false }
    let result
    try {
      result = await api.saveFile(file.content, asNewFile ? null : file.filePath, file.name)
    } catch (e) {
      notify(t('Couldn\'t save: {error}', { error: friendlyError(e) }), 'error')
      return false
    }
    if (!result) return false
    const name = result.path.split(/[/\\]/).pop() ?? file.name
    updateFile(file.id, { filePath: result.path, name, savedContent: file.content })
    pushRecent(result.path, name)
    notify(t('Saved'))
    return true
  }

  const handleSaveFile = () => {
    if (activeFile) void saveTab(activeFile)
  }
  const handleSaveAs = () => {
    if (activeFile) void saveTab(activeFile, true)
  }

  const handleNewTab = useCallback(() => {
    const tab = makeTab(nextUntitledName(), '')
    setFiles(prev => [...prev, tab])
    setActiveId(tab.id)
  }, [])

  const closeTab = useCallback((id: string) => {
    if (id === aiTabId) cancelAi()
    setPendingCloseId(null)
    setNotification(null)
    const closing = filesRef.current.find(f => f.id === id)
    if (closing && (closing.filePath || closing.content)) {
      const { name, filePath, content, savedContent, isJsonLines } = closing
      closedTabs.current = [...closedTabs.current, { name, filePath, content, savedContent, isJsonLines }].slice(-CLOSED_MAX)
    }
    setFiles(prev => {
      const idx = prev.findIndex(f => f.id === id)
      if (idx === -1) return prev
      const next = prev.filter(f => f.id !== id)
      // No tabs left: fall back to the welcome screen instead of forcing a blank one.
      if (id === activeId && next.length > 0) {
        focusIdRef.current = next[Math.min(idx, next.length - 1)].id
      }
      return next
    })
  }, [activeId, aiTabId, cancelAi])

  const handleCloseTab = useCallback((id: string) => {
    const file = filesRef.current.find(f => f.id === id)
    if (!file) return
    if (file.content !== file.savedContent) setPendingCloseId(id)
    else closeTab(id)
  }, [closeTab])

  // Brings back the last closed tab, discarded edits included.
  const reopenTab = () => {
    const entry = closedTabs.current.pop()
    if (!entry) { notify(t('No closed tab to reopen')); return }
    const open = entry.filePath ? files.find(f => f.filePath === entry.filePath) : undefined
    if (open) { setActiveId(open.id); return }
    const tab: FileTab = { ...entry, id: nextTabId(), selectedLine: 0 }
    setFiles(prev => [...prev, tab])
    setActiveId(tab.id)
  }

  const stepTab = (step: number) => {
    const at = files.findIndex(f => f.id === activeId)
    if (at >= 0) setActiveId(files[(at + step + files.length) % files.length].id)
  }

  const pendingClose = files.find(f => f.id === pendingCloseId)

  // Arrows move between file tabs (selection follows focus), Delete closes.
  const onTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, index: number) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Delete') {
      e.preventDefault()
      handleCloseTab(files[index].id)
      return
    }
    const next =
      e.key === 'ArrowRight' ? (index + 1) % files.length
      : e.key === 'ArrowLeft' ? (index - 1 + files.length) % files.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? files.length - 1
      : e.key === 'Enter' || e.key === ' ' ? index
      : null
    if (next === null) return
    e.preventDefault()
    setActiveId(files[next].id)
    const tabs = e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')
    tabs?.[next]?.focus()
  }

  // Resize drag
  const onResizeStart = (e: React.MouseEvent) => {
    e.preventDefault()
    dragging.current = true
    const onMove = (ev: MouseEvent) => {
      if (!dragging.current || !containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      const pct = stacked
        ? ((ev.clientY - rect.top) / rect.height) * 100
        : ((ev.clientX - rect.left) / rect.width) * 100
      setLeftPct(Math.max(20, Math.min(80, pct)))
    }
    const onUp = () => { dragging.current = false; window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // A regular expression stops at the first character; trim() would copy it all.
  const isEmpty = !activeFile || !/\S/.test(activeFile.content)
  const syntaxError = activeFile && !activeFile.isJsonLines && !isEmpty ? error : null
  const errorAt = syntaxError && activeFile ? errorPosition(syntaxError, activeFile.content) : null
  const currentRecord = activeFile?.isJsonLines ? linesResult?.records[activeFile.selectedLine] : undefined
  const lineError = currentRecord?.error ? currentRecord : null

  // The one highlighted toolbar action follows the state of the document.
  // Neither applies to JSON Lines, where both would rewrite the line structure.
  const primaryAction = activeFile?.isJsonLines
    ? null
    : syntaxError
      ? { label: t('Repair'), hint: t('Fix common syntax errors (offline)'), onClick: handleRepair }
      : { label: t('Format'), hint: t('Pretty-print ({keys})', { keys: shortcutFor('doc.format', isMac) ?? '' }), onClick: handleFormat, disabled: isEmpty }

  const goToError = ({ line, column }: TextPosition) => {
    const editor = editorRef.current
    if (!editor) return
    editor.setPosition({ lineNumber: line, column })
    editor.revealLineInCenter(line)
    editor.focus()
  }

  const goToNextError = () => {
    if (!activeFile) return
    if (!activeFile.isJsonLines) {
      if (errorAt) goToError(errorAt)
      else notify(syntaxError ? t('This error has no position') : t('No errors'))
      return
    }
    const bad = linesResult?.errors ?? []
    if (bad.length === 0) { notify(t('No errors')); return }
    const at = editorRef.current?.getPosition()?.lineNumber ?? 0
    const next = bad.find(r => r.line > at) ?? bad[0]
    updateFile(activeFile.id, { selectedLine: linesResult!.records.indexOf(next) })
    goToError({ line: next.line, column: 1 })
  }

  // What a query runs against: the document, or the records of a JSON Lines file.
  const queryData = useMemo(() => {
    if (!showQuery || !activeFile) return undefined
    if (activeFile.isJsonLines) return parseLines(activeFile.content).records.filter(r => !r.error).map(r => r.value)
    try {
      return parseExact(activeFile.content)
    } catch {
      return undefined
    }
  }, [showQuery, activeFile?.content, activeFile?.isJsonLines])

  // Selects the value at a path in the editor.
  const reveal = (path: Segment[]) => {
    setShowQuery(false)
    const editor = editorRef.current
    const model = editor?.getModel()
    if (!editor || !model || !activeFile) return
    let text = activeFile.content
    let offset = 0
    let rest = path
    if (activeFile.isJsonLines) {
      const record = parseLines(text).records.filter(r => !r.error)[path[0] as number]
      if (!record) return
      offset = model.getOffsetAt({ lineNumber: record.line, column: 1 })
      text = model.getLineContent(record.line)
      rest = path.slice(1)
    }
    const span = locate(text, rest)
    if (!span) return
    const range = monaco.Range.fromPositions(model.getPositionAt(offset + span.start), model.getPositionAt(offset + span.end))
    // After the dialog has handed focus back.
    setTimeout(() => {
      editor.setSelection(range)
      editor.revealRangeInCenter(range)
      editor.focus()
    }, 0)
  }

  const openResults = (values: unknown[]) => {
    setShowQuery(false)
    const tab = makeTab(nextUntitledName(), JSON.stringify(values, null, indent))
    setFiles(prev => [...prev, { ...tab, savedContent: '' }])
    setActiveId(tab.id)
  }

  const copyResults = async (values: unknown[]) => {
    await navigator.clipboard.writeText(JSON.stringify(values, null, indent))
    notify(t('Copied to clipboard!'))
  }

  // Editing from the tree replaces only that value in the text, so the rest of
  // the document keeps its formatting. Held in a ref so tree rows don't redraw.
  const valueAt = (path: Segment[]) => {
    const file = filesRef.current.find(f => f.id === activeId)
    if (!file) return null
    let text = file.content
    let offset = 0
    if (file.isJsonLines) {
      const record = parseLines(text).records[file.selectedLine]
      if (!record || record.error) return null
      const lines = text.split('\n')
      offset = lines.slice(0, record.line - 1).reduce((sum, l) => sum + l.length + 1, 0)
      text = lines[record.line - 1]
    }
    const span = locate(text, path)
    return span && { file, start: offset + span.start, end: offset + span.end }
  }
  const treeEditingRef = useRef<TreeEditing>({ source: () => null, save: () => {} })
  treeEditingRef.current = {
    source: path => {
      const at = valueAt(path)
      return at ? at.file.content.slice(at.start, at.end) : null
    },
    save: (path, original, input) => {
      const at = valueAt(path)
      if (!at || at.file.id === aiTabId) { notify(t('That value can\'t be edited right now'), 'error'); return }
      // Text stays text; anything else takes what was typed if it is JSON.
      let literal = JSON.stringify(input)
      if (typeof original !== 'string') {
        try {
          JSON.parse(input)
          literal = input.trim()
        } catch {
          // Not JSON: keep it as text.
        }
      }
      updateFile(at.file.id, { content: at.file.content.slice(0, at.start) + literal + at.file.content.slice(at.end) })
    }
  }
  const [treeEditing] = useState<TreeEditing>(() => ({
    source: path => treeEditingRef.current.source(path),
    save: (path, original, input) => treeEditingRef.current.save(path, original, input)
  }))

  const handlePaste = async () => {
    if (!activeFile) return
    try {
      const text = await navigator.clipboard.readText()
      if (!text) { notify(t('The clipboard has no text')); return }
      updateFile(activeFile.id, { content: text })
      setTreeKey(k => k + 1)
    } catch {
      notify(t('Couldn\'t read the clipboard — paste into the editor with Ctrl/⌘+V'), 'error')
    }
  }

  const zoomEditor = (step: number) => {
    const fontSize = step === 0
      ? DEFAULT_SETTINGS.fontSize
      : Math.min(MAX_FONT, Math.max(MIN_FONT, settings.fontSize + step))
    updateSettings({ fontSize })
    notify(t('Editor text size {size}', { size: fontSize }))
  }

  const searchTree = () => {
    updateSettings({ showTree: true })
    // The field may only exist after the tree panel is back.
    setTimeout(() => treeSearchRef.current?.focus(), 0)
  }

  const open = !!activeFile
  const commands: Record<CommandId, CommandHandler> = {
    'file.new': { run: handleNewTab },
    'file.open': { run: () => void handleOpenFile() },
    'file.import': { run: () => void handleOpenFile('import') },
    'file.save': { run: handleSaveFile, enabled: open },
    'file.saveAs': { run: handleSaveAs, enabled: open },
    'file.copyAll': { run: () => void handleCopyAll(), enabled: open },
    'file.exportYaml': { run: () => void handleExportYaml(), enabled: open },
    'file.exportCsv': { run: () => void handleExportCsv(), enabled: open },
    'tab.close': { run: () => handleCloseTab(activeId), enabled: open },
    'tab.reopen': { run: reopenTab },
    'tab.next': { run: () => stepTab(1), enabled: files.length > 1 },
    'tab.prev': { run: () => stepTab(-1), enabled: files.length > 1 },
    'doc.format': { run: handleFormat, enabled: open && !activeFile?.isJsonLines },
    'doc.minify': { run: handleMinify, enabled: open && !activeFile?.isJsonLines },
    'doc.repair': { run: handleRepair, enabled: open && !activeFile?.isJsonLines },
    'doc.aiRepair': { run: () => void handleAiRepair(), enabled: open && !aiLoading },
    'doc.sortKeys': { run: handleSortKeys, enabled: open && !activeFile?.isJsonLines },
    'doc.escape': { run: handleEscape, enabled: open },
    'doc.unescape': { run: handleUnescape, enabled: open },
    'doc.jsonLines': { run: handleToggleJsonLines, enabled: open },
    'doc.nextError': { run: goToNextError, enabled: open },
    'doc.clear': { run: handleClear, enabled: open },
    'tools.compare': { run: handleOpenCompare, enabled: open },
    'tools.query': { run: () => setShowQuery(true), enabled: open },
    'tools.searchAll': { run: () => setShowSearchAll(true), enabled: open },
    'tools.reportAi': { run: () => { window.open(reportAiUrl(), '_blank') } },
    'tools.schema': { run: () => { setSchemaResult(null); setShowSchema(true) }, enabled: open },
    'view.palette': { run: () => setShowPalette(true) },
    'view.settings': { run: () => setSettingsSection('appearance') },
    'view.tree': { run: () => updateSettings(s => ({ showTree: !s.showTree })) },
    'view.searchTree': { run: searchTree, enabled: open },
    'view.zoomIn': { run: () => zoomEditor(1) },
    'view.zoomOut': { run: () => zoomEditor(-1) },
    'view.zoomReset': { run: () => zoomEditor(0) }
  }

  // Keyboard shortcuts. Capture phase: they win over the editor's own bindings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      if (mod && !e.altKey && !e.shiftKey && /^[1-9]$/.test(e.key)) {
        const target = files[Number(e.key) - 1]
        if (target) { e.preventDefault(); e.stopPropagation(); setActiveId(target.id) }
        return
      }
      const id = commandForEvent(e, isMac)
      if (!id) return
      e.preventDefault()
      e.stopPropagation()
      if (commands[id].enabled !== false) commands[id].run()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  // Hover / quick-fix support. Registered once; reads the latest state through a ref.
  const fixContext = useRef({ isJsonLines: false, aiName, aiRepair: handleAiRepair })
  fixContext.current = { isJsonLines: !!activeFile?.isJsonLines, aiName, aiRepair: handleAiRepair }
  useEffect(() => {
    const registration = registerErrorFixes({
      editor: () => editorRef.current,
      isJsonLines: () => fixContext.current.isJsonLines,
      aiName: () => fixContext.current.aiName,
      onAiRepair: () => void fixContext.current.aiRepair()
    })
    return () => registration.dispose()
  }, [])

  const paletteItems: PaletteItem[] = !showPalette ? [] : [
    ...(Object.keys(COMMANDS) as CommandId[])
      .filter(id => id !== 'view.palette' && commands[id].enabled !== false)
      .map(id => ({
        id,
        title: t(COMMANDS[id].title),
        group: t(COMMANDS[id].group),
        shortcut: shortcutFor(id, isMac),
        run: commands[id].run
      })),
    ...THEMES.map(theme => ({
      id: `theme-${theme.id}`,
      title: t('Theme: {name}', { name: t(theme.name) }),
      group: t('View'),
      run: () => updateSettings({ theme: theme.id })
    })),
    ...recentFiles.map((r, i) => ({
      id: `recent-${i}`,
      title: t('Open recent: {name}', { name: r.name }),
      group: t('File'),
      run: () => void handleOpenRecent(r.path)
    }))
  ]

  const linesErrors = linesResult?.errors.length ?? 0
  const linesCount = linesResult?.records.length ?? 0
  const editorShare = settings.showTree ? leftPct : 100
  const sized = (percent: number) => (stacked ? { height: `${percent}%` } : { width: `${percent}%` })

  return (
    <div className="app" key={lang}>

      {/* ── Mode tab bar ── */}
      <div className="tab-bar">
        <div className="app-brand">
          <img src={jamIcon} className="app-brand__logo" alt="" />
          <span className="app-brand__name">JAMP</span>
        </div>
        <div className="tab-bar__spacer" />
        <Tip label={t('Command palette')} shortcut={shortcutFor('view.palette', isMac)}>
          <button className="tab-bar__btn" onClick={() => setShowPalette(true)} aria-label={t('Command palette')}>
            <Icon name="command" />
          </button>
        </Tip>
        <Tip label={t('Settings')} shortcut={shortcutFor('view.settings', isMac)}>
          <button className="tab-bar__btn" onClick={() => setSettingsSection('appearance')} aria-label={t('Settings')}>
            <Icon name="settings" />
          </button>
        </Tip>
      </div>

      {!activeFile && (
        <Welcome
          onOpenFile={() => void handleOpenFile()}
          onNewFile={handleNewTab}
          recentFiles={recentFiles}
          onOpenRecent={handleOpenRecent}
          isMac={isMac}
        />
      )}

      {activeFile && (
        <>
          {/* ── Open-file tabs ── */}
          <div className="file-tab-bar">
            <div className="file-tab-bar__scroll" role="tablist" aria-label={t('Open files')}>
              {files.map((f, index) => {
                const dirty = f.content !== f.savedContent
                return (
                  <div
                    key={f.id}
                    className={`file-tab${f.id === activeFile.id ? ' file-tab--active' : ''}${f.id === draggedTabId ? ' file-tab--dragging' : ''}${f.id === dragOverTabId && f.id !== draggedTabId ? ' file-tab--drag-over' : ''}`}
                    role="tab"
                    aria-selected={f.id === activeFile.id}
                    tabIndex={f.id === activeFile.id ? 0 : -1}
                    onKeyDown={e => onTabKeyDown(e, index)}
                    onClick={() => setActiveId(f.id)}
                    title={f.filePath ?? f.name}
                    draggable
                    onDragStart={e => {
                      setDraggedTabId(f.id)
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('application/x-jtools-tab', f.id)
                    }}
                    onDragOver={e => {
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                      if (draggedTabId && draggedTabId !== f.id) setDragOverTabId(f.id)
                    }}
                    onDragLeave={() => setDragOverTabId(prev => (prev === f.id ? null : prev))}
                    onDrop={e => {
                      e.preventDefault()
                      e.stopPropagation()
                      if (draggedTabId) reorderTabs(draggedTabId, f.id)
                      setDraggedTabId(null)
                      setDragOverTabId(null)
                    }}
                    onDragEnd={() => { setDraggedTabId(null); setDragOverTabId(null) }}
                  >
                    {f.id === aiTabId
                      ? <span className="spinner spinner--small" role="img" aria-label={t('AI Repair running')} />
                      : <Icon name="file" size={13} className="file-tab__icon" />}
                    <span className="file-tab__name">{f.name}</span>
                    {dirty && <span className="file-tab__dot" title={t('Unsaved changes')} />}
                    <button
                      className="file-tab__close"
                      onClick={e => { e.stopPropagation(); handleCloseTab(f.id) }}
                      title={t('Close ({keys})', { keys: shortcutFor('tab.close', isMac) ?? '' })}
                      aria-label={t('Close {name}', { name: f.name })}
                      tabIndex={f.id === activeFile.id ? 0 : -1}
                    >
                      <Icon name="close" size={11} />
                    </button>
                  </div>
                )
              })}
            </div>
            <Tip label={t('New file')} shortcut={shortcutFor('file.new', isMac)}>
              <button className="file-tab-new" onClick={handleNewTab} aria-label={t('New file')}>
                <Icon name="plus" size={14} />
              </button>
            </Tip>
          </div>

          <Toolbar
            primaryAction={primaryAction}
            onFormat={handleFormat}
            onMinify={handleMinify}
            onRepair={handleRepair}
            onSortKeys={handleSortKeys}
            onEscape={handleEscape}
            onUnescape={handleUnescape}
            onCopyAll={handleCopyAll}
            onOpenFile={() => void handleOpenFile()}
            onImport={() => void handleOpenFile('import')}
            onSaveFile={handleSaveFile}
            onSaveAs={handleSaveAs}
            onClear={handleClear}
            isJsonLines={activeFile.isJsonLines}
            onToggleJsonLines={handleToggleJsonLines}
            onAiRepair={handleAiRepair}
            onReportAi={() => window.open(reportAiUrl(), '_blank')}
            onOpenAiSettings={() => setSettingsSection('ai')}
            aiLoading={aiLoading}
            aiName={aiName}
            onCompare={handleOpenCompare}
            canCompare={files.length >= 2}
            onSearchAll={() => setShowSearchAll(true)}
            onValidateSchema={() => { setSchemaResult(null); setShowSchema(true) }}
            onQuery={() => setShowQuery(true)}
            onExportYaml={handleExportYaml}
            onExportCsv={handleExportCsv}
            showIconBar={settings.showIconBar}
            isMac={isMac}
          />

          <div className={`main${stacked ? ' main--stacked' : ''}`} ref={containerRef}>
            {/* Editor panel */}
            <div className="panel panel--editor" style={sized(editorShare)}>
              {aiTabId === activeFile.id && (
                <div className="ai-progress" role="status">
                  <span className="spinner" aria-hidden="true" />
                  <span>{t('AI Repair is working…')}</span>
                  <button className="btn" onClick={cancelAi}>{t('Cancel')}</button>
                </div>
              )}
              <Editor
                path={activeFile.id}
                value={activeFile.content}
                onMount={editor => {
                  editorRef.current = editor
                  applyEditorTheme(isDarkTheme(settings.theme))
                  setEditorReady(true)
                  editor.onDidDispose(() => setEditorReady(false))
                }}
                onChange={v => updateFile(activeFile.id, { content: v ?? '' })}
                language="json"
                theme={EDITOR_THEME}
                loading={<EditorSkeleton />}
                options={{
                  readOnly: aiTabId === activeFile.id,
                  minimap: { enabled: settings.minimap },
                  fontSize: settings.fontSize,
                  fontFamily: fontStack(settings.fontFamily),
                  wordWrap: settings.wordWrap ? 'on' : 'off',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  detectIndentation: false,
                  tabSize: settings.indent === 'tab' ? 4 : settings.indent,
                  insertSpaces: settings.indent !== 'tab',
                  lineNumbers: settings.lineNumbers ? 'on' : 'off',
                  renderWhitespace: settings.whitespace ? 'all' : 'none',
                  folding: true,
                  bracketPairColorization: { enabled: true },
                  // Lets hovers and menus escape the panel instead of being clipped.
                  fixedOverflowWidgets: true
                }}
              />
            </div>

            {settings.showTree && (
              <>
                {/* Resize handle */}
                <div className="resize-handle" onMouseDown={onResizeStart} title={t('Drag to resize')} />

                {/* Tree panel */}
                <div className="panel panel--tree" style={sized(100 - leftPct)}>
                  <div className="tree-header">
                    <input
                      ref={treeSearchRef}
                      className="tree-search-input"
                      type="search"
                      placeholder={t('Search keys and values…')}
                      aria-label={t('Search keys and values')}
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                    />
                    {activeFile.isJsonLines && linesResult && linesResult.records.length > 0 && (
                      <JsonLinesNav
                        lines={linesResult}
                        selected={activeFile.selectedLine}
                        onSelect={i => {
                          updateFile(activeFile.id, { selectedLine: i })
                          setParsedData(linesResult.records[i]?.value ?? null)
                        }}
                      />
                    )}
                  </div>

                  {isEmpty ? (
                    <EmptyState onOpenFile={() => void handleOpenFile()} onPaste={handlePaste} />
                  ) : lineError ? (
                    <ErrorState
                      title={t('Line {line} isn\'t valid JSON', { line: lineError.line })}
                      message={lineError.error ?? ''}
                      position={{ line: lineError.line, column: 1 }}
                      onGoToError={goToError}
                    />
                  ) : syntaxError ? (
                    <ErrorState message={syntaxError} position={errorAt} onRepair={handleRepair} onGoToError={goToError} />
                  ) : parsedData !== null ? (
                    <JsonTree key={`${activeFile.id}-${treeKey}`} data={parsedData} search={search} onNotify={notify} editing={treeEditing} />
                  ) : (
                    <div className="tree-placeholder">{error ?? t('Nothing to show')}</div>
                  )}
                </div>
              </>
            )}
          </div>

          {settings.showStatusBar && (
            <StatusBar
              content={activeFile.content}
              parsedData={parsedData}
              error={error}
              errorLine={errorAt?.line}
              isEmpty={isEmpty}
              isJsonLines={activeFile.isJsonLines}
              jsonLinesCount={linesCount}
              linesErrors={linesErrors}
              autoSave={settings.autoSave}
            />
          )}
        </>
      )}

      {/* ── Toast ── */}
      {notification && (
        <div
          className={`toast${notification.kind === 'error' ? ' toast--error' : ''}`}
          key={notification.msg}
          role={notification.kind === 'error' ? 'alert' : 'status'}
        >
          <Icon name={notification.kind === 'error' ? 'warning' : 'check'} className="toast__icon" />
          <span>{notification.msg}</span>
          {notification.kind === 'error' && (
            <button className="toast__close" onClick={() => setNotification(null)} aria-label={t('Dismiss')}>
              <Icon name="close" size={13} />
            </button>
          )}
        </div>
      )}

      {settingsSection && (
        <SettingsDialog
          section={settingsSection}
          onSectionChange={setSettingsSection}
          settings={settings}
          update={updateSettings}
          keyStatus={keyStatus}
          onKeyStatus={setKeyStatus}
          recentCount={recentFiles.length}
          onClearRecents={() => { setRecentFiles([]); saveRecents([]) }}
          isMac={isMac}
          onClose={() => setSettingsSection(null)}
        />
      )}

      {askConsent && activeFile && (
        <Modal overlayClassName="api-modal-overlay" className="api-modal" label={t('Send document to AI')} onClose={() => setAskConsent(false)}>
          <h3>{t('Send this document to {name}?', { name: provider.id === 'custom' ? t('your server') : provider.shortName })}</h3>
          <p>
            {t('The whole document ({size}) will be sent to {host} with your API key, under that provider\'s terms. Check that it holds nothing you are not allowed to share.', {
              size: formatBytes(new Blob([activeFile.content]).size),
              host: destinationHost(provider.id, settings.aiBaseUrl)
            })}
          </p>
          <p>{t('You won\'t be asked again for this provider. You can withdraw the permission in Settings → AI.')}</p>
          <div className="api-modal__btns">
            <button className="btn btn--link" onClick={() => { setAskConsent(false); setSettingsSection('privacy') }}>{t('Privacy policy')}</button>
            <button className="btn" autoFocus onClick={() => setAskConsent(false)}>{t('Cancel')}</button>
            <button className="btn btn--primary" onClick={allowAndSend}>{t('Allow and send')}</button>
          </div>
        </Modal>
      )}

      {showQuery && activeFile && (
        <QueryDialog
          data={queryData}
          query={query}
          onQueryChange={setQuery}
          onReveal={reveal}
          onOpenResults={openResults}
          onCopy={values => void copyResults(values)}
          onClose={() => setShowQuery(false)}
        />
      )}

      {showPalette && <CommandPalette items={paletteItems} onClose={() => setShowPalette(false)} />}

      {pendingClose && (
        <Modal overlayClassName="api-modal-overlay" className="api-modal" label={t('Unsaved changes')} onClose={() => setPendingCloseId(null)}>
          <h3>{t('Save changes to {name}?', { name: pendingClose.name })}</h3>
          <p>{t('Your changes will be lost if you close without saving.')}</p>
          <div className="api-modal__btns">
            <button className="btn btn--danger" onClick={() => closeTab(pendingClose.id)}>{t('Don\'t save')}</button>
            <button className="btn" onClick={() => setPendingCloseId(null)}>{t('Cancel')}</button>
            <button
              className="btn btn--primary"
              autoFocus
              onClick={async () => { if (await saveTab(pendingClose)) closeTab(pendingClose.id) }}
            >
              {t('Save')}
            </button>
          </div>
        </Modal>
      )}

      {/* ── Compare files modal ── */}
      {showCompare && (() => {
        const leftFile = files.find(f => f.id === compareLeftId)
        const rightFile = files.find(f => f.id === compareRightId)
        return (
          <Modal overlayClassName="compare-modal-overlay" className="compare-modal" label={t('Compare files')} onClose={() => setShowCompare(false)}>
              <div className="compare-modal__header">
                <h3>{t('Compare files')}</h3>
                <button className="compare-modal__close" onClick={() => setShowCompare(false)} aria-label={t('Close')}><Icon name="close" size={13} /></button>
              </div>
              <div className="compare-modal__pickers">
                <select
                  className="compare-modal__select"
                  aria-label={t('Left file')}
                  value={compareLeftId}
                  onChange={e => setCompareLeftId(e.target.value)}
                >
                  {files.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
                <span className="compare-modal__vs">vs</span>
                <select
                  className="compare-modal__select"
                  aria-label={t('Right file')}
                  value={compareRightId}
                  onChange={e => setCompareRightId(e.target.value)}
                >
                  {files.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </div>
              <div className="compare-modal__diff">
                <DiffEditor
                  original={leftFile?.content ?? ''}
                  modified={rightFile?.content ?? ''}
                  language="json"
                  theme={EDITOR_THEME}
                  loading={<EditorSkeleton />}
                  options={{
                    readOnly: true,
                    renderSideBySide: true,
                    minimap: { enabled: false },
                    fontSize: settings.fontSize,
                    fontFamily: fontStack(settings.fontFamily),
                    wordWrap: 'on',
                    scrollBeyondLastLine: false
                  }}
                />
              </div>
          </Modal>
        )
      })()}

      {/* ── Search all files modal ── */}
      {showSearchAll && (
        <Modal overlayClassName="search-all-overlay" className="search-all-modal" label={t('Search all files')} onClose={() => setShowSearchAll(false)}>
            <div className="search-all__header">
              <input
                className="search-all__input"
                type="search"
                autoFocus
                placeholder={t('Search across all open files…')}
                aria-label={t('Search across all open files')}
                value={globalSearch}
                onChange={e => setGlobalSearch(e.target.value)}
              />
              <button className="compare-modal__close" onClick={() => setShowSearchAll(false)} aria-label={t('Close')}><Icon name="close" size={13} /></button>
            </div>
            <div className="search-all__results">
              {globalSearch.trim() === '' ? (
                <p className="search-all__hint">{t('Type to search every open tab')}</p>
              ) : searchResults.length === 0 ? (
                <p className="search-all__hint">{t('No matches in any open file')}</p>
              ) : (
                searchResults.map(({ file, matches }) => (
                  <div key={file.id} className="search-all__group">
                    <button className="search-all__file" onClick={() => handleJumpToMatch(file.id)}>
                      <Icon name="file" size={13} /> {file.name} <span className="search-all__count">{matches.length}</span>
                    </button>
                    {matches.slice(0, 5).map(m => (
                      <button key={m.line} className="search-all__line" onClick={() => handleJumpToMatch(file.id)}>
                        <span className="search-all__line-no">{m.line}</span>
                        <span className="search-all__line-text">{m.text.slice(0, 160)}</span>
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
        </Modal>
      )}

      {/* ── JSON Schema validation modal ── */}
      {showSchema && (
        <Modal overlayClassName="schema-modal-overlay" className="schema-modal" label={t('Validate against JSON Schema')} onClose={() => setShowSchema(false)}>
            <div className="compare-modal__header">
              <h3>{t('Validate against JSON Schema')}</h3>
              <button className="compare-modal__close" onClick={() => setShowSchema(false)} aria-label={t('Close')}><Icon name="close" size={13} /></button>
            </div>
            <div className="schema-modal__body">
              <textarea
                className="schema-modal__textarea"
                placeholder={t('Paste a JSON Schema here…')}
                aria-label="JSON Schema"
                value={schemaText}
                onChange={e => setSchemaText(e.target.value)}
                spellCheck={false}
              />
              <div className="schema-modal__actions">
                <button className="btn btn--primary" onClick={handleValidateSchema}>
                  {t('Validate active file')}
                </button>
              </div>
              {schemaResult && (
                <div className={`schema-result${schemaResult.valid ? ' schema-result--ok' : ' schema-result--error'}`}>
                  {schemaResult.valid ? (
                    <p><Icon name="check" size={13} /> {t('Valid — matches the schema')}</p>
                  ) : (
                    <ul className="schema-result__list">
                      {schemaResult.errors.map((e, i) => (
                        <li key={i}>
                          <code>{e.path}</code> {e.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
        </Modal>
      )}

      {/* ── Drag & drop overlay ── */}
      {isDraggingOver && (
        <div className="drop-overlay">
          <div className="drop-overlay__card"><Icon name="folder" size={20} /> {t('Drop to open')}</div>
        </div>
      )}
    </div>
  )
}
