import type { KeyboardEvent } from 'react'

export const MENU_ITEMS = '[role^="menuitem"]:not(:disabled)'

// Arrow / Home / End move between items; Escape and Tab close the menu.
export function handleMenuKeys(e: KeyboardEvent<HTMLElement>, close: () => void): void {
  if (e.key === 'Escape' || e.key === 'Tab') {
    e.preventDefault()
    close()
    return
  }
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(MENU_ITEMS))
  const i = items.indexOf(document.activeElement as HTMLElement)
  const next =
    e.key === 'ArrowDown' ? (i + 1) % items.length
    : e.key === 'ArrowUp' ? (i - 1 + items.length) % items.length
    : e.key === 'Home' ? 0
    : e.key === 'End' ? items.length - 1
    : null
  if (next === null) return
  e.preventDefault()
  items[next]?.focus()
}
