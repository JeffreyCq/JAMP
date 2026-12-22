// English is the source language: a text is its own key, and es.ts holds the
// Spanish for it. Used by the window and by the main process.
import { ES } from './es'

export type Lang = 'en' | 'es'
export type LanguageSetting = 'auto' | Lang

let current: Lang = 'en'

export function resolveLanguage(setting: LanguageSetting, system: string): Lang {
  if (setting !== 'auto') return setting
  return system.toLowerCase().startsWith('es') ? 'es' : 'en'
}

export function setLanguage(lang: Lang): void {
  current = lang
}

export function getLanguage(): Lang {
  return current
}

// Values go where the text says {name}.
export function t(text: string, vars?: Record<string, string | number>): string {
  const found = current === 'es' ? ES[text] ?? text : text
  return vars ? found.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : found
}
