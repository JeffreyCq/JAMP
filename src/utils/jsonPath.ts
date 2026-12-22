// A small JSONPath evaluator. Expressions are parsed, never executed as code.
//
//   $.store.book[0]        $['odd key']        $.items[-1]      $.items[1:3]
//   $.items[*].name        $..price            $.a['x','y']
//   $.items[?(@.price > 10 && @.tags.length)]  $.users[?@.name == 'Ana']

import { t } from '../shared/i18n'
import { isExactNumber, numberText, parseExact } from './jsonUtils'

export type Segment = string | number
export interface Match { path: Segment[]; value: unknown }
export interface QueryResult { matches: Match[]; truncated: boolean }

export const MAX_MATCHES = 10000

type Selector =
  | { kind: 'name'; name: string }
  | { kind: 'wildcard' }
  | { kind: 'index'; index: number }
  | { kind: 'slice'; start?: number; end?: number; step: number }
  | { kind: 'filter'; test: Expression }

interface Step { deep: boolean; selectors: Selector[] }

type Expression =
  | { kind: 'or' | 'and'; left: Expression; right: Expression }
  | { kind: 'not'; inner: Expression }
  | { kind: 'compare'; op: string; left: Expression; right: Expression }
  | { kind: 'literal'; value: unknown }
  | { kind: 'path'; root: boolean; segments: Segment[] }

class Parser {
  private at = 0
  constructor(private readonly text: string) {}

  fail(what: string): never {
    throw new Error(t('{what} at position {position}', { what, position: this.at + 1 }))
  }

  private space(): void {
    while (/\s/.test(this.text[this.at] ?? '')) this.at++
  }

  private eat(token: string): boolean {
    this.space()
    if (!this.text.startsWith(token, this.at)) return false
    this.at += token.length
    return true
  }

  private match(pattern: RegExp): string | null {
    pattern.lastIndex = this.at
    const found = pattern.exec(this.text)
    if (!found) return null
    this.at = pattern.lastIndex
    return found[0]
  }

