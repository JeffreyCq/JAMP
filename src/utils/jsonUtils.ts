import { jsonrepair } from 'jsonrepair'
import { dump as yamlDump, YAML11_SCHEMA, intCoreTag, intYaml11Tag, floatCoreTag, floatYaml11Tag, NOT_RESOLVED } from 'js-yaml'
import Ajv from 'ajv'
import { t } from '../shared/i18n'

// JSON.parse rounds integers past 2^53 and very long decimals. Where that would
// change the digits, the original text is carried through to the output.
const { rawJSON, isRawJSON } = JSON as unknown as {
  rawJSON?: (text: string) => unknown
  isRawJSON?: (value: unknown) => boolean
}

// 1.50 or 1e3 are the same number written differently; only real losses count.
const digitsOf = (text: string) => text.replace(/[eE].*$/, '').replace(/[-.]/g, '').replace(/^0+|0+$/g, '')

export function parseExact(json: string): unknown {
  // Calling back for every value is slow, and only long numbers need it.
  if (!/\d[\d.]{15}/.test(json)) return JSON.parse(json)
  const reviver = (_: string, value: unknown, context?: { source?: string }) => {
    const source = context?.source
    if (!rawJSON || typeof value !== 'number' || source === undefined || source.length <= 15) return value
    return digitsOf(String(value)) !== digitsOf(source) ? rawJSON(source) : value
  }
  return JSON.parse(json, reviver as (key: string, value: unknown) => unknown)
}

// A preserved number looks like an object to the rest of the code; these tell them apart.
export const isExactNumber = (value: unknown): boolean => !!isRawJSON?.(value)
export const numberText = (value: unknown): string =>
  isExactNumber(value) ? (value as { rawJSON: string }).rawJSON : String(value)

export function format(json: string, indent: number | string = 2): string {
  return JSON.stringify(parseExact(json), null, indent)
}

export function minify(json: string): string {
  return JSON.stringify(parseExact(json))
}

export function repair(json: string): string {
  return jsonrepair(json)
}

export function sortKeys(json: string, indent: number | string = 2): string {
  return JSON.stringify(sortDeep(parseExact(json)), null, indent)
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep)
  // A preserved number is an object too: leave it whole.
  if (value !== null && typeof value === 'object' && !isRawJSON?.(value)) {
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(value as object).sort()) {
      sorted[key] = sortDeep((value as Record<string, unknown>)[key])
    }
    return sorted
  }
  return value
}

export function escapeJson(raw: string): string {
  // Wraps the JSON string so it can be embedded inside another JSON string value
  return JSON.stringify(raw)
}

export function unescapeJson(str: string): string {
  const trimmed = str.trim()
  // If it's already a quoted JSON string, parse it; otherwise try adding quotes
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return JSON.parse(trimmed) as string
  }
  return JSON.parse(`"${trimmed.replace(/"/g, '\\"')}"`) as string
}

export interface LineRecord {
  line: number // 1-based line in the file, blank lines included
  value?: unknown
  error?: string
}

export interface LinesResult {
  records: LineRecord[]
  errors: LineRecord[]
}

export function parseLines(text: string): LinesResult {
  const records: LineRecord[] = []
  text.split('\n').forEach((raw, i) => {
    if (!raw.trim()) return
    try {
      records.push({ line: i + 1, value: parseExact(raw) })
    } catch (e) {
      records.push({ line: i + 1, error: (e as Error).message })
    }
  })
  return { records, errors: records.filter(r => r.error) }
}

// File-system errors arrive wrapped in IPC and Node wording; say what happened.
export function friendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  if (/FILE_TOO_LARGE/.test(raw)) return t('the file is larger than 300 MB')
  if (/ENOENT/.test(raw)) return t('the file or its folder no longer exists')
  if (/EACCES|EPERM/.test(raw)) return t('you don\'t have permission to use this file')
  if (/ENOSPC/.test(raw)) return t('the disk is full')
  if (/EBUSY/.test(raw)) return t('the file is in use by another program')
  return raw.replace(/^Error invoking remote method '[^']+': /, '').replace(/^Error: /, '')
}

export interface TextPosition {
  line: number
  column: number
}

