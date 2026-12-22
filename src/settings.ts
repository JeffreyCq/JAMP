import { useCallback, useEffect, useState } from 'react'
import { PROVIDERS, type ProviderId } from './shared/ai'
import { THEMES } from './themes'
import type { LanguageSetting } from './shared/i18n'

export type Indent = 2 | 4 | 'tab'
export type Layout = 'side' | 'stacked'

export interface Settings {
  language: LanguageSetting
  theme: string
  uiScale: number
  layout: Layout
  showTree: boolean
  showStatusBar: boolean
  showIconBar: boolean
  fontSize: number
  fontFamily: string
  wordWrap: boolean
  lineNumbers: boolean
  minimap: boolean
  whitespace: boolean
  indent: Indent
  autoSave: boolean
  restoreSession: boolean
  aiProvider: ProviderId
  aiModels: Partial<Record<ProviderId, string>>
  aiBaseUrl: string
  // Where the user has allowed documents to be sent (see consentKey).
  aiConsent: string[]
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'auto',
  theme: 'dark',
  uiScale: 1,
  layout: 'side',
  showTree: true,
  showStatusBar: true,
  showIconBar: false,
  fontSize: 13,
  fontFamily: 'cascadia',
  wordWrap: true,
  lineNumbers: true,
  minimap: false,
  whitespace: false,
  indent: 2,
  autoSave: false,
  restoreSession: true,
  aiProvider: 'anthropic',
  aiModels: {},
  aiBaseUrl: '',
  aiConsent: []
}

export const MIN_FONT = 10
export const MAX_FONT = 24
export const UI_SCALES = [0.9, 1, 1.1, 1.25]

export const FONTS = [
  { id: 'cascadia', name: 'Cascadia Code', stack: "'Cascadia Code', 'Fira Code', monospace" },
  { id: 'fira', name: 'Fira Code', stack: "'Fira Code', 'Cascadia Code', monospace" },
  { id: 'jetbrains', name: 'JetBrains Mono', stack: "'JetBrains Mono', monospace" },
  { id: 'consolas', name: 'Consolas', stack: 'Consolas, Menlo, monospace' },
  { id: 'courier', name: 'Courier New', stack: "'Courier New', monospace" },
]

export function fontStack(id: string): string {
  return (FONTS.find(f => f.id === id) ?? FONTS[0]).stack
}

const KEY = 'settings_v1'

export function loadSettings(): Settings {
  let stored: Record<string, unknown> = {}
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      stored = JSON.parse(raw)
    } else {
      // Carry over what earlier versions kept under separate keys.
      stored = {
        theme: localStorage.getItem('app_theme') ?? undefined,
        autoSave: localStorage.getItem('auto_save') === 'true',
        showIconBar: localStorage.getItem('show_icon_bar') === 'true'
      }
    }
  } catch {
    stored = {}
  }

  // Anything missing or of the wrong type falls back to its default.
  const result = { ...DEFAULT_SETTINGS } as unknown as Record<string, unknown>
  for (const [name, fallback] of Object.entries(DEFAULT_SETTINGS)) {
    const value = stored[name]
    if (name === 'indent') {
      if (value === 2 || value === 4 || value === 'tab') result[name] = value
    } else if (Array.isArray(fallback)) {
      if (Array.isArray(value)) result[name] = value.filter(v => typeof v === 'string')
    } else if (typeof value === typeof fallback && value !== null) {
      result[name] = value
    }
  }
  const settings = result as unknown as Settings
  settings.fontSize = Math.min(MAX_FONT, Math.max(MIN_FONT, settings.fontSize))
  if (!['auto', 'en', 'es'].includes(settings.language)) settings.language = 'auto'
  if (!UI_SCALES.includes(settings.uiScale)) settings.uiScale = 1
  if (!THEMES.some(t => t.id === settings.theme)) settings.theme = 'dark'
  if (!PROVIDERS.some(p => p.id === settings.aiProvider)) settings.aiProvider = 'anthropic'
  return settings
}

export type UpdateSettings = (patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) => void

export function useSettings(): [Settings, UpdateSettings] {
  const [settings, setSettings] = useState(loadSettings)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(settings))
  }, [settings])

  const update = useCallback<UpdateSettings>(patch => {
    setSettings(s => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }))
  }, [])

  return [settings, update]
}
