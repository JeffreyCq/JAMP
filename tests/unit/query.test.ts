import { describe, expect, it } from 'vitest'
import { pathToString, queryJson } from '../../src/utils/jsonPath'
import { locate } from '../../src/utils/jsonLocate'
import { minify, sortKeys } from '../../src/utils/jsonUtils'

const store = {
  items: [
    { name: 'pen', price: 2, tags: [] },
    { name: 'bag', price: 40, tags: ['new'], sale: true },
    { name: 'desk', price: 120 }
  ],
  'odd key': { name: 'x' }
}
const values = (path: string) => queryJson(store, path).matches.map(m => m.value)

describe('JSONPath', () => {
  it.each<[string, unknown[]]>([
    ['$.items[0].name', ['pen']],
    ['items[-1].name', ['desk']],
    ["$['odd key'].name", ['x']],
    ['$.items[1:].name', ['bag', 'desk']],
    ['$.items[::-1].price', [120, 40, 2]],
    ['$.items[0,2].price', [2, 120]],
    ['$..name', ['pen', 'bag', 'desk', 'x']],
    ['$.items[*].price', [2, 40, 120]],
    ['$.items[?(@.price > 10)].name', ['bag', 'desk']],
    ['$.items[?@.sale].name', ['bag']],
    ['$.items[?(!@.sale && @.price < 50)].name', ['pen']],
    ["$.items[?(@.name == 'pen' || @.tags.length > 0)].name", ['pen', 'bag']],
    ['$.items[?(@.price >= $.items[1].price)].name', ['bag', 'desk']],
    ['$.items.length', [3]],
    ['$.constructor', []],
    ['$.items[0].__proto__', []]
  ])('%s', (path, expected) => {
    expect(values(path)).toEqual(expected)
  })

  it('explains a bad expression', () => {
    expect(() => values('$.items[')).toThrow(/position/)
    expect(() => values('$.items[?(@.a >)]')).toThrow(/position/)
  })

  it('writes paths that it can read back', () => {
    for (const match of queryJson(store, '$..*').matches) {
      expect(queryJson(store, pathToString(match.path)).matches[0].value).toBe(match.value)
    }
  })
})

describe('locating values in the text', () => {
  const text = '{ "a": [1, {"b": "}]"}], "big": 12345678901234567890, "a b": null }'
  const at = (path: (string | number)[]) => {
    const span = locate(text, path)
    return span && text.slice(span.start, span.end)
  }
  it('finds nested values, past brackets inside strings', () => {
    expect(at(['a', 1, 'b'])).toBe('"}]"')
    expect(at(['a'])).toBe('[1, {"b": "}]"}]')
    expect(at(['big'])).toBe('12345678901234567890')
    expect(at(['a b'])).toBe('null')
    expect(at(['missing'])).toBeNull()
  })
  it('takes the last of a repeated key', () => {
    const span = locate('{"k":1,"k":2}', ['k'])!
    expect('{"k":1,"k":2}'.slice(span.start, span.end)).toBe('2')
  })
})

describe('long numbers', () => {
  const big = '{"id":12345678901234567890,"pi":3.14159265358979323846,"n":1.50,"e":1e3}'
  it('survive formatting, minifying and sorting', () => {
    expect(minify(big)).toBe('{"id":12345678901234567890,"pi":3.14159265358979323846,"n":1.5,"e":1000}')
    expect(sortKeys(big, 0)).toContain('12345678901234567890')
  })
})
