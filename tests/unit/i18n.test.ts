import { readFileSync, readdirSync } from 'fs'
import { join, resolve } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { ES } from '../../src/shared/es'
import { resolveLanguage, setLanguage, t } from '../../src/shared/i18n'
import { PROVIDERS } from '../../src/shared/ai'
import { COMMANDS } from '../../src/commands'
import { THEMES } from '../../src/themes'
import { describeFix } from '../../src/utils/quickFix'

const root = resolve(__dirname, '../..')
const sources = ['src', 'electron']
  .flatMap(dir => readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' }).map(file => join(root, dir, file)))
  .filter(file => /\.tsx?$/.test(file) && !file.endsWith('es.ts'))

// The first argument of every t('…') call, in either branch of a condition.
function textsIn(code: string): string[] {
  const literal = /'((?:[^'\\\n]|\\.)*)'/g
  const texts: string[] = []
  for (const call of code.matchAll(/(?<![\w.])t\(\s*(?:[\w.]+\s*===\s*1\s*\?\s*)?('(?:[^'\\\n]|\\.)*'(?:\s*:\s*'(?:[^'\\\n]|\\.)*')?)/g)) {
    for (const found of call[1].matchAll(literal)) texts.push(found[1].replace(/\\(.)/g, '$1'))
  }
  return texts
}

afterEach(() => setLanguage('en'))

describe('Spanish', () => {
  it('covers every text the code asks for', () => {
    const used = sources.flatMap(file => textsIn(readFileSync(file, 'utf8')))
    expect(used.length).toBeGreaterThan(200)
    expect([...new Set(used.filter(text => !(text in ES)))]).toEqual([])
  })

  it('covers the names that are translated where they are shown', () => {
    const names = [
      ...Object.values(COMMANDS).flatMap(c => [c.title, c.group]),
      ...THEMES.map(theme => theme.name),
      ...PROVIDERS.filter(p => p.id === 'custom').flatMap(p => [p.name, p.keyPlaceholder]),
      'Appearance', 'Editor', 'Files', 'AI', 'Shortcuts', 'Privacy',
      'The file is too large for AI repair', 'AI repair did not finish'
    ]
    expect(names.filter(name => !(name in ES))).toEqual([])
  })

  it('keeps the same placeholders in both languages', () => {
    const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
    const wrong = Object.entries(ES).filter(([en, es]) => String(holes(en)) !== String(holes(es)))
    expect(wrong).toEqual([])
  })

  it('translates, fills in values and falls back to English', () => {
    setLanguage('es')
    expect(t('Exported {name}', { name: 'a.csv' })).toBe('Exportado: a.csv')
    expect(describeFix('', ',')).toBe('Añadir la coma que falta')
    expect(t('not in the list')).toBe('not in the list')
  })

  it('follows the system unless told otherwise', () => {
    expect(resolveLanguage('auto', 'es-CR')).toBe('es')
    expect(resolveLanguage('auto', 'fr-FR')).toBe('en')
    expect(resolveLanguage('en', 'es-CR')).toBe('en')
  })
})
