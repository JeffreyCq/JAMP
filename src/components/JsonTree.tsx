import React, { useState, useCallback, useMemo, useRef, memo } from 'react'
import { Icon } from './Icon'
import type { Segment } from '../utils/jsonPath'
import { t } from '../shared/i18n'
import { isExactNumber, numberText, parseExact } from '../utils/jsonUtils'

const PAGE_SIZE = 200
// "Expand All" stops here; opening more than this at once freezes the window.
const MAX_EXPANDED = 5000
const ROOT: Segment[] = []

export interface TreeEditing {
  // The value as written in the document, so long numbers aren't rounded.
  source: (path: Segment[]) => string | null
  save: (path: Segment[], original: unknown, input: string) => void
}

function getType(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (isExactNumber(value)) return 'number'
  return typeof value
}

function childPath(parentPath: string, key: string | number): string {
  if (parentPath === '') return typeof key === 'number' ? `[${key}]` : key
  if (typeof key === 'number') return `${parentPath}[${key}]`
  return `${parentPath}.${key}`
}

function jsonPathOf(path: string): string {
  // Strip embedded-JSON marker (~) from display path
  return '$.' + path.replace(/~+/g, '')
}

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text) } catch { /* ignore */ }
}

// Detect if a string value looks like JSON object/array and try parsing it
function tryParseEmbeddedJson(str: string): unknown | null {
  const trimmed = str.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null
  try { return parseExact(str) } catch { return null }
}

// ─── Value renderer ───────────────────────────────────────────────────────────

function ValueDisplay({ value, truncate = true }: { value: unknown; truncate?: boolean }) {
  const type = getType(value)
  if (type === 'string') {
    const str = value as string
    if (truncate && str.length > 120)
      return <span className="tree-string" title={str}>"{str.slice(0, 120)}<span className="tree-ellipsis">…</span>"</span>
    return <span className="tree-string">"{str}"</span>
  }
  if (type === 'number') return <span className="tree-number">{numberText(value)}</span>
  if (type === 'boolean') return <span className="tree-boolean">{String(value)}</span>
  if (type === 'null') return <span className="tree-null">null</span>
  return null
}

// ─── Value editor ─────────────────────────────────────────────────────────────

function ValueInput({ initial, onSave, onCancel }: {
  initial: string
  onSave: (text: string) => void
  onCancel: () => void
}) {
  const [text, setText] = useState(initial)
  // Enter and Escape also blur; only the first of them counts.
  const done = useRef(false)
  const finish = (save: boolean) => {
    if (done.current) return
    done.current = true
    if (save && text !== initial) onSave(text)
    else onCancel()
  }
  const shared = {
    className: 'tn-input',
    autoFocus: true,
    spellCheck: false,
    value: text,
    'aria-label': t('New value'),
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => e.currentTarget.select(),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(e.target.value),
    onBlur: () => finish(true),
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); finish(false) }
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true) }
    }
  }
  // A one-line field would silently drop line breaks.
  return initial.includes('\n')
    ? <textarea {...shared} rows={Math.min(8, initial.split('\n').length)} />
    : <input {...shared} size={Math.min(60, Math.max(8, text.length + 1))} />
}

// ─── Tree node ────────────────────────────────────────────────────────────────

interface NodeProps {
  nodeKey: string | number | null
  value: unknown
  path: string
  depth: number
  expanded: Set<string>
  onToggle: (path: string) => void
  // Paths of string nodes whose values are shown as embedded JSON trees
  jsonExpanded: Set<string>
  onJsonExpand: (path: string) => void
  search: string
  isLast: boolean
  onNotify: (msg: string) => void
  // True when this node is inside an embedded JSON subtree (for visual styling)
  isEmbedded?: boolean
  segments: Segment[]
  // Absent inside embedded JSON, which is edited as the string that holds it.
  editing?: TreeEditing
}

