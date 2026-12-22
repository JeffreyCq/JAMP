import * as monaco from 'monaco-editor'

export const EDITOR_THEME = 'jamp'

// Builds the editor theme from the CSS variables of the active app theme, so
// the editor never stays white inside a pink or purple window.
export function applyEditorTheme(dark: boolean): void {
  const styles = getComputedStyle(document.documentElement)
  const color = (name: string) => styles.getPropertyValue(`--${name}`).trim()
  const token = (tokenName: string, name: string) => ({ token: tokenName, foreground: color(name).slice(1) })

  monaco.editor.defineTheme(EDITOR_THEME, {
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      token('string.key.json', 'mauve'),
      token('string.value.json', 'green'),
      token('number', 'blue'),
      token('keyword', 'yellow'),
      token('delimiter', 'subtext')
    ],
    colors: {
      'editor.background': color('bg'),
      'editor.foreground': color('text'),
      'editorLineNumber.foreground': color('muted'),
      'editorLineNumber.activeForeground': color('text'),
      'editorCursor.foreground': color('accent'),
      'editorWidget.background': color('surface0'),
      'editorWidget.border': color('border'),
      'editor.lineHighlightBorder': color('surface1')
    }
  })
  monaco.editor.setTheme(EDITOR_THEME)
}
