// Finds where a value sits in JSON text, so it can be shown or replaced without
// rewriting anything around it (formatting and long numbers stay as they are).
// The text must already be valid JSON.
import type { Segment } from './jsonPath'

export interface Span { start: number; end: number }

const SPACE = /\s*/y
const STRING = /"(?:[^"\\]|\\.)*"/y
const SCALAR = /[^\s,\]}]+/y

function skip(pattern: RegExp, text: string, at: number): number {
  pattern.lastIndex = at
  return pattern.test(text) ? pattern.lastIndex : at
}

// The position just past the value that starts at `at`.
function endOfValue(text: string, at: number): number {
  const first = text[at]
  if (first === '"') return skip(STRING, text, at)
  if (first !== '{' && first !== '[') return skip(SCALAR, text, at)
  let depth = 0
  for (let i = at; i < text.length; i++) {
    const c = text[i]
    if (c === '"') i = skip(STRING, text, i) - 1
    else if (c === '{' || c === '[') depth++
    else if ((c === '}' || c === ']') && --depth === 0) return i + 1
  }
  return text.length
}

function childStart(text: string, at: number, key: Segment): number | null {
  const object = text[at] === '{'
  if (object ? typeof key !== 'string' : text[at] !== '[' || typeof key !== 'number') return null
  let i = skip(SPACE, text, at + 1)
  let index = 0
  let found: number | null = null
  while (i < text.length && text[i] !== '}' && text[i] !== ']') {
    let name: string | null = null
    if (object) {
      const end = skip(STRING, text, i)
      name = JSON.parse(text.slice(i, end))
      i = skip(SPACE, text, skip(SPACE, text, end) + 1) // past the colon
    }
    if (object ? name === key : index === key) {
      if (!object) return i
      found = i // a repeated key: the last one wins, as in JSON.parse
    }
    i = skip(SPACE, text, endOfValue(text, i))
    if (text[i] === ',') i = skip(SPACE, text, i + 1)
    index++
  }
  return found
}

export function locate(text: string, path: Segment[]): Span | null {
  let at = skip(SPACE, text, 0)
  for (const key of path) {
    const next = childStart(text, at, key)
    if (next === null) return null
    at = next
  }
  return { start: at, end: endOfValue(text, at) }
}
