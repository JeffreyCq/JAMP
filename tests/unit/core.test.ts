import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { privacyMarkdown, PRIVACY } from '../../src/shared/privacy'
import { consentKey } from '../../src/shared/ai'
import { packSession, unpackSession, REREAD_OVER } from '../../src/shared/session'
import { computeFixes } from '../../src/utils/quickFix'
import { errorPosition, format, friendlyError, parseLines, sortKeys, toCsv, unescapeJson, escapeJson } from '../../src/utils/jsonUtils'
import { COMMANDS } from '../../src/commands'
import { normalizeBaseUrl } from '../../src/shared/ai'

const applyFix = (text: string, fix: { start: number; end: number; text: string }) =>
  text.slice(0, fix.start) + fix.text + text.slice(fix.end)

describe('quick fixes', () => {
  it.each([
    ['{"a": 1,}', 'Remove extra comma', '{"a": 1}'],
    ['{"a": 1 "b": 2}', 'Add missing comma', '{"a": 1, "b": 2}'],
    ['{"a" 1}', 'Add missing colon', '{"a": 1}']
  ])('%s', (broken, title, expected) => {
    const found = computeFixes(broken)!
    expect(found.fixes).toHaveLength(1)
    expect(found.fixes[0].title).toBe(title)
    expect(JSON.parse(applyFix(broken, found.fixes[0]))).toEqual(JSON.parse(expected))
  })

  it('offers one fix per mistake', () => {
    const broken = "{\n  'name': 'Ana',\n  \"ok\": True\n}"
    const found = computeFixes(broken)!
    expect(found.fixes.length).toBeGreaterThanOrEqual(3)
    const applied = [...found.fixes].reverse().reduce(applyFix, broken)
    expect(JSON.parse(applied)).toEqual({ name: 'Ana', ok: true })
  })

  it('has nothing to offer for valid JSON', () => {
    expect(computeFixes('{"a": 1}')).toBeNull()
  })
})

describe('json utilities', () => {
  it('formats with spaces or tabs', () => {
    expect(format('{"a":1}', '\t')).toBe('{\n\t"a": 1\n}')
    expect(format('{"a":1}', 4)).toBe('{\n    "a": 1\n}')
  })
  it('sorts keys at every depth', () => {
    expect(sortKeys('{"b":{"d":1,"c":2},"a":0}', 0)).toBe('{"a":0,"b":{"c":2,"d":1}}')
  })
  it('escapes and unescapes', () => {
    expect(unescapeJson(escapeJson('{"a":"x\ny"}'))).toBe('{"a":"x\ny"}')
  })
  it('keeps file line numbers for JSON Lines', () => {
    const result = parseLines('{"a":1}\n\n{bad}\n')
    expect(result.records.map(r => r.line)).toEqual([1, 3])
    expect(result.errors.map(r => r.line)).toEqual([3])
  })
  it('finds where a syntax error is', () => {
    expect(errorPosition('Unexpected token at position 8', '{\n  "a" 1}')).toEqual({ line: 2, column: 7 })
  })
  it('turns file errors into sentences', () => {
    expect(friendlyError(new Error("Error invoking remote method 'save-file': Error: ENOENT: no such file"))).toBe('the file or its folder no longer exists')
  })
  it('quotes CSV cells that need it', () => {
    expect(toCsv('[{"a":"x,y","b":null},{"a":"q\\"","c":[1]}]')).toBe('a,b,c\n"x,y",,\n"q""",,[1]')
  })
})

describe('shortcuts', () => {
  it('never assigns a combination twice', () => {
    const all = Object.values(COMMANDS).flatMap(c => c.keys)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('AI base URL', () => {
  it('accepts https anywhere and http only on this computer', () => {
    expect(normalizeBaseUrl('https://example.com/v1/')).toEqual({ url: 'https://example.com/v1' })
    expect(normalizeBaseUrl('http://localhost:11434/v1')).toEqual({ url: 'http://localhost:11434/v1' })
    expect(normalizeBaseUrl('http://example.com/v1')).toHaveProperty('error')
    expect(normalizeBaseUrl('nonsense')).toHaveProperty('error')
  })
})

describe('privacy', () => {
  it('PRIVACY.md matches the policy shown in the app (npm run privacy)', () => {
    expect(readFileSync('PRIVACY.md', 'utf-8').replace(/\r\n/g, '\n')).toBe(privacyMarkdown())
  })
  it('says the same things in both languages', () => {
    expect(PRIVACY.es.sections.map(s => s.items?.length ?? 0)).toEqual(PRIVACY.en.sections.map(s => s.items?.length ?? 0))
  })
  it('remembers permission per server', () => {
    expect(consentKey('custom', 'https://a.example/v1')).not.toBe(consentKey('custom', 'https://b.example/v1'))
    expect(consentKey('openai')).toBe('openai:api.openai.com')
  })
})

describe('session', () => {
  const entry = { name: 'a.json', filePath: '/a.json', content: '{}', savedContent: '{}', isJsonLines: false }
  const big = 'x'.repeat(REREAD_OVER + 1)

  it('stores a clean text once and brings it back', () => {
    const data = { entries: [entry, { ...entry, content: '[1]' }], activeIndex: 1 }
    const stored = packSession(data)
    expect(stored.entries[0]).not.toHaveProperty('savedContent')
    expect(unpackSession(stored, () => null)).toEqual(data)
  })
  it('reads large clean files back from disk, and drops them if gone', () => {
    const stored = packSession({ entries: [{ ...entry, content: big, savedContent: big }], activeIndex: 0 })
    expect(stored.entries[0].content).toBeNull()
    expect(unpackSession(stored, () => 'from disk').entries[0].savedContent).toBe('from disk')
    expect(unpackSession(stored, () => null).entries).toEqual([])
  })
  it('never leaves unsaved work to the disk', () => {
    const stored = packSession({ entries: [{ ...entry, content: big }], activeIndex: 0 })
    expect(stored.entries[0].content).toBe(big)
  })
})
