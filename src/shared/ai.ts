
import { t } from './i18n'// Shared by the main process, which makes the requests, and the settings UI.

export type ProviderId = 'anthropic' | 'openai' | 'google' | 'openrouter' | 'custom'

export interface ProviderDef {
  id: ProviderId
  name: string
  // For menu entries and links.
  shortName: string
  // Empty means the user picks one from the provider's own list.
  defaultModel: string
  keyPlaceholder: string
  keyUrl?: string
}

export const PROVIDERS: ProviderDef[] = [
  { id: 'anthropic', name: 'Anthropic (Claude)', shortName: 'Claude', defaultModel: 'claude-haiku-5-5', keyPlaceholder: 'sk-ant-…', keyUrl: 'console.anthropic.com' },
  { id: 'openai', name: 'OpenAI', shortName: 'OpenAI', defaultModel: '', keyPlaceholder: 'sk-…', keyUrl: 'platform.openai.com/api-keys' },
  { id: 'google', name: 'Google (Gemini)', shortName: 'Gemini', defaultModel: '', keyPlaceholder: 'AIza…', keyUrl: 'aistudio.google.com/apikey' },
  { id: 'openrouter', name: 'OpenRouter', shortName: 'OpenRouter', defaultModel: '', keyPlaceholder: 'sk-or-…', keyUrl: 'openrouter.ai/keys' },
  { id: 'custom', name: 'Other (OpenAI-compatible)', shortName: 'custom', defaultModel: '', keyPlaceholder: 'Leave empty if the server needs none' },
]

export function providerDef(id: ProviderId): ProviderDef {
  return PROVIDERS.find(p => p.id === id) ?? PROVIDERS[0]
}

const HOSTS: Partial<Record<ProviderId, string>> = {
  anthropic: 'api.anthropic.com',
  openai: 'api.openai.com',
  google: 'generativelanguage.googleapis.com',
  openrouter: 'openrouter.ai'
}

// The computer a document would be sent to.
export function destinationHost(provider: ProviderId, baseUrl?: string): string {
  if (provider !== 'custom') return HOSTS[provider] as string
  try {
    return new URL(baseUrl ?? '').host
  } catch {
    return baseUrl ?? ''
  }
}

// Permission is remembered per provider and server.
export function consentKey(provider: ProviderId, baseUrl?: string): string {
  return `${provider}:${destinationHost(provider, baseUrl)}`
}

// Keys and documents only travel encrypted, except to a server on this computer.
export function normalizeBaseUrl(value: string | undefined): { url: string } | { error: string } {
  let url: URL
  try {
    url = new URL(value ?? '')
  } catch {
    return { error: t('Enter a valid base URL, for example http://localhost:11434/v1') }
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    return { error: t('The base URL must start with https:// (http only works for localhost)') }
  }
  return { url: (value as string).replace(/\/+$/, '') }
}

export interface AiConfig {
  provider: ProviderId
  model: string
  // Only used by the 'custom' provider.
  baseUrl?: string
}

export interface AiKeyStatus {
  saved: Record<ProviderId, boolean>
  // False when the OS can't encrypt: keys then last only until the app quits.
  encrypted: boolean
}

export type AiRepairResult =
  | { ok: true; text: string }
  | { ok: false; error: string; cancelled?: boolean }

export type AiModelsResult =
  | { ok: true; models: string[] }
  | { ok: false; error: string }
