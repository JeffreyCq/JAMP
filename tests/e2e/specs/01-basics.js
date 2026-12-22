const fs = require('fs')
const path = require('path')

module.exports = async (app, page) => {
  const { run, check, shot, key, sleep, profile, MOD } = app
  const { toast, reload, session, settingsNow, tab, click, editorText, status, hover, useLink } = page

  check('a missing file passed on the command line is reported', await toast(), "Couldn't open file: the file or its folder no longer exists")

  // Old settings and the plain-text key are carried over.
  await run(`localStorage.removeItem('settings_v1'); localStorage.setItem('app_theme', 'matrix'); localStorage.setItem('auto_save', 'true'); localStorage.setItem('anthropic_api_key', 'test-placeholder')`)
  await reload()
  const migrated = await settingsNow()
  check('old settings are migrated', [migrated.theme, migrated.autoSave], ['matrix', true])
  const keyFile = path.join(profile, 'ai-keys.json')
  check('the legacy key leaves localStorage', await run(`return localStorage.getItem('anthropic_api_key')`), null)
  check('and is stored encrypted', fs.existsSync(keyFile) && !fs.readFileSync(keyFile, 'utf8').includes('test-placeholder'), true)

  await session([tab('broken.json', '{\n  "a": 1,\n  "b": 2,\n}')])
  await shot('01-error')
  await click('Go to line'); await sleep(300)
  check('go to line focuses the error', await run(`return [!!document.activeElement.closest('.monaco-editor'), document.querySelector('.line-numbers.active-line-number')?.textContent]`), [true, '4'])

  check('hover offers to remove the comma', await hover(), links => links.includes('Fix: Remove extra comma'))
  await shot('02-hover')
  await useLink('Fix: Remove extra comma')
  check('and fixes it', await editorText(), '{\n  "a": 1,\n  "b": 2\n}')

  await session([tab('comma.json', '{\n  "a": 1\n  "b": 2\n}')])
  await sleep(600)
  check('hover offers the missing comma', await hover(), links => links.includes('Fix: Add missing comma'))
  await useLink('Fix: Add missing comma')
  check('and adds it', await editorText(), '{\n  "a": 1,\n  "b": 2\n}')
  await key('z', 'KeyZ', 90, MOD); await sleep(600)
  check('undo brings the error back', await editorText(), '{\n  "a": 1\n  "b": 2\n}')

  await session([tab('quotes.json', "{\n  'name': 'Ana',\n  \"ok\": True\n}")])
  await sleep(600)
  check('hover offers fixing the whole document', await hover(), links => links.includes('Fix the whole document'))
  await useLink('Fix the whole document')
  check('and fixes all of it', await editorText(), '{\n  "name": "Ana",\n  "ok": true\n}')
  check('the status bar says it is valid', await status(), s => s.includes('Valid JSON'))

  await session([tab('log.jsonl', '{"n":1}\n{"n":2,}\n{"n":3}', { isJsonLines: true })])
  await sleep(600)
  check('JSON Lines mode offers a fix per record', await hover(), links => links.includes('Fix: Remove extra comma'))
  await useLink('Fix: Remove extra comma')
  check('and fixes only that record', await editorText(), '{"n":1}\n{"n":2}\n{"n":3}')

  await session([tab('broken.json', '{\n  "a": 1,\n}')])
  await sleep(600)
  await click('Go to line'); await sleep(300)
  await key('.', 'Period', 190, MOD); await sleep(800)
  await key('Enter', 'Enter', 13); await sleep(700)
  check('Ctrl+. fixes from the keyboard', await editorText(), '{\n  "a": 1\n}')

  await session([tab('ids.json', '{"id": 1234567890123456789}')])
  await sleep(600)
  check('the tree shows long numbers in full', await run(`return document.querySelector('.tree-number')?.textContent`), '1234567890123456789')
  check('and counts them as numbers', await run(`return document.body.textContent`), s => s.includes('0 str · 1 num'))
  await key(',', 'Comma', 188, MOD)
  await run(`[...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent === 'AI').click()`)
  check('AI settings link to reporting a response, without sending the document',
    await run(`return document.querySelector('[role=dialog] .set-note a')?.href ?? ''`),
    url => url.startsWith('https://github.com/JeffreyCq/JAMP/issues/new?') && !url.includes('1234567890'))
  await key('Escape', 'Escape', 27)
}
