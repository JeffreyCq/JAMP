import React from 'react'
import { t } from '../shared/i18n'

const WIDTHS = [8, 34, 46, 40, 58, 30, 52, 26, 6]

// Placeholder shaped like a short JSON document while Monaco starts up.
export function EditorSkeleton() {
  return (
    <div className="skeleton" role="status" aria-label={t('Loading editor')}>
      {WIDTHS.map((w, i) => (
        <div
          key={i}
          className="skeleton__line"
          style={{ width: `${w}%`, marginLeft: i === 0 || i === WIDTHS.length - 1 ? 0 : 20 }}
        />
      ))}
    </div>
  )
}
