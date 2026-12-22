import React from 'react'
import { Icon } from './Icon'
import type { TextPosition } from '../utils/jsonUtils'
import { t } from '../shared/i18n'

// What the tree panel shows when there is no tree: each state says what
// happened and offers the next step.

export function ErrorState({
  title = t('This JSON has a syntax error'),
  message,
  position,
  onRepair,
  onGoToError
}: {
  title?: string
  message: string
  position: TextPosition | null
  onRepair?: () => void
  onGoToError: (position: TextPosition) => void
}) {
  return (
    <div className="doc-state" role="status">
      <Icon name="warning" size={34} className="doc-state__icon doc-state__icon--error" />
      <h2 className="doc-state__title">{title}</h2>
      {position && (
        <p className="doc-state__text">{t('Line {line}, column {column}', { line: position.line, column: position.column })}</p>
      )}
      <div className="doc-state__actions">
        {onRepair && <button className="btn" onClick={onRepair}>{t('Repair')}</button>}
        {position && (
          <button className="btn" onClick={() => onGoToError(position)}>{t('Go to line')}</button>
        )}
      </div>
      <p className="doc-state__detail">{message}</p>
    </div>
  )
}

export function EmptyState({ onOpenFile, onPaste }: { onOpenFile: () => void; onPaste: () => void }) {
  return (
    <div className="doc-state">
      <h2 className="doc-state__title">{t('This file is empty')}</h2>
      <p className="doc-state__text">{t('Type in the editor, paste JSON or open a file.')}</p>
      <div className="doc-state__actions">
        <button className="btn btn--primary" onClick={onPaste}>{t('Paste from clipboard')}</button>
        <button className="btn" onClick={onOpenFile}>{t('Open file…')}</button>
      </div>
    </div>
  )
}
