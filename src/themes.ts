import type { IconName } from './components/Icon'

export interface ThemeDef {
  id: string
  name: string
  icon: IconName
  dark: boolean
  swatch: [string, string, string]
}

export const THEMES: ThemeDef[] = [
  { id: 'dark', name: 'Dark', icon: 'moon', dark: true, swatch: ['#1e1e2e', '#89b4fa', '#a6e3a1'] },
  { id: 'light', name: 'Light', icon: 'sun', dark: false, swatch: ['#eff1f5', '#1e66f5', '#40a02b'] },
  { id: 'matrix', name: 'Matrix', icon: 'terminal', dark: true, swatch: ['#0d0208', '#00ff41', '#008f11'] },
  { id: 'flamingo', name: 'Pink Flamingo', icon: 'heart', dark: false, swatch: ['#fff0f6', '#ff5da2', '#00b8a9'] },
  { id: 'sunset', name: 'Sunset', icon: 'sunset', dark: true, swatch: ['#2b1332', '#ff8a5c', '#ffd166'] },
]

export function isDarkTheme(id: string): boolean {
  return THEMES.find(t => t.id === id)?.dark ?? true
}
