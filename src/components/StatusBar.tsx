import React, { useMemo } from 'react'
import { Icon } from './Icon'
import { getStats, formatBytes, type JsonStats } from '../utils/jsonUtils'
import { t } from '../shared/i18n'

interface StatusBarProps {
  content: string
  parsedData: unknown
  error: string | null
  errorLine?: number
  isEmpty: boolean
  isJsonLines: boolean
  jsonLinesCount: number
  linesErrors: number
  autoSave: boolean
}

export function StatusBar({
  content,
  parsedData,
  error,
  errorLine,
  isEmpty,
  isJsonLines,
  jsonLinesCount,
  linesErrors,
  autoSave
}: StatusBarProps) {
  // Walking the whole document is only worth it when the document changes.
  const stats: JsonStats | null = useMemo(
    () => (parsedData !== null && !error ? getStats(parsedData, content) : null),
    [parsedData, content, error]
  )

  return (
    <div className={`statusbar ${error ? 'statusbar--error' : isEmpty ? '' : 'statusbar--ok'}`}>
      <div className="sb-left">
        {isEmpty ? (
          <span className="sb-item">{t('Empty file')}</span>
        ) : error ? (
          <span className="sb-error">
            <Icon name="warning" size={12} />{' '}
            {isJsonLines ? error : errorLine ? t('Invalid JSON · line {line}', { line: errorLine }) : t('Invalid JSON')}
          </span>
        ) : (
          <>
            <span className="sb-item"><Icon name="check" size={12} /> {t('Valid JSON')}</span>
            {isJsonLines && (
              <span className="sb-item">
                {t(jsonLinesCount === 1 ? '{count} record' : '{count} records', { count: jsonLinesCount })}{linesErrors > 0 ? t(' ({count} errors)', { count: linesErrors }) : ''}
              </span>
            )}
          </>
        )}
      </div>

      <div className="sb-right">
        {autoSave && (
          <>
            <span className="sb-item"><Icon name="bolt" size={12} /> {t('Auto-save')}</span>
            {stats && <span className="sb-sep">|</span>}
          </>
        )}
        {stats && (
          <>
            <span className="sb-item" title={t('File size')}>{formatBytes(stats.size)}</span>
            <span className="sb-sep">|</span>
            <span className="sb-item" title={t('Total keys')}>{t(stats.keys === 1 ? '{count} key' : '{count} keys', { count: stats.keys })}</span>
            <span className="sb-sep">|</span>
            <span className="sb-item" title={t('Max nesting depth')}>{t('depth {depth}', { depth: stats.maxDepth })}</span>
            <span className="sb-sep">|</span>
            <span className="sb-item" title={t('Objects and arrays')}>{t('{objects} obj · {arrays} arr', { objects: stats.objects, arrays: stats.arrays })}</span>
            <span className="sb-sep">|</span>
            <span className="sb-item" title={t('Strings, numbers, booleans and nulls')}>
              {t('{strings} str · {numbers} num · {booleans} bool · {nulls} null', { strings: stats.strings, numbers: stats.numbers, booleans: stats.booleans, nulls: stats.nulls })}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
