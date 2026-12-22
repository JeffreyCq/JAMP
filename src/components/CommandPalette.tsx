import React, { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { t } from '../shared/i18n'

export interface PaletteItem {
  id: string
  title: string
  group: string
  shortcut?: string
  run: () => void
}

export function CommandPalette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = items.filter(item => {
    const text = `${item.group} ${item.title}`.toLowerCase()
    return words.every(w => text.includes(w))
  })
  const selected = Math.min(index, Math.max(0, found.length - 1))

  useEffect(() => {
    document.getElementById(`palette-${found[selected]?.id}`)?.scrollIntoView({ block: 'nearest' })
  }, [selected, query])

  const choose = (item: PaletteItem) => {
    onClose()
    // After the dialog has handed focus back, so the action can move it.
    setTimeout(item.run, 0)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      if (found.length) setIndex((selected + step + found.length) % found.length)
    } else if (e.key === 'Enter' && found[selected]) {
      e.preventDefault()
      choose(found[selected])
    }
  }

  return (
    <Modal overlayClassName="search-all-overlay" className="search-all-modal" label={t('Command palette')} onClose={onClose}>
      <div className="search-all__header">
        <input
          className="search-all__input"
          autoFocus
          placeholder={t('Type a command…')}
          role="combobox"
          aria-label={t('Command')}
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={found[selected] ? `palette-${found[selected].id}` : undefined}
          value={query}
          onChange={e => { setQuery(e.target.value); setIndex(0) }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="search-all__results" id="palette-list" role="listbox" aria-label={t('Commands')}>
        {found.length === 0 && <p className="search-all__hint">{t('No matching command')}</p>}
        {found.map((item, i) => (
          <div
            key={item.id}
            id={`palette-${item.id}`}
            role="option"
            aria-selected={i === selected}
            className={`palette-item${i === selected ? ' palette-item--active' : ''}`}
            onMouseMove={() => setIndex(i)}
            onClick={() => choose(item)}
          >
            <span className="palette-item__group">{item.group}</span>
            <span className="palette-item__title">{item.title}</span>
            {item.shortcut && <kbd className="welcome__kbd">{item.shortcut}</kbd>}
          </div>
        ))}
      </div>
    </Modal>
  )
}
