import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Tip } from './Tip'
import { Icon, type IconName } from './Icon'
import { handleMenuKeys, MENU_ITEMS } from '../utils/menuKeys'
import { shortcutFor, type CommandId } from '../commands'
import { t } from '../shared/i18n'

interface ToolbarProps {
  primaryAction: { label: string; hint: string; onClick: () => void; disabled?: boolean } | null
  onFormat: () => void
  onMinify: () => void
  onRepair: () => void
  onSortKeys: () => void
  onEscape: () => void
  onUnescape: () => void
  onCopyAll: () => void
  onOpenFile: () => void
  onImport: () => void
  onSaveAs: () => void
  onSaveFile: () => void
  onClear: () => void
  isJsonLines: boolean
  onToggleJsonLines: () => void
  onAiRepair: () => void
  onOpenAiSettings: () => void
  onReportAi: () => void
  aiLoading: boolean
  // Name of the AI provider in use, or null when AI isn't set up.
  aiName: string | null
  onCompare: () => void
  canCompare: boolean
  onSearchAll: () => void
  onValidateSchema: () => void
  onQuery: () => void
  onExportYaml: () => void
  onExportCsv: () => void
  showIconBar: boolean
  isMac: boolean
}

interface MenuItemDef {
  icon: IconName
  label: string
  shortcut?: string
  onClick: () => void
  disabled?: boolean
  variant?: 'danger' | 'ai'
}