  private name(): string | null {
    return this.match(/[^.[\]\s()'",?*=!<>&|@:]+/y)
  }

  private quoted(): string | null {
    this.space()
    const quote = this.text[this.at]
    if (quote !== '"' && quote !== "'") return null
    let out = ''
    for (let i = this.at + 1; i < this.text.length; i++) {
      const c = this.text[i]
      if (c === '\\' && i + 1 < this.text.length) out += this.text[++i]
      else if (c === quote) { this.at = i + 1; return out }
      else out += c
    }
    return this.fail(t('Unclosed quote'))
  }

  private integer(): number | undefined {
    this.space()
    const found = this.match(/-?\d+/y)
    return found === null ? undefined : Number(found)
  }

  steps(): Step[] {
    this.space()
    const steps: Step[] = []
    if (!this.eat('$')) {
      // "store.book" means "$.store.book".
      const first = this.name()
      if (first) steps.push({ deep: false, selectors: [{ kind: 'name', name: first }] })
      else if (this.text[this.at] !== '[' && this.text[this.at] !== '.') this.fail(t('Start with $'))
    }
    for (;;) {
      this.space()
      if (this.at >= this.text.length) return steps
      if (this.eat('..')) {
        steps.push({ deep: true, selectors: this.text[this.at] === '[' ? this.bracket() : [this.dotted()] })
      } else if (this.eat('.')) {
        steps.push({ deep: false, selectors: [this.dotted()] })
      } else if (this.text[this.at] === '[') {
        steps.push({ deep: false, selectors: this.bracket() })
      } else {
        this.fail(t('Unexpected "{char}"', { char: this.text[this.at] }))
      }
    }
  }

  private dotted(): Selector {
    if (this.eat('*')) return { kind: 'wildcard' }
    const name = this.name()
    return name ? { kind: 'name', name } : this.fail(t('Expected a name'))
  }

  private bracket(): Selector[] {
    this.eat('[')
    const selectors: Selector[] = []
    do selectors.push(this.selector())
    while (this.eat(','))
    if (!this.eat(']')) this.fail(t('Expected ]'))
    return selectors
  }

  private selector(): Selector {
    if (this.eat('*')) return { kind: 'wildcard' }
    if (this.eat('?')) return { kind: 'filter', test: this.or() }
    const quoted = this.quoted()
    if (quoted !== null) return { kind: 'name', name: quoted }
    const start = this.integer()
    if (!this.eat(':')) {
      return start === undefined ? this.fail(t('Expected a name, number, * or ?')) : { kind: 'index', index: start }
    }
    const end = this.integer()
    const step = this.eat(':') ? this.integer() ?? 1 : 1
    return { kind: 'slice', start, end, step }
  }

  private or(): Expression {
    let left = this.and()
    while (this.eat('||')) left = { kind: 'or', left, right: this.and() }
    return left
  }

  private and(): Expression {
    let left = this.unary()
    while (this.eat('&&')) left = { kind: 'and', left, right: this.unary() }
    return left
  }

  private unary(): Expression {
    this.space()
    if (this.text[this.at] === '!' && this.text[this.at + 1] !== '=') {
      this.at++
      return { kind: 'not', inner: this.unary() }
    }
    const left = this.operand()
    for (const op of ['==', '!=', '<=', '>=', '<', '>']) {
      if (this.eat(op)) return { kind: 'compare', op, left, right: this.operand() }
    }
    return left
  }

  private operand(): Expression {
    if (this.eat('(')) {
      const inner = this.or()
      if (!this.eat(')')) this.fail(t('Expected )'))
      return inner
    }
    const quoted = this.quoted()
    if (quoted !== null) return { kind: 'literal', value: quoted }
    if (this.eat('@')) return { kind: 'path', root: false, segments: this.plainPath() }
    if (this.eat('$')) return { kind: 'path', root: true, segments: this.plainPath() }
    const number = this.match(/-?\d+(\.\d+)?([eE][+-]?\d+)?/y)
    // Long ids are compared digit by digit, like the ones in the document.
    if (number !== null) {
      const plain = /^-?(0|[1-9]\d*)([.eE]|$)/.test(number)
      return { kind: 'literal', value: plain ? parseExact(number) : Number(number) }
    }
    const word = this.match(/true|false|null/y)
    if (word !== null) return { kind: 'literal', value: JSON.parse(word) }
    return this.fail(t('Expected a value or @'))
  }

  // The path after @ or $ inside a filter: one value, no wildcards.
  private plainPath(): Segment[] {
    const segments: Segment[] = []
    for (;;) {
      if (this.text[this.at] === '.') {
        this.at++
        segments.push(this.name() ?? this.fail(t('Expected a name')))
      } else if (this.text[this.at] === '[') {
        this.at++
        const key = this.quoted() ?? this.integer() ?? this.fail(t('Expected a name or number'))
        segments.push(key)
        if (!this.eat(']')) this.fail(t('Expected ]'))
      } else {
        return segments
      }
    }
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) && !isExactNumber(v)

// Only the data's own properties (and lengths): never anything inherited.
function child(value: unknown, key: Segment): unknown {
  if (Array.isArray(value)) {
    if (key === 'length') return value.length
    return typeof key === 'number' ? value[key < 0 ? value.length + key : key] : undefined
  }
  if (typeof value === 'string') return key === 'length' ? value.length : undefined
  return isObject(value) && Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined
}

function children(value: unknown): [Segment, unknown][] {
  if (Array.isArray(value)) return value.map((v, i) => [i, v])
  return isObject(value) ? Object.entries(value) : []
}

function evaluate(node: Expression, current: unknown, root: unknown): unknown {
  switch (node.kind) {
    case 'literal': return node.value
    case 'path': return node.segments.reduce(child, node.root ? root : current)
    default: return test(node, current, root)
  }
}

function test(node: Expression, current: unknown, root: unknown): boolean {
  switch (node.kind) {
    case 'or': return test(node.left, current, root) || test(node.right, current, root)
    case 'and': return test(node.left, current, root) && test(node.right, current, root)
    case 'not': return !test(node.inner, current, root)
    // On its own, a path asks "does this exist?".
    case 'path': return evaluate(node, current, root) !== undefined
    case 'literal': return node.value === true
    case 'compare': {
      const a = evaluate(node.left, current, root)
      const b = evaluate(node.right, current, root)
      const same = isExactNumber(a) || isExactNumber(b)
        ? isExactNumber(a) && isExactNumber(b) && numberText(a) === numberText(b)
        : a === b
      if (node.op === '==') return same
      if (node.op === '!=') return !same
      // Greater and smaller only need the approximate value.
      const x = (isExactNumber(a) ? Number(numberText(a)) : a) as number
      const y = (isExactNumber(b) ? Number(numberText(b)) : b) as number
      const comparable = (typeof x === 'number' && typeof y === 'number') || (typeof x === 'string' && typeof y === 'string')
      if (!comparable) return false
      return node.op === '<' ? x < y : node.op === '>' ? x > y : node.op === '<=' ? x <= y : x >= y
    }
  }
}

function sliceIndexes(length: number, start: number | undefined, end: number | undefined, step: number): number[] {
  const out: number[] = []
  if (step === 0) return out
  const normal = (n: number) => (n < 0 ? length + n : n)
  if (step > 0) {
    const from = Math.min(Math.max(normal(start ?? 0), 0), length)
    const to = Math.min(Math.max(normal(end ?? length), 0), length)
    for (let i = from; i < to; i += step) out.push(i)
  } else {
    const from = Math.min(Math.max(start === undefined ? length - 1 : normal(start), -1), length - 1)
    const to = Math.min(Math.max(end === undefined ? -1 : normal(end), -1), length - 1)
    for (let i = from; i > to; i += step) out.push(i)
  }
  return out
}

function select(match: Match, selector: Selector, root: unknown, out: (m: Match) => void): void {
  const { value, path } = match
  const add = (key: Segment, v: unknown) => out({ path: [...path, key], value: v })
  switch (selector.kind) {
    case 'name':
      if (Array.isArray(value) || typeof value === 'string') {
        if (selector.name === 'length') add('length', value.length)
      } else if (child(value, selector.name) !== undefined) {
        add(selector.name, child(value, selector.name))
      }
      break
    case 'wildcard':
      for (const [key, v] of children(value)) add(key, v)
      break
    case 'index':
      if (Array.isArray(value)) {
        const i = selector.index < 0 ? value.length + selector.index : selector.index
        if (i >= 0 && i < value.length) add(i, value[i])
      }
      break
    case 'slice':
      if (Array.isArray(value)) {
        for (const i of sliceIndexes(value.length, selector.start, selector.end, selector.step)) add(i, value[i])
      }
      break
    case 'filter':
      for (const [key, v] of children(value)) if (test(selector.test, v, root)) add(key, v)
  }
}

const TOO_MANY = Symbol('too many')

export function queryJson(data: unknown, expression: string): QueryResult {
  const steps = new Parser(expression.trim()).steps()
  let matches: Match[] = [{ path: [], value: data }]
  let truncated = false
  for (const step of steps) {
    const next: Match[] = []
    const out = (m: Match) => {
      if (next.length >= MAX_MATCHES) throw TOO_MANY
      next.push(m)
    }
    const visit = (match: Match) => {
      for (const selector of step.selectors) select(match, selector, data, out)
      if (step.deep) {
        for (const [key, v] of children(match.value)) {
          if (v !== null && typeof v === 'object') visit({ path: [...match.path, key], value: v })
        }
      }
    }
    try {
      for (const match of matches) visit(match)
    } catch (e) {
      if (e !== TOO_MANY) throw e
      truncated = true
    }
    matches = next
  }
  return { matches, truncated }
}

export function pathToString(path: Segment[]): string {
  return path.reduce<string>((text, key) => {
    if (typeof key === 'number') return `${text}[${key}]`
    return /^[A-Za-z_$][\w$]*$/.test(key) ? `${text}.${key}` : `${text}['${key.replace(/[\\']/g, '\\$&')}']`
  }, '$')
}