const TreeNode = memo(function TreeNode(props: NodeProps) {
  const {
    nodeKey, value, path, depth,
    expanded, onToggle,
    jsonExpanded, onJsonExpand,
    search, isLast, onNotify, isEmbedded, segments, editing
  } = props

  const [hovered, setHovered] = useState(false)
  // Keyboard focus anywhere in the row reveals the same actions as hovering.
  const [focused, setFocused] = useState(false)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [draft, setDraft] = useState<string | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)

  const type = getType(value)
  const isExpandable = type === 'object' || type === 'array'
  const isOpen = expanded.has(path)

  const entries = useMemo<[string | number, unknown][]>(() => {
    if (!isExpandable) return []
    if (Array.isArray(value)) return (value as unknown[]).map((v, i) => [i, v])
    return Object.entries(value as Record<string, unknown>)
  }, [value, isExpandable])

  const count = entries.length
  const childSegments = useMemo(() => entries.map(([k]) => [...segments, k]), [entries, segments])
  const editable = !isExpandable && !!editing
  const startEditing = () => {
    if (!editable) return
    setDraft(type === 'string' ? (value as string) : editing.source(segments) ?? numberText(value))
  }
  const stopEditing = () => {
    setDraft(null)
    rowRef.current?.focus()
  }
  const bracket = type === 'array' ? ['[', ']'] : ['{', '}']

  // For string nodes: detect embedded JSON
  const embeddedJson = useMemo(() => {
    if (type !== 'string') return null
    return tryParseEmbeddedJson(value as string)
  }, [type, value])

  const isJsonOpen = jsonExpanded.has(path)

  // Search match
  const matched = useMemo(() => {
    if (!search) return false
    const s = search.toLowerCase()
    const keyMatch = nodeKey !== null && String(nodeKey).toLowerCase().includes(s)
    const valMatch = !isExpandable && numberText(value).toLowerCase().includes(s)
    return keyMatch || valMatch
  }, [search, nodeKey, value, isExpandable])

  const handleCopyPath = useCallback(async () => {
    await copy(jsonPathOf(path))
    onNotify(t('Copied: {path}', { path: jsonPathOf(path) }))
  }, [path, onNotify])

  const handleCopyValue = useCallback(async () => {
    await copy(JSON.stringify(value, null, 2))
    onNotify(t('Value copied!'))
  }, [value, onNotify])

  const handleCopyFormatted = useCallback(async () => {
    if (embeddedJson !== null) {
      await copy(JSON.stringify(embeddedJson, null, 2))
      onNotify(t('Formatted body copied!'))
    }
  }, [embeddedJson, onNotify])

  // Shared child props
  const childProps = {
    expanded, onToggle, jsonExpanded, onJsonExpand,
    search, onNotify
  }

  // The value, or the field that replaces it while it is being edited.
  const shownValue = draft !== null && editing ? (
    <ValueInput
      initial={draft}
      onCancel={stopEditing}
      onSave={text => { stopEditing(); editing.save(segments, value, text) }}
    />
  ) : (
    <span className={editable ? 'tn-value' : undefined} onDoubleClick={startEditing} title={editable ? t('Double-click to edit') : undefined}>
      <ValueDisplay value={value} />
    </span>
  )

  return (
    <div className={`tn${isEmbedded ? ' tn--embedded-root' : ''}`}>
      <div
        className={`tn-row${matched ? ' tn-row--match' : ''}`}
        style={{ paddingLeft: depth * 16 }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        ref={rowRef}
        data-row
        role="treeitem"
        aria-level={depth + 1}
        aria-expanded={isExpandable ? isOpen : undefined}
        tabIndex={depth === 0 ? 0 : -1}
        onFocus={() => setFocused(true)}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocused(false) }}
        onKeyDown={e => {
          if (e.target !== e.currentTarget) return
          if (editable && (e.key === 'F2' || (e.key === 'Enter' && embeddedJson === null))) {
            e.preventDefault()
            startEditing()
            return
          }
          const toggleThis = isExpandable ? () => onToggle(path)
            : embeddedJson !== null ? () => onJsonExpand(path) : null
          const open = isExpandable ? isOpen : isJsonOpen
          if (toggleThis && (e.key === 'Enter' || e.key === ' ' ||
              (e.key === 'ArrowRight' && !open) || (e.key === 'ArrowLeft' && open))) {
            e.preventDefault()
            toggleThis()
          }
        }}
      >
        {/* Toggle arrow */}
        {isExpandable ? (
          <button className="tn-toggle" tabIndex={-1} onClick={() => onToggle(path)} aria-label={isOpen ? t('Collapse') : t('Expand')}>
            <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={12} />
          </button>
        ) : type === 'string' && embeddedJson !== null ? (
          // String with embedded JSON — show expand/collapse arrow
          <button
            className={`tn-toggle tn-toggle--json${isJsonOpen ? ' tn-toggle--json-open' : ''}`}
            onClick={() => onJsonExpand(path)}
            tabIndex={-1}
            title={isJsonOpen ? t('Collapse embedded JSON') : t('Expand embedded JSON as tree')}
          >
            <Icon name={isJsonOpen ? 'chevronDown' : 'chevronRight'} size={12} />
          </button>
        ) : (
          <span className="tn-toggle tn-toggle--leaf" />
        )}

        {/* Key */}
        {nodeKey !== null && (
          <span className={`tn-key${matched ? ' tn-key--match' : ''}`}>
            {typeof nodeKey === 'number'
              ? <span className="tn-index">{nodeKey}</span>
              : <span>"{nodeKey}"</span>
            }
            <span className="tn-colon">: </span>
          </span>
        )}

        {/* Value / bracket */}
        {isExpandable ? (
          isOpen ? (
            <span className="tn-bracket">{bracket[0]}</span>
          ) : (
            <span className="tn-collapsed" onClick={() => onToggle(path)} title={t('Click to expand')}>
              <span className="tn-bracket">{bracket[0]}</span>
              <span className="tn-count">{count}</span>
              <span className="tn-bracket">{bracket[1]}</span>
              {!isLast && <span className="tn-comma">,</span>}
            </span>
          )
        ) : type === 'string' && embeddedJson !== null ? (
          // String with embedded JSON
          isJsonOpen ? (
            // Show badge instead of raw string when expanded
            <span className="tn-json-badge">{Array.isArray(embeddedJson) ? '[ JSON ]' : '{ JSON }'}</span>
          ) : (
            <>
              {shownValue}
              <span className="tn-json-hint" title={t('Contains embedded JSON — use the arrow to expand')}>
                {Array.isArray(embeddedJson) ? '[…]' : '{…}'}
              </span>
              {!isLast && <span className="tn-comma">,</span>}
            </>
          )
        ) : (
          <>
            {shownValue}
            {!isLast && <span className="tn-comma">,</span>}
          </>
        )}

        {/* Hover actions */}
        {(hovered || focused) && draft === null && (
          <div className="tn-actions">
            {editable && (
              <button className="tn-act" onClick={startEditing} title={t('Edit value (F2)')}>
                {t('edit')}
              </button>
            )}
            {embeddedJson !== null && !isJsonOpen && (
              <button className="tn-act tn-act--json" onClick={() => onJsonExpand(path)} title={t('Parse string as JSON tree')}>
                {t('parse')}
              </button>
            )}
            {embeddedJson !== null && (
              <button className="tn-act" onClick={handleCopyFormatted} title={t('Copy formatted JSON')}>
                {t('fmt')}
              </button>
            )}
            <button className="tn-act" onClick={handleCopyPath} title={t('Copy JSONPath')}>
              {t('path')}
            </button>
            <button className="tn-act" onClick={handleCopyValue} title={t('Copy raw value')}>
              {t('copy')}
            </button>
          </div>
        )}
      </div>

      {/* Embedded JSON subtree */}
      {type === 'string' && embeddedJson !== null && isJsonOpen && (
        <div className="tn-embedded">
          <TreeNode
            nodeKey={null}
            value={embeddedJson}
            path={path + '~'}
            depth={depth + 1}
            segments={ROOT}
            {...childProps}
            isLast={true}
            isEmbedded={true}
          />
          <div className="tn-row" style={{ paddingLeft: depth * 16 }}>
            <span className="tn-toggle tn-toggle--leaf" />
            {!isLast && <span className="tn-comma">,</span>}
          </div>
        </div>
      )}

      {/* Object / array children */}
      {isExpandable && isOpen && (
        <>
          {entries.slice(0, limit).map(([k, v], i) => (
            <TreeNode
              key={String(k)}
              nodeKey={k}
              value={v}
              path={childPath(path, k)}
              depth={depth + 1}
              segments={childSegments[i]}
              editing={editing}
              {...childProps}
              isLast={i === entries.length - 1}
            />
          ))}
          {entries.length > limit && (
            <button className="tn-more" style={{ marginLeft: (depth + 1) * 16 }} onClick={() => setLimit(n => n + PAGE_SIZE)}>
              {t('Show {count} more ({hidden} hidden)', { count: Math.min(PAGE_SIZE, entries.length - limit), hidden: entries.length - limit })}
            </button>
          )}
          <div className="tn-row" style={{ paddingLeft: depth * 16 }}>
            <span className="tn-toggle tn-toggle--leaf" />
            <span className="tn-bracket">{bracket[1]}</span>
            {!isLast && <span className="tn-comma">,</span>}
          </div>
        </>
      )}
    </div>
  )
})

