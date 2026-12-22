import { app, ipcMain, net, safeStorage } from 'electron'
import { join } from 'path'
import { readFile, writeFile } from 'fs/promises'
import Anthropic from '@anthropic-ai/sdk'
import { t } from '../src/shared/i18n'
import {
  PROVIDERS,
  normalizeBaseUrl,
  type AiConfig,
  type AiKeyStatus,
  type AiModelsResult,
  type AiRepairResult,
  type ProviderId
} from '../src/shared/ai'

// AI requests run here, not in the window, so API keys never have to live in
// the renderer: it can save or remove one, but never read it back.

const BASE_URLS: Partial<Record<ProviderId, string>> = {
  openai: 'https://api.openai.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta/openai',
  openrouter: 'https://openrouter.ai/api/v1'
}

// An error whose message is already fit to show the user.
class AiError extends Error {}

// ─── Keys ─────────────────────────────────────────────────────────────────────

interface StoredKey {
  data: string
  // For 'custom': the server the key was entered for, the only one it is sent to.
  origin?: string
}

let storedKeys: Promise<Partial<Record<ProviderId, StoredKey>>> | null = null
let writing: Promise<void> = Promise.resolve()
const sessionKeys = new Map<ProviderId, { key: string; origin?: string }>()

function keysPath(): string {
  return join(app.getPath('userData'), 'ai-keys.json')
}

function loadKeys(): Promise<Partial<Record<ProviderId, StoredKey>>> {
  storedKeys ??= readFile(keysPath(), 'utf-8').then(
    raw => { try { return JSON.parse(raw) } catch { return {} } },
    () => ({})
  )
  return storedKeys
}

async function canEncrypt(): Promise<boolean> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return false
  // Linux without a keyring "encrypts" with a password that is public.
  return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'
}

function checkBaseUrl(value: string | undefined): string {
  const checked = normalizeBaseUrl(value)
  if ('error' in checked) throw new AiError(checked.error)
  return checked.url
}

async function keyStatus(): Promise<AiKeyStatus> {
  const keys = await loadKeys()
  const saved = Object.fromEntries(
    PROVIDERS.map(p => [p.id, sessionKeys.has(p.id) || !!keys[p.id]])
  ) as Record<ProviderId, boolean>
  return { saved, encrypted: await canEncrypt() }
}

async function setKey(provider: ProviderId, key: string, baseUrl?: string): Promise<AiKeyStatus> {
  const origin = provider === 'custom' && key ? new URL(checkBaseUrl(baseUrl)).origin : undefined
  const keys = await loadKeys()
  delete keys[provider]
  sessionKeys.delete(provider)
  if (key) {
    if (await canEncrypt()) keys[provider] = { data: (await safeStorage.encryptStringAsync(key)).toString('base64'), origin }
    else sessionKeys.set(provider, { key, origin })
  }
  const write = writing.then(() => writeFile(keysPath(), JSON.stringify(keys), { mode: 0o600 }))
  writing = write.catch(() => {})
  await write
  return keyStatus()
}

async function readKey(provider: ProviderId, base?: string): Promise<string | null> {
  const session = sessionKeys.get(provider)
  const stored = session ? undefined : (await loadKeys())[provider]
  if (!session && !stored) return null
  const origin = session ? session.origin : stored?.origin
  if (provider === 'custom' && base && origin !== new URL(base).origin) {
    throw new AiError(t('The saved key belongs to another address. Enter it again in Settings.'))
  }
  if (session) return session.key
  try {
    return (await safeStorage.decryptStringAsync(Buffer.from((stored as StoredKey).data, 'base64'))).result
  } catch {
    throw new AiError(t('Couldn\'t read the saved key. Enter it again in Settings.'))
  }
}

// ─── Requests ─────────────────────────────────────────────────────────────────

// Chromium's network stack, so system proxies and certificates apply.
const systemFetch = ((input: string | URL, init?: RequestInit) =>
  net.fetch(String(input), init)) as typeof fetch

function anthropic(apiKey: string | null): Anthropic {
  // authToken: null so a token in the environment is never sent along with the key.
  // A base URL from the environment would send the document somewhere other than
  // the address the user agreed to, so only development builds honour it.
  const baseURL = app.isPackaged ? 'https://api.anthropic.com' : undefined
  return new Anthropic({ apiKey, authToken: null, baseURL, fetch: systemFetch })
}

interface Target {
  provider: ProviderId
  key: string | null
  base: string | null
}

async function resolveTarget(config: AiConfig): Promise<Target> {
  const { provider } = config
  if (!PROVIDERS.some(p => p.id === provider)) throw new AiError(t('Unknown AI provider'))
  const base = provider === 'custom' ? checkBaseUrl(config.baseUrl) : BASE_URLS[provider] ?? null
  const key = await readKey(provider, base ?? undefined)
  if (!key && provider !== 'custom') throw new AiError(t('Add an API key in Settings first'))
  return { provider, key, base }
}