// Dropdown menu button — the list is rendered through a portal into <body>,
// positioned from the trigger's real screen coordinates. The toolbar scrolls
// horizontally (overflow-x: auto), which forces overflow-y to auto too (a CSS
// quirk: one axis can't stay visible once the other isn't) — anything
// absolutely positioned inside it would get silently clipped instead of
// floating above the bar.
function Menu({
  id,
  label,
  icon,
  items,
  openMenu,
  setOpenMenu
}: {
  id: string
  label: string
  icon: IconName
  items: MenuItemDef[]
  openMenu: string | null
  setOpenMenu: (id: string | null) => void
}) {
  const open = openMenu === id
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const close = () => {
    setOpenMenu(null)
    btnRef.current?.focus()
  }

  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(MENU_ITEMS)?.focus()
  }, [open])

  const toggle = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect()
      setPos({ x: rect.left, y: rect.bottom + 6 })
    }
    setOpenMenu(open ? null : id)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (btnRef.current?.contains(target) || listRef.current?.contains(target)) return
      setOpenMenu(null)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenMenu(null) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, setOpenMenu])

  return (
    <>
      <button
        ref={btnRef}
        className={`tb-menu__trigger${open ? ' tb-menu__trigger--open' : ''}`}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Icon name={icon} /> {label} <Icon name="chevronDown" size={12} className="tb-menu__caret" />
      </button>
      {open && createPortal(
        <div
          className="tb-menu__list"
          ref={listRef}
          style={{ left: pos.x, top: pos.y }}
          role="menu"
          aria-label={label}
          onKeyDown={e => handleMenuKeys(e, close)}
        >
          {items.map((item, i) => (
            <button
              key={i}
              role="menuitem"
              tabIndex={-1}
              className={`tb-menu__item${item.variant ? ` tb-menu__item--${item.variant}` : ''}`}
              disabled={item.disabled}
              onClick={() => { close(); item.onClick() }}
            >
              <Icon name={item.icon} className="tb-menu__item-icon" />
              <span className="tb-menu__item-label">{item.label}</span>
              {item.shortcut && <span className="tb-menu__item-shortcut">{item.shortcut}</span>}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  )
}

function IconBarButton({ item }: { item: MenuItemDef }) {
  return (
    <Tip label={item.label} shortcut={item.shortcut}>
      <button
        className={`tb-icon-btn${item.variant ? ` tb-icon-btn--${item.variant}` : ''}`}
        onClick={item.onClick}
        disabled={item.disabled}
        aria-label={item.label}
      >
        <Icon name={item.icon} />
      </button>
    </Tip>
  )
}

function ToggleChip({
  onClick,
  label,
  hint,
  icon,
  active
}: {
  icon: IconName
  onClick: () => void
  label: string
  hint: string
  active?: boolean
}) {
  return (
    <Tip label={hint}>
      <button
        className={`tb-btn${active ? ' tb-btn--active' : ''}`}
        onClick={onClick}
        aria-pressed={!!active}
      >
        <Icon name={icon} size={14} /> {label}
      </button>
    </Tip>
  )
}

function Divider() {
  return <div className="tb-divider" />
}

export function Toolbar({
  primaryAction,
  onFormat,
  onMinify,
  onRepair,
  onSortKeys,
  onEscape,
  onUnescape,
  onCopyAll,
  onOpenFile,
  onImport,
  onSaveAs,
  onSaveFile,
  onClear,
  isJsonLines,
  onToggleJsonLines,
  onAiRepair,
  onReportAi,
  onOpenAiSettings,
  aiLoading,
  aiName,
  onCompare,
  canCompare,
  onSearchAll,
  onValidateSchema,
  onQuery,
  onExportYaml,
  onExportCsv,
  showIconBar,
  isMac,
}: ToolbarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const keys = (id: CommandId) => shortcutFor(id, isMac)

  const fileItems: MenuItemDef[] = [
    { icon: 'folder', label: t('Open File…'), shortcut: keys('file.open'), onClick: onOpenFile },
    { icon: 'import', label: t('Import YAML or CSV…'), onClick: onImport },
    { icon: 'save', label: t('Save'), shortcut: keys('file.save'), onClick: onSaveFile },
    { icon: 'filePlus', label: t('Save As…'), shortcut: keys('file.saveAs'), onClick: onSaveAs },
    { icon: 'copy', label: t('Copy to Clipboard'), shortcut: keys('file.copyAll'), onClick: onCopyAll },
    { icon: 'trash', label: t('Clear Editor'), onClick: onClear, variant: 'danger' },
  ]

  const transformItems: MenuItemDef[] = [
    { icon: 'format', label: t('Format'), shortcut: keys('doc.format'), onClick: onFormat },
    { icon: 'minify', label: t('Minify to one line'), shortcut: keys('doc.minify'), onClick: onMinify },
    { icon: 'wrench', label: t('Repair (offline, rule-based)'), shortcut: keys('doc.repair'), onClick: onRepair },
    {
      icon: 'sparkles',
      label: aiLoading ? t('AI Repair — running…') : aiName ? t('AI Repair ({name})', { name: aiName }) : t('AI Repair — set it up first'),
      shortcut: keys('doc.aiRepair'),
      onClick: onAiRepair,
      disabled: aiLoading,
      variant: 'ai'
    },
    { icon: 'sort', label: t('Sort Keys Alphabetically'), shortcut: keys('doc.sortKeys'), onClick: onSortKeys },
    { icon: 'lock', label: t('Escape to Embeddable String'), onClick: onEscape },
    { icon: 'unlock', label: t('Unescape Embedded String'), onClick: onUnescape },
    { icon: 'key', label: t('AI Settings…'), onClick: onOpenAiSettings },
    { icon: 'warning', label: t('Report an AI response'), onClick: onReportAi },
  ]

  const toolsItems: MenuItemDef[] = [
    { icon: 'query', label: t('Query with JSONPath'), shortcut: keys('tools.query'), onClick: onQuery },
    { icon: 'compare', label: t('Compare Two Files'), shortcut: keys('tools.compare'), onClick: onCompare, disabled: !canCompare },
    { icon: 'search', label: t('Search All Open Files'), shortcut: keys('tools.searchAll'), onClick: onSearchAll },
    { icon: 'shield', label: t('Validate JSON Schema'), shortcut: keys('tools.schema'), onClick: onValidateSchema },
    { icon: 'export', label: t('Export as YAML'), onClick: onExportYaml },
    { icon: 'export', label: t('Export as CSV'), onClick: onExportCsv },
  ]

  return (
    <>
      <div className="toolbar">
        {primaryAction && (
          <>
            <Tip label={primaryAction.hint}>
              <button
                className="btn btn--primary tb-primary"
                onClick={primaryAction.onClick}
                disabled={primaryAction.disabled}
              >
                {primaryAction.label}
              </button>
            </Tip>
            <Divider />
          </>
        )}

        <div className="tb-group">
          <Menu id="file" label={t('File')} icon="folder" items={fileItems} openMenu={openMenu} setOpenMenu={setOpenMenu} />
          <Menu id="transform" label={t('Transform')} icon="wand" items={transformItems} openMenu={openMenu} setOpenMenu={setOpenMenu} />
          <Menu id="tools" label={t('Tools')} icon="tools" items={toolsItems} openMenu={openMenu} setOpenMenu={setOpenMenu} />
        </div>

        <Divider />

        <div className="tb-group">
          <ToggleChip
            onClick={onToggleJsonLines}
            active={isJsonLines}
            icon="lines"
            label="JSON Lines"
            hint={t('Toggle JSON Lines / NDJSON mode')}
          />
        </div>
      </div>

      {showIconBar && (
        <div className="toolbar-icons">
          {fileItems.map((item, i) => <IconBarButton key={`file-${i}`} item={item} />)}
          <Divider />
          {transformItems.map((item, i) => <IconBarButton key={`transform-${i}`} item={item} />)}
          <Divider />
          {toolsItems.map((item, i) => <IconBarButton key={`tools-${i}`} item={item} />)}
        </div>
      )}
    </>
  )
}
