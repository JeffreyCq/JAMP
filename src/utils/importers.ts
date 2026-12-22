// Turns YAML and CSV files into JSON text.
import { loadAll, CORE_SCHEMA, intCoreTag, mergeTag } from 'js-yaml'
import { t } from '../shared/i18n'
import { parseExact } from './jsonUtils'

export const IMPORT_EXTS = /\.(ya?ml|csv|tsv)$/i

// Aliases can make a few lines of YAML expand without end.
const MAX_NODES = 2_000_000

const { rawJSON } = JSON as unknown as { rawJSON?: (text: string) => unknown }

// Integers too long for JavaScript keep their digits.
const exactInt = {
  ...intCoreTag,
  resolve: (...args: Parameters<typeof intCoreTag.resolve>) => {
    const value = intCoreTag.resolve(...args)
    const source = args[0]
    return rawJSON && typeof value === 'number' && !Number.isSafeInteger(value) && /^-?[1-9]\d*$/.test(source)
      ? (rawJSON(source) as number)
      : value
  }
} as typeof intCoreTag

// The core schema leaves dates as the text that was written.
const SCHEMA = CORE_SCHEMA.withTags(mergeTag, exactInt)

function expandedSize(value: unknown, seen: Map<object, number>): number {
  if (value === null || typeof value !== 'object') return 1
  const known = seen.get(value)
  if (known === -1) throw new Error(t('The YAML refers to itself, which JSON cannot hold'))
  if (known !== undefined) return known
  seen.set(value, -1)
  let size = 1
  for (const child of Object.values(value)) {
    size += expandedSize(child, seen)
    if (size > MAX_NODES) throw new Error(t('The YAML expands into too much data'))
  }
  seen.set(value, size)
  return size
}

export function fromYaml(text: string): unknown {
  const documents = loadAll(text, { schema: SCHEMA })
  if (documents.length === 0) throw new Error(t('The file has no data'))
  const data = documents.length === 1 ? documents[0] : documents
  expandedSize(data, new Map())
  return data
}

// Semicolons are what spreadsheets write in many languages; tabs are TSV.
function delimiterOf(text: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 }
  let quoted = false
  for (const c of text) {
    if (c === '"') quoted = !quoted
    else if (!quoted && c === '\n') break
    else if (!quoted && c in counts) counts[c]++
  }
  return Object.entries(counts).reduce((best, next) => (next[1] > best[1] ? next : best))[0]
}

function parseRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endRow = () => {
    row.push(cell)
    cell = ''
    // A blank line is not a record.
    if (row.length > 1 || row[0] !== '') rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (c === '"' && cell === '') {
      quoted = true
    } else if (c === delimiter) {
      row.push(cell)
      cell = ''
    } else if (c === '\n') {
      endRow()
    } else if (c !== '\r') {
      cell += c
    }
  }
  if (quoted) throw new Error(t('A quoted cell is never closed'))
  if (cell !== '' || row.length > 0) endRow()
  return rows
}

// Only text that would be written back exactly the same becomes a number, so
// codes like 007 and long ids stay as they are.
function typed(cell: string): unknown {
  if (cell === 'true' || cell === 'false') return cell === 'true'
  if (cell === 'null') return null
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(cell) && String(Number(cell)) === cell) return Number(cell)
  if (/^[[{]/.test(cell)) {
    try {
      return parseExact(cell)
    } catch {
      return cell
    }
  }
  return cell
}

export function fromCsv(text: string): Record<string, unknown>[] {
  const clean = text.replace(/^﻿/, '')
  const [header, ...rows] = parseRows(clean, delimiterOf(clean))
  if (!header) throw new Error(t('The file has no data'))
  const width = rows.reduce((max, row) => Math.max(max, row.length), header.length)
  const names: string[] = []
  for (let i = 0; i < width; i++) {
    const base = header[i]?.trim() || `column_${i + 1}`
    let name = base
    for (let n = 2; names.includes(name); n++) name = `${base}_${n}`
    names.push(name)
  }
  return rows.map(row => Object.fromEntries(names.map((name, i) => [name, typed(row[i] ?? '')])))
}

export function importAsJson(fileName: string, text: string, indent: number | string): { name: string; content: string } {
  const data = /\.ya?ml$/i.test(fileName) ? fromYaml(text) : fromCsv(text)
  return { name: fileName.replace(IMPORT_EXTS, '') + '.json', content: JSON.stringify(data, null, indent) }
}
