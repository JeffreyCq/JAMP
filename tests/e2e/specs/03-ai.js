module.exports = async (app, page) => {
  const { ai, run, check, shot, key, sleep, MOD } = app
  const { toast, session, content, tab, click } = page
  const SHIFT = 8

  const aiSession = async (settings = {}) => session([tab('ai.json', '{ "a": 1, }')], settings)
  const aiRepair = async () => key('A', 'KeyA', 65, MOD | SHIFT)

  await aiSession()
  ai.requests.length = 0
  await aiRepair()
  check('the first AI Repair asks permission', await page.dialog(), 'Send document to AI')
  await shot('13-consent')
  await click('Cancel'); await sleep(600)
  check('and cancelling sends nothing', [await page.dialog(), ai.requests.length], [null, 0])

  ai.mode = 'slow'; await aiRepair()
  await click('Allow and send'); await sleep(400)
  check('AI Repair shows progress', await run(`return document.querySelector('.ai-progress')?.textContent`), 'AI Repair is working…Cancel')
  await click('Cancel'); await sleep(600)
  check('and can be cancelled', [await toast(), await run(`return !!document.querySelector('.ai-progress')`)], ['AI Repair cancelled', false])
  ai.mode = 'denied'; await aiRepair(); await sleep(900)
  check('a rejected key is explained', await toast(), 'AI error: The API key was rejected')
  ai.mode = 'valid'; ai.reply = 'sorry, no'; await aiRepair(); await sleep(900)
  check('an invalid reply changes nothing', [await toast(), await content()], ["AI Repair didn't return valid JSON — nothing was changed", '{ "a": 1, }'])
  ai.reply = '{"a": 1}'; ai.requests.length = 0; await aiRepair(); await sleep(900)
  check('a valid reply replaces the document', [await toast(), await content()], ['AI repaired!', '{"a": 1}'])
  check('the request carries the key and model', ai.requests[0], { method: 'POST', url: '/v1/messages', key: 'test-placeholder', model: 'claude-haiku-5-5' })

  await aiSession({ aiProvider: 'custom', aiBaseUrl: `${ai.origin}/local/v1` })
  await aiRepair()
  check('an unconfigured provider opens its settings', await run(`return document.querySelector('[role=dialog] [aria-selected=true]')?.textContent`), 'AI')
  await click('Load models'); await sleep(900)
  check('models load from the server', await run(`return [...document.querySelectorAll('#ai-models option')].map(o => o.value)`), ['local-a', 'local-b'])
  await run(`const s = document.querySelector('select[aria-label="Choose a model"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'local-a'); s.dispatchEvent(new Event('change', { bubbles: true }))`)
  await sleep(300)
  await shot('12-settings-ai-custom')
  await key('Escape', 'Escape', 27)
  ai.requests.length = 0; await aiRepair()
  check('a new server asks permission again', await page.dialog(), 'Send document to AI')
  await click('Allow and send'); await sleep(900)
  check('an OpenAI-compatible server repairs', [await toast(), await content()], ['AI repaired!', '{"a": 1}'])
  check('with the chosen model and no key', ai.requests[0], { method: 'POST', url: '/local/v1/chat/completions', key: null, model: 'local-a' })
  await aiSession({ aiProvider: 'custom', aiBaseUrl: 'http://example.com/v1', aiModels: { custom: 'x' } })
  await aiRepair(); await sleep(600)
  check('plain http to a remote server is refused', await toast(), 'AI error: The base URL must start with https:// (http only works for localhost)')

  await session([tab('s.json', '{}')], { aiConsent: ['anthropic:api.anthropic.com'] })
  await key(',', 'Comma', 188, MOD)
  const openSection = async name => {
    await run(`[...document.querySelectorAll('.settings__tab')].find(t => t.textContent === ${JSON.stringify(name)}).click()`)
    await sleep(250)
  }
  await openSection('AI')
  await click('Withdraw'); await sleep(300)
  check('permission can be withdrawn', (await page.settingsNow()).aiConsent, [])
  await openSection('Privacy')
  check('the privacy policy is in the app', await run(`return document.querySelector('.privacy__title')?.textContent`), 'JAMP privacy policy')
  await shot('14-privacy')
  await key('Escape', 'Escape', 27)
}