// Where JSON.parse says it failed. Not every engine message includes a position.
export function errorPosition(message: string, text: string): TextPosition | null {
  const lc = message.match(/line (\d+) column (\d+)/)
  if (lc) return { line: Number(lc[1]), column: Number(lc[2]) }
  const at = message.match(/position (\d+)/)
  if (!at) return null
  const before = text.slice(0, Number(at[1])).split('\n')
  return { line: before.length, column: before[before.length - 1].length + 1 }
}

export interface JsonStats {
  size: number
  keys: number
  maxDepth: number
  objects: number
  arrays: number
  strings: number
  numbers: number
  booleans: number
  nulls: number
}

export function getStats(data: unknown, raw: string): JsonStats {
  const stats: JsonStats = {
    size: new Blob([raw]).size,
    keys: 0,
    maxDepth: 0,
    objects: 0,
    arrays: 0,
    strings: 0,
    numbers: 0,
    booleans: 0,
    nulls: 0
  }

  function traverse(v: unknown, depth: number): void {
    if (depth > stats.maxDepth) stats.maxDepth = depth
    if (Array.isArray(v)) {
      stats.arrays++
      v.forEach(item => traverse(item, depth + 1))
    } else if (isExactNumber(v)) stats.numbers++
    else if (v !== null && typeof v === 'object') {
      stats.objects++
      const entries = Object.entries(v as object)
      stats.keys += entries.length
      entries.forEach(([, val]) => traverse(val, depth + 1))
    } else if (typeof v === 'string') stats.strings++
    else if (typeof v === 'number') stats.numbers++
    else if (typeof v === 'boolean') stats.booleans++
    else if (v === null) stats.nulls++
  }

  traverse(data, 0)
  return stats
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function getJsonPath(path: string): string {
  if (!path) return '$'
  return '$.' + path
}

// The schema js-yaml writes with by default, taught to write preserved numbers
// as numbers.
function exactTag<T>(own: T, core: unknown, pattern: RegExp): T {
  type Tag = {
    resolve: (...args: unknown[]) => unknown
    identify: (value: unknown) => boolean
    represent: (value: unknown) => unknown
  }
  const a = own as unknown as Tag
  const b = core as Tag
  return {
    ...a,
    resolve: (...args: unknown[]) => {
      const result = a.resolve(...args)
      return result === NOT_RESOLVED ? b.resolve(...args) : result
    },
    identify: (v: unknown) => (isExactNumber(v) ? pattern.test(numberText(v)) : a.identify(v)),
    represent: (v: unknown) => (isExactNumber(v) ? numberText(v) : a.represent(v))
  } as unknown as T
}

const YAML_OUTPUT = YAML11_SCHEMA.withTags(
  exactTag(intYaml11Tag, intCoreTag, /^-?\d+$/),
  exactTag(floatYaml11Tag, floatCoreTag, /[.eE]/)
)

export function toYaml(json: string): string {
  return yamlDump(parseExact(json), { schema: YAML_OUTPUT })
}

// CSV only makes sense for tabular data — an array of objects (or a single
// object, treated as one row). Anything else is rejected with a clear reason
// rather than emitting a nonsensical single-cell CSV.
export function toCsv(json: string): string {
  const data = parseExact(json)
  const rows: unknown[] = Array.isArray(data) ? data : [data]
  if (rows.length === 0) return ''

  const isRecord = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === 'object' && !Array.isArray(v) && !isExactNumber(v)
  if (!rows.every(isRecord)) {
    throw new Error(t('CSV export needs an array of objects (or a single object)'))
  }

  const columns: string[] = []
  for (const row of rows as Record<string, unknown>[]) {
    for (const key of Object.keys(row)) {
      if (!columns.includes(key)) columns.push(key)
    }
  }

  const escape = (v: unknown): string => {
    if (v === undefined || v === null) return ''
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }

  const lines = [columns.join(',')]
  for (const row of rows as Record<string, unknown>[]) {
    lines.push(columns.map(c => escape(row[c])).join(','))
  }
  return lines.join('\n')
}

export interface SchemaError {
  path: string
  message: string
}

export function validateWithSchema(data: unknown, schemaText: string): { valid: boolean; errors: SchemaError[] } {
  const schema = JSON.parse(schemaText)
  const ajv = new Ajv({ allErrors: true })
  const validateFn = ajv.compile(schema)
  const valid = validateFn(data) as boolean
  const errors: SchemaError[] = (validateFn.errors ?? []).map(e => ({
    path: e.dataPath || '/',
    message: e.message ?? 'Invalid'
  }))
  return { valid, errors }
}