async function httpFailure(res: Response): Promise<AiError> {
  if (res.status === 401) return new AiError(t('The API key was rejected'))
  if (res.status === 403) return new AiError(t('This key is not allowed to do that'))
  if (res.status === 404) return new AiError(t('Model or address not found. Check them in Settings.'))
  if (res.status === 429) return new AiError(t('Rate limit or quota reached. Try again later.'))
  const body = await res.text().catch(() => '')
  let detail = body
  try {
    const json = JSON.parse(body)
    detail = (Array.isArray(json) ? json[0] : json)?.error?.message ?? body
  } catch {
    // Not JSON: show the text as it came.
  }
  return new AiError(t('The provider answered {status}: {detail}', { status: res.status, detail: detail.slice(0, 200) }))
}

const TOO_LARGE = 'The file is too large for AI repair'
const NOT_FINISHED = 'AI repair did not finish'

async function complete(target: Target, model: string, prompt: string, signal: AbortSignal): Promise<string> {
  if (target.provider === 'anthropic') {
    const client = anthropic(target.key)
    const message = await client.messages
      .stream({ model, max_tokens: 64000, messages: [{ role: 'user', content: prompt }] }, { signal })
      .finalMessage()
    // A cut-off reply would replace the file with partial JSON.
    if (message.stop_reason === 'max_tokens') throw new AiError(t(TOO_LARGE))
    if (message.stop_reason !== 'end_turn') throw new AiError(t(NOT_FINISHED))
    return message.content.map(block => (block.type === 'text' ? block.text : '')).join('')
  }

  const res = await systemFetch(`${target.base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(target.key ? { Authorization: `Bearer ${target.key}` } : {})
    },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] }),
    signal
  })
  if (!res.ok) throw await httpFailure(res)
  const data = await res.json().catch(() => null)
  const choice = data?.choices?.[0]
  if (choice?.finish_reason === 'length') throw new AiError(t(TOO_LARGE))
  if (choice?.finish_reason !== 'stop') throw new AiError(t(NOT_FINISHED))
  return String(choice.message?.content ?? '')
}

async function listModels(config: AiConfig): Promise<string[]> {
  const target = await resolveTarget(config)
  if (target.provider === 'anthropic') {
    const client = anthropic(target.key)
    const ids: string[] = []
    for await (const model of client.models.list()) ids.push(model.id)
    return ids
  }
  const res = await systemFetch(`${target.base}/models`, {
    headers: target.key ? { Authorization: `Bearer ${target.key}` } : {}
  })
  if (!res.ok) throw await httpFailure(res)
  const data = await res.json().catch(() => null)
  const ids: string[] = (data?.data ?? [])
    .map((m: { id?: unknown }) => String(m?.id ?? '').replace(/^models\//, ''))
    .filter(Boolean)
  if (ids.length === 0) throw new AiError(t('The provider returned no models'))
  return ids.sort()
}

function explain(error: unknown): string {
  if (error instanceof AiError) return error.message
  if (error instanceof Anthropic.AuthenticationError) return t('The API key was rejected')
  if (error instanceof Anthropic.PermissionDeniedError) return t('This key is not allowed to do that')
  if (error instanceof Anthropic.NotFoundError) return t('Model not found. Check it in Settings.')
  if (error instanceof Anthropic.RateLimitError) return t('Rate limit or quota reached. Try again later.')
  if (error instanceof Anthropic.APIConnectionError) return t('Couldn\'t reach the provider. Check your connection.')
  const message = error instanceof Error ? error.message : String(error)
  if (/net::ERR_|fetch failed/.test(message)) return t('Couldn\'t reach the provider. Check your connection.')
  return message
}

// ─── IPC ──────────────────────────────────────────────────────────────────────

const running = new Map<string, AbortController>()

export function registerAi(): void {
  ipcMain.handle('ai:key-status', () => keyStatus())

  ipcMain.handle('ai:set-key', (_, provider: ProviderId, key: string, baseUrl?: string) => {
    if (!PROVIDERS.some(p => p.id === provider)) throw new AiError(t('Unknown AI provider'))
    return setKey(provider, String(key).trim(), baseUrl)
  })

  ipcMain.handle('ai:list-models', async (_, config: AiConfig): Promise<AiModelsResult> => {
    try {
      return { ok: true, models: await listModels(config) }
    } catch (e) {
      return { ok: false, error: explain(e) }
    }
  })

  ipcMain.handle(
    'ai:repair',
    async (_, requestId: string, config: AiConfig, text: string, isJsonLines: boolean): Promise<AiRepairResult> => {
      const controller = new AbortController()
      running.set(requestId, controller)
      try {
        const task = isJsonLines
          ? 'Fix these malformed JSON Lines. Keep one record per line. Return ONLY the corrected lines, no explanation, no markdown fences'
          : 'Fix this malformed JSON. Return ONLY valid JSON, no explanation, no markdown fences'
        const target = await resolveTarget(config)
        const reply = await complete(target, config.model, `${task}:\n\n${text}`, controller.signal)
        return { ok: true, text: reply }
      } catch (e) {
        if (controller.signal.aborted) return { ok: false, error: 'Cancelled', cancelled: true }
        return { ok: false, error: explain(e) }
      } finally {
        running.delete(requestId)
      }
    }
  )

  ipcMain.handle('ai:cancel', (_, requestId: string) => running.get(requestId)?.abort())
}
