import React from 'react'
import { Icon } from './Icon'
import { COMMANDS, shortcutFor, type CommandId } from '../commands'
import jamIcon from '../assets/jam-icon.png'
import { t } from '../shared/i18n'

export interface RecentFile {
  path: string
  name: string
}

interface WelcomeProps {
  onOpenFile: () => void
  onNewFile: () => void
  recentFiles: RecentFile[]
  onOpenRecent: (path: string) => void
  isMac: boolean
}

export function Welcome({ onOpenFile, onNewFile, recentFiles, onOpenRecent, isMac }: WelcomeProps) {
  const shortcuts: CommandId[] = ['file.open', 'file.new', 'view.palette', 'view.settings', 'doc.format', 'file.save']

  return (
    <div className="welcome">
      <div className="welcome__hero">
        <img src={jamIcon} className="welcome__logo" alt="" />
        <h1 className="welcome__title">JAMP</h1>
        <p className="welcome__subtitle">JSON Any Modifier</p>

        <div className="welcome__actions">
          <button className="welcome__btn welcome__btn--primary" onClick={onOpenFile}>
            <Icon name="folder" size={17} />
            {t('Open File…')}
          </button>
          <button className="welcome__btn" onClick={onNewFile}>
            <Icon name="filePlus" size={17} />
            {t('New File')}
          </button>
        </div>
      </div>

      <div className="welcome__panels">
        <div className="welcome__panel">
          <h2 className="welcome__panel-title">{t('Recent Files')}</h2>
          {recentFiles.length === 0 ? (
            <p className="welcome__empty">{t('Files you open will show up here')}</p>
          ) : (
            <ul className="welcome__recent-list">
              {recentFiles.map(f => (
                <li key={f.path}>
                  <button
                    className="welcome__recent-item"
                    onClick={() => onOpenRecent(f.path)}
                    title={f.path}
                  >
                    <Icon name="file" size={16} className="welcome__recent-icon" />
                    <span className="welcome__recent-info">
                      <span className="welcome__recent-name">{f.name}</span>
                      <span className="welcome__recent-path">{f.path}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="welcome__panel">
          <h2 className="welcome__panel-title">{t('Keyboard Shortcuts')}</h2>
          <ul className="welcome__shortcuts">
            {shortcuts.map(id => (
              <li key={id}>
                <span className="welcome__shortcut-label">{t(COMMANDS[id].title)}</span>
                <kbd className="welcome__kbd">{shortcutFor(id, isMac)}</kbd>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
