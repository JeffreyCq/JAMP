import { describe, expect, it } from 'vitest'
import { fromCsv, fromYaml, importAsJson } from '../../src/utils/importers'
import { toCsv, toYaml } from '../../src/utils/jsonUtils'

describe('YAML import', () => {
  it('reads anchors, merge keys and several documents', () => {
    expect(fromYaml('a: &x {p: 1}\nb:\n  <<: *x\n  q: 2\n')).toEqual({ a: { p: 1 }, b: { p: 1, q: 2 } })
    expect(fromYaml('a: 1\n---\nb: 2\n')).toEqual([{ a: 1 }, { b: 2 }])
  })
  it('keeps dates as written and long integers exact', () => {
    expect(importAsJson('x.yml', 'd: 2026-01-02\nid: 12345678901234567890', 0)).toEqual({
      name: 'x.json',
      content: '{"d":"2026-01-02","id":12345678901234567890}'
    })
  })
  it('refuses YAML that expands without end', () => {
    let bomb = 'a0: &a0 [x,x,x,x,x,x,x,x,x,x]\n'
    for (let i = 1; i < 10; i++) bomb += `a${i}: &a${i} [${Array(10).fill(`*a${i - 1}`)}]\n`
    expect(() => fromYaml(bomb)).toThrow()
  })
  it('round-trips with the YAML export', () => {
    const data = { name: 'Ana', tags: ['a', 'b'], on: true, none: null }
    expect(fromYaml(toYaml(JSON.stringify(data)))).toEqual(data)
  })
})

describe('CSV import', () => {
  it('handles quotes, commas, newlines and types', () => {
    expect(fromCsv('name,note,n,ok\n"Ana, B","say ""hi""\nbye",3.5,true\n')).toEqual([
      { name: 'Ana, B', note: 'say "hi"\nbye', n: 3.5, ok: true }
    ])
  })
  it('keeps codes and long ids as text', () => {
    expect(fromCsv('zip,id,v\n007,12345678901234567890,1.50')).toEqual([{ zip: '007', id: '12345678901234567890', v: '1.50' }])
  })
  it('detects semicolons and tabs, and drops the byte order mark', () => {
    expect(fromCsv('﻿a;b\r\n1;2\r\n')).toEqual([{ a: 1, b: 2 }])
    expect(fromCsv('a\tb\n1\t2')).toEqual([{ a: 1, b: 2 }])
  })
  it('names blank and repeated columns', () => {
    expect(fromCsv('a,a,\n1,2,3,4')).toEqual([{ a: 1, a_2: 2, column_3: 3, column_4: 4 }])
  })
  it('rejects an unclosed quote', () => {
    expect(() => fromCsv('a\n"x')).toThrow()
  })
  it('round-trips with the CSV export', () => {
    const data = [{ a: 'x,y', b: 2, c: [1, 2] }]
    expect(fromCsv(toCsv(JSON.stringify(data)))).toEqual(data)
  })
})