// ─── Public component ─────────────────────────────────────────────────────────

interface JsonTreeProps {
  data: unknown
  search: string
  onNotify: (msg: string) => void
  editing?: TreeEditing
}

function defaultExpanded(data: unknown): Set<string> {
  const paths = new Set<string>([''])
  if (data !== null && typeof data === 'object' && !isExactNumber(data)) {
    const entries = Array.isArray(data)
      ? (data as unknown[]).map((v, i) => [i, v] as [number, unknown])
      : Object.entries(data as object)
    entries.forEach(([k]) => paths.add(childPath('', k as string | number)))
  }
  return paths
}

function collectAllPaths(data: unknown): Set<string> {
  const paths = new Set<string>()
  const visit = (value: unknown, path: string, depth: number) => {
    if (depth >= 50 || paths.size >= MAX_EXPANDED || value === null || typeof value !== 'object' || isExactNumber(value)) return
    paths.add(path)
    if (Array.isArray(value)) {
      // Only the first page of a long list is on screen.
      for (let i = 0; i < Math.min(value.length, PAGE_SIZE); i++) visit(value[i], childPath(path, i), depth + 1)
    } else {
      for (const [k, v] of Object.entries(value)) visit(v, childPath(path, k), depth + 1)
    }
  }
  visit(data, '', 0)
  return paths
}

