import React from 'react'
import { Icon } from './Icon'
import type { LinesResult } from '../utils/jsonUtils'
import { t } from '../shared/i18n'

// One record at a time: a button per line does not scale to real log files.
export function JsonLinesNav({
  lines,
  selected,
  onSelect
}: {
  lines: LinesResult
  selected: number
  onSelect: (index: number) => void
}) {
  const total = lines.records.length
  const go = (i: number) => onSelect(Math.max(0, Math.min(total - 1, i)))
  // Next record with an error, wrapping around.
  const nextError = () => {
    for (let step = 1; step <= total; step++) {
      const i = (selected + step) % total
      if (lines.records[i].error) return onSelect(i)
    }
  }

  return (
    <div className="jsonlines-nav">
      <button className="jl-btn" onClick={() => go(selected - 1)} disabled={selected <= 0} aria-label={t('Previous record')}>
        <Icon name="chevronLeft" size={13} />
      </button>
      <label className="jl-label">
        {t('Record')}
        <input
          className="jl-input"
          type="number"
          min={1}
          max={total}
          value={selected + 1}
          onChange={e => e.target.value && go(Number(e.target.value) - 1)}
        />
        {t('of {total}', { total })}
      </label>
      <button className="jl-btn" onClick={() => go(selected + 1)} disabled={selected >= total - 1} aria-label={t('Next record')}>
        <Icon name="chevronRight" size={13} />
      </button>
      {lines.errors.length > 0 && (
        <button className="jl-btn jl-btn--error" onClick={nextError}>
          <Icon name="warning" size={13} /> {t('Next error ({count})', { count: lines.errors.length })}
        </button>
      )}
    </div>
  )
}
