// Drives the built app in real Electron over the DevTools protocol, with a
// throwaway profile and a fake AI server, so nothing leaves this computer.
const { spawn } = require('child_process')
const assert = require('assert')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')

const root = path.resolve(__dirname, '../..')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const PORT = 9333

// ── Fake Anthropic and OpenAI-compatible endpoints ──
function fakeAi() {
  const ai = { mode: 'valid', reply: '{"a": 1}', requests: [] }
  ai.server = http.createServer((req, res) => {
    let body = ''
    req.on('data', c => (body += c))
    req.on('end', () => {
      ai.requests.push({
        method: req.method,
        url: req.url,
        key: req.headers['x-api-key'] ?? req.headers.authorization ?? null,
        model: body ? JSON.parse(body).model : undefined
      })
      const json = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)) }
      if (ai.mode === 'slow') return
      if (ai.mode === 'denied') return json(401, { type: 'error', error: { type: 'authentication_error', message: 'bad key' } })
      if (req.url.startsWith('/local/v1/models')) return json(200, { data: [{ id: 'models/local-b' }, { id: 'local-a' }] })
      if (req.url === '/local/v1/chat/completions') return json(200, { choices: [{ finish_reason: 'stop', message: { content: ai.reply } }] })
      if (req.url.startsWith('/v1/models')) return json(200, { data: [{ type: 'model', id: 'claude-haiku-5-5', display_name: 'H', created_at: '2026-01-01T00:00:00Z' }], has_more: false, first_id: 'claude-haiku-5-5', last_id: 'claude-haiku-5-5' })
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
      send('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'stub', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
      send('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } })
      send('content_block_stop', { index: 0 })
      send('content_block_start', { index: 1, content_block: { type: 'text', text: '' } })
      send('content_block_delta', { index: 1, delta: { type: 'text_delta', text: ai.reply } })
      send('content_block_stop', { index: 1 })
      send('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } })
      send('message_stop', {})
      res.end()
    })
  })
  return ai
}

async function launch({ args = [] } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'jamp-e2e-'))
  const out = path.join(__dirname, '.output')
  fs.mkdirSync(out, { recursive: true })
  const ai = fakeAi()
  await new Promise(r => ai.server.listen(0, '127.0.0.1', r))
  ai.origin = `http://127.0.0.1:${ai.server.address().port}`

  const env = { ...process.env, ANTHROPIC_BASE_URL: ai.origin }
  delete env.ANTHROPIC_AUTH_TOKEN
  delete env.ELECTRON_RENDERER_URL
  const electron = require(path.join(root, 'node_modules/electron'))
  const child = spawn(electron, [
    `--remote-debugging-port=${PORT}`,
    // Keep a covered or unfocused test window rendering, so input is still handled.
    '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--lang=en-US',
    `--user-data-dir=${profile}`,
    root,
    ...args
  ], { stdio: 'ignore', env })

  let page
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(500)
    try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page') } catch {}
  }
  if (!page) { child.kill(); ai.server.close(); throw new Error('The app window never appeared') }

  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(r => (ws.onopen = r))
  let id = 0
  const waiting = new Map()
  const problems = []
  ws.onmessage = m => {
    const d = JSON.parse(m.data)
    if (d.id) waiting.get(d.id)?.(d)
    if (d.method === 'Runtime.exceptionThrown') problems.push(d.params.exceptionDetails.exception?.description)
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') {
      problems.push(String(d.params.args[0]?.value ?? d.params.args[0]?.description).slice(0, 300))
    }
  }
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer to ${method} ${JSON.stringify(params).slice(0, 200)}`)), 60000)
    waiting.set(++id, d => { clearTimeout(timer); resolve(d) })
    ws.send(JSON.stringify({ id, method, params }))
  })

  const run = async expression => {
    const d = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true, userGesture: true })
    if (d.result.exceptionDetails) throw new Error(d.result.exceptionDetails.exception.description)
    return d.result.result.value
  }
  const MOD = process.platform === 'darwin' ? 4 : 2
  const key = async (k, code, keyCode, modifiers = 0) => {
    const base = { key: k, code, windowsVirtualKeyCode: keyCode, modifiers }
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k === 'Enter' ? { text: '\r' } : {}) })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    await sleep(300)
  }
  const type = async text => { await send('Input.insertText', { text }); await sleep(250) }
  const mouse = (t, p, extra = {}) => send('Input.dispatchMouseEvent', { type: t, x: p.x, y: p.y, ...extra })
  const centre = js => run(`const el = ${js}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`)
  const clickAt = async (p, clickCount = 1) => {
    await mouse('mouseMoved', p)
    for (let n = 1; n <= clickCount; n++) {
      await mouse('mousePressed', p, { button: 'left', clickCount: n })
      await mouse('mouseReleased', p, { button: 'left', clickCount: n })
    }
    await sleep(500)
  }
  const shot = async name => {
    const d = await send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(d.result.data, 'base64'))
  }

  let failures = 0
  let passes = 0
  // `expected` is a value to compare deeply, or a function that must return true.
  const check = (name, actual, expected) => {
    try {
      if (typeof expected === 'function') assert.ok(expected(actual))
      else assert.deepStrictEqual(actual, expected)
      passes++
      console.log('  ok  ', name)
    } catch {
      failures++
      console.log('  FAIL', name, '\n       got     ', JSON.stringify(actual)?.slice(0, 600))
      if (typeof expected !== 'function') console.log('       expected', JSON.stringify(expected)?.slice(0, 600))
    }
  }

  const close = async () => {
    ws.close()
    child.kill()
    ai.server.close()
    await sleep(1000)
    try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
    return { passes, failures }
  }

  await send('Runtime.enable')
  await sleep(2000)
  return { ai, profile, out, run, send, key, type, mouse, centre, clickAt, shot, check, close, problems, sleep, MOD }
}

module.exports = { launch, sleep, root }
