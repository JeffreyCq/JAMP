// What the specs share: seeding a session and reading the screen.
const fs = require('fs')
const path = require('path')

function pageHelpers(app) {
  const { run, send, mouse, centre, clickAt, sleep } = app

  const toast = () => run(`return document.querySelector('.toast')?.textContent ?? null`)
  const reload = async () => { await send('Page.reload'); await sleep(2500) }

  // Starts the app again with these tabs and settings. Tests read English labels.
  const session = async (entries, settings = {}) => {
    await run(`localStorage.setItem('settings_v1', ${JSON.stringify(JSON.stringify({ language: 'en', ...settings }))})`)
    // Leave the app first (the closing page saves its own tabs), then write the
    // session file it will start from.
    const url = await run(`return location.href`)
    await send('Page.navigate', { url: 'about:blank' })
    await sleep(700)
    fs.writeFileSync(path.join(app.profile, 'session.json'), JSON.stringify({ entries, activeIndex: 0 }))
    await send('Page.navigate', { url })
    await sleep(2500)
  }
  const sessionNow = () => run(`return window.electronAPI.session.load()`)
  const content = async () => (await sessionNow()).entries[0].content
  const settingsNow = () => run(`return JSON.parse(localStorage.settings_v1)`)
  const tab = (name, text, extra = {}) => ({ name, content: text, savedContent: text, filePath: null, isJsonLines: false, ...extra })

  const click = text => run(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)})?.click()`)
  const dialog = () => run(`return document.querySelector('[role=dialog]')?.getAttribute('aria-label') ?? null`)
  const editorText = () => run(`return [...document.querySelectorAll('.monaco-editor .view-line')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map(l => l.textContent.replace(/\\u00a0/g, ' ')).join('\\n')`)
  const tabNames = () => run(`return [...document.querySelectorAll('[role=tab] .file-tab__name')].map(e => (e.closest('[role=tab]').getAttribute('aria-selected') === 'true' ? '*' : '') + e.textContent)`)
  const status = () => run(`return document.querySelector('.statusbar .sb-left')?.textContent.trim() ?? null`)

  // Rests the pointer on the first squiggle and returns the hover's links.
  const hover = async () => {
    await mouse('mouseMoved', { x: 5, y: 5 })
    await sleep(400)
    const at = await centre(`document.querySelector('.squiggly-error')`)
    if (!at) return 'no squiggle'
    await mouse('mouseMoved', at)
    await sleep(1500)
    return run(`return [...document.querySelectorAll('.monaco-hover a')].map(a => a.textContent)`)
  }
  const useLink = async text => {
    const at = await centre(`[...document.querySelectorAll('.monaco-hover a')].find(a => a.textContent.startsWith(${JSON.stringify(text)}))`)
    if (!at) return false
    await clickAt(at)
    await sleep(900)
    return true
  }

  return { toast, reload, session, sessionNow, content, settingsNow, tab, click, dialog, editorText, tabNames, status, hover, useLink }
}

module.exports = { pageHelpers }
