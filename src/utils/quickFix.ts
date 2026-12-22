import { jsonrepair } from 'jsonrepair'
import { t } from '../shared/i18n'

// Splits the offline repair into separate, nameable edits, so one mistake can be
// fixed where it is instead of rewriting the whole document.

export interface Fix {
  start: number // offset in the broken text
  end: number
  text: string
  title: string
}

// Strings and comments stay whole; everything else splits at punctuation.
const TOKEN = /"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|\r?\n|[^\S\n]+|[{}[\]():,;]|[^\s{}[\]():,;"'/]+|\//g

// Beyond this many changed tokens only "fix the whole document" is offered.
const MAX_EDITS = 2000

interface Step { a: number; b: number; type: 'del' | 'ins' }

// Myers' shortest edit script between two token lists.
function diffTokens(a: string[], b: string[]): Step[] | null {
  const n = a.length
  const m = b.length
  const limit = Math.min(n + m, MAX_EDITS)
  const offset = limit + 1
  const v = new Int32Array(2 * limit + 3)
  const trace: Int32Array[] = []

  let found = -1
  for (let d = 0; d <= limit && found < 0; d++) {
    // Only diagonals -d..d are in play: keep that slice for the walk back.
    trace.push(v.slice(offset - d, offset + d + 1))
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
        ? v[offset + k + 1]
        : v[offset + k - 1] + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) { x++; y++ }
      v[offset + k] = x
      if (x >= n && y >= m) { found = d; break }
    }
  }
  if (found < 0) return null

  const steps: Step[] = []
  let x = n
  let y = m
  for (let d = found; d > 0; d--) {
    const prev = trace[d]
    const at = (k: number) => prev[k + d]
    const k = x - y
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1))
    const prevK = down ? k + 1 : k - 1
    const prevX = at(prevK)
    const prevY = prevX - prevK
    steps.push(down ? { a: prevX, b: prevY, type: 'ins' } : { a: prevX, b: prevY, type: 'del' })
    x = prevX
    y = prevY
  }
  return steps.reverse()
}

function short(text: string): string {
  const flat = text.trim().replace(/\s+/g, ' ')
  return flat.length > 30 ? `${flat.slice(0, 29)}…` : flat
}

export function describeFix(removed: string, added: string): string {
  const from = removed.trim()
  const to = added.trim()
  if (!from && to === ',') return t('Add missing comma')
  if (from === ',' && !to) return t('Remove extra comma')
  if (!from && to === ':') return t('Add missing colon')
  if (!from && /^[}\]\s]+$/.test(to)) return t('Add missing {text}', { text: short(to) })
  if (/^(\/\/|\/\*)/.test(from) && !to) return t('Remove comment')
  if (from && to === `"${from}"`) return t('Add quotes around {text}', { text: short(from) })
  if (from.startsWith("'") && to.startsWith('"')) return t('Use double quotes: {text}', { text: short(to) })
  if (/^[“”‘’]/.test(from) && to.startsWith('"')) return t('Use straight quotes')
  if (from && to) return t('Replace {from} with {to}', { from: short(from), to: short(to) })
  if (to) return t('Insert {text}', { text: short(to) })
  if (from) return t('Remove {text}', { text: short(from) })
  return t('Clean up whitespace')
}

export function computeFixes(broken: string): { repaired: string; fixes: Fix[] } | null {
  let repaired: string
  try {
    repaired = jsonrepair(broken)
  } catch {
    return null
  }
  if (repaired === broken) return null

  const a: string[] = broken.match(TOKEN) ?? []
  const b: string[] = repaired.match(TOKEN) ?? []
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++

  const steps = diffTokens(a.slice(head, a.length - tail), b.slice(head, b.length - tail))
  if (!steps) return { repaired, fixes: [] }

  const offsets = [0]
  for (const token of a) offsets.push(offsets[offsets.length - 1] + token.length)

  // Adjacent deletions and insertions are one change.
  const hunks: { a0: number; a1: number; added: string }[] = []
  for (const step of steps) {
    const at = step.a + head
    const end = step.type === 'del' ? at + 1 : at
    const added = step.type === 'ins' ? b[step.b + head] : ''
    const last = hunks[hunks.length - 1]
    if (last && at <= last.a1) {
      last.a1 = Math.max(last.a1, end)
      last.added += added
    } else {
      hunks.push({ a0: at, a1: end, added })
    }
  }

  const fixes = hunks.map(h => {
    const start = offsets[h.a0]
    const end = offsets[h.a1]
    return { start, end, text: h.added, title: describeFix(broken.slice(start, end), h.added) }
  })
  return { repaired, fixes }
}
