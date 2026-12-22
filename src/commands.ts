// Every action that has a name or a shortcut. The keyboard handler, the command
// palette, the menus, the welcome screen and the settings list all read this.

export interface CommandInfo {
  title: string
  group: 'File' | 'Tabs' | 'Document' | 'Tools' | 'View'
  // 'Mod' is Ctrl on Windows/Linux and ⌘ on macOS. The first entry is shown.
  keys: string[]
}

const command = (group: CommandInfo['group'], title: string, ...keys: string[]): CommandInfo => ({ group, title, keys })

export const COMMANDS = {
  'file.new': command('File', 'New file', 'Mod+T', 'Mod+N'),
  'file.open': command('File', 'Open file…', 'Mod+O'),
  'file.import': command('File', 'Import YAML or CSV…'),
  'file.save': command('File', 'Save', 'Mod+S'),
  'file.saveAs': command('File', 'Save as…', 'Mod+Shift+S'),
  'file.copyAll': command('File', 'Copy document to clipboard', 'Mod+Shift+C'),
  'file.exportYaml': command('File', 'Export as YAML…'),
  'file.exportCsv': command('File', 'Export as CSV…'),

  'tab.close': command('Tabs', 'Close tab', 'Mod+W'),
  'tab.reopen': command('Tabs', 'Reopen closed tab', 'Mod+Shift+T'),
  'tab.next': command('Tabs', 'Next tab', 'Ctrl+Tab'),
  'tab.prev': command('Tabs', 'Previous tab', 'Ctrl+Shift+Tab'),

  'doc.format': command('Document', 'Format', 'Mod+Shift+F'),
  'doc.minify': command('Document', 'Minify', 'Mod+Shift+M'),
  'doc.repair': command('Document', 'Repair (offline)', 'Mod+Shift+R'),
  'doc.aiRepair': command('Document', 'AI Repair', 'Mod+Shift+A'),
  'doc.sortKeys': command('Document', 'Sort keys', 'Alt+Shift+S'),
  'doc.escape': command('Document', 'Escape to embeddable string'),
  'doc.unescape': command('Document', 'Unescape embedded string'),
  'doc.jsonLines': command('Document', 'Toggle JSON Lines mode', 'Alt+Shift+L'),
  'doc.nextError': command('Document', 'Go to next error', 'F8'),
  'doc.clear': command('Document', 'Clear editor'),

  'tools.compare': command('Tools', 'Compare two files', 'Mod+Shift+D'),
  'tools.searchAll': command('Tools', 'Search all open files', 'Mod+Shift+H'),
  'tools.schema': command('Tools', 'Validate JSON Schema', 'Mod+Shift+J'),
  'tools.query': command('Tools', 'Query with JSONPath', 'Alt+Shift+Q'),
  'tools.reportAi': command('Tools', 'Report an AI response'),

  'view.palette': command('View', 'Command palette', 'Mod+Shift+P', 'F1'),
  'view.settings': command('View', 'Settings', 'Mod+,'),
  'view.tree': command('View', 'Show or hide the tree', 'Mod+B'),
  'view.searchTree': command('View', 'Search keys and values', 'Mod+Shift+E'),
  'view.zoomIn': command('View', 'Bigger editor text', 'Mod+Plus', 'Mod+='),
  'view.zoomOut': command('View', 'Smaller editor text', 'Mod+-'),
  'view.zoomReset': command('View', 'Reset editor text size', 'Mod+0')
}

export type CommandId = keyof typeof COMMANDS

export interface CommandHandler {
  run: () => void
  enabled?: boolean
}

export function keyLabel(combo: string, isMac: boolean): string {
  const names: Record<string, string> = isMac
    ? { Mod: '⌘', Ctrl: '⌃', Shift: '⇧', Alt: '⌥', Plus: '+' }
    : { Mod: 'Ctrl', Plus: '+' }
  return combo.split('+').map(part => names[part] ?? part).join(isMac ? '' : '+')
}

export function shortcutFor(id: CommandId, isMac: boolean): string | undefined {
  const combo = COMMANDS[id].keys[0]
  return combo ? keyLabel(combo, isMac) : undefined
}

function matches(e: KeyboardEvent, combo: string, isMac: boolean): boolean {
  const parts = combo.split('+')
  const key = parts.pop() as string
  const mod = parts.includes('Mod')
  const alt = parts.includes('Alt')
  if (e.ctrlKey !== (parts.includes('Ctrl') || (mod && !isMac))) return false
  if (e.metaKey !== (mod && isMac)) return false
  if (e.altKey !== alt) return false
  // Whether + = - need Shift depends on the keyboard layout.
  if (key !== 'Plus' && key !== '=' && key !== '-' && e.shiftKey !== parts.includes('Shift')) return false

  if (key === 'Plus') return e.key === '+'
  if (/^[A-Z]$/.test(key)) {
    // Option changes the typed character on macOS, so use the physical key then.
    return alt ? e.code === `Key${key}` : e.key.toUpperCase() === key
  }
  return e.key === key
}

export function commandForEvent(e: KeyboardEvent, isMac: boolean): CommandId | null {
  for (const [id, info] of Object.entries(COMMANDS)) {
    if (info.keys.some(combo => matches(e, combo, isMac))) return id as CommandId
  }
  return null
}