export function JsonTree({ data, search, onNotify, editing }: JsonTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => defaultExpanded(data))
  const [jsonExpanded, setJsonExpanded] = useState<Set<string>>(new Set())

  const toggle = useCallback((path: string) => {
    setExpanded(prev => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })
  }, [])

  const toggleJson = useCallback((path: string) => {
    setJsonExpanded(prev => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })
  }, [])

  const expandAll = useCallback(() => {
    setExpanded(collectAllPaths(data))
  }, [data])

  const collapseAll = useCallback(() => {
    setExpanded(new Set(['']))
    setJsonExpanded(new Set())
  }, [])

  // Up / Down walk the visible rows; Tab from a row reaches its copy actions.
  const moveBetweenRows = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-row]'))
    const current = (e.target as HTMLElement).closest<HTMLElement>('[data-row]')
    const next = current && rows[rows.indexOf(current) + (e.key === 'ArrowDown' ? 1 : -1)]
    if (!next) return
    e.preventDefault()
    next.focus()
  }, [])

  if (data === undefined || data === null) {
    return <div className="tree-empty">{t('No valid JSON to display')}</div>
  }

  return (
    <div className="tree-wrap">
      <div className="tree-controls">
        <button className="tree-ctrl" onClick={expandAll}>{t('Expand All')}</button>
        <button className="tree-ctrl" onClick={collapseAll}>{t('Collapse All')}</button>
      </div>
      <div className="tree-scroll" role="tree" aria-label={t('JSON tree')} onKeyDown={moveBetweenRows}>
        <TreeNode
          nodeKey={null}
          value={data}
          path=""
          depth={0}
          expanded={expanded}
          onToggle={toggle}
          jsonExpanded={jsonExpanded}
          onJsonExpand={toggleJson}
          search={search}
          isLast={true}
          onNotify={onNotify}
          segments={ROOT}
          editing={editing}
        />
      </div>
    </div>
  )
}
