import React, { useDeferredValue, useMemo } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { MAX_MATCHES, pathToString, queryJson, type Segment } from '../utils/jsonPath'
import { t } from '../shared/i18n'

const SHOWN = 200
const EXAMPLES = ['$..name', '$.items[0]', '$.items[?(@.price > 10)]', '$.items[*].id']

function preview(value: unknown): string {
  if (Array.isArray(value)) return `[ ${value.length} ]`
  const text = JSON.stringify(value)
  return text.length > 100 ? `${text.slice(0, 99)}…` : text
}

export function QueryDialog({ data, query, onQueryChange, onReveal, onOpenResults, onCopy, onClose }: {
  // undefined when the document isn't valid JSON.
  data: unknown
  query: string
  onQueryChange: (query: string) => void
  onReveal: (path: Segment[]) => void
  onOpenResults: (values: unknown[]) => void
  onCopy: (values: unknown[]) => void
  onClose: () => void
}) {
  // Typing stays responsive while a large document is being searched.
  const deferred = useDeferredValue(query)
  const result = useMemo(() => {
    if (data === undefined || !deferred.trim()) return null
    try {
      return queryJson(data, deferred)
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [data, deferred])

  const matches = result && 'matches' in result ? result.matches : []

  return (
    <Modal overlayClassName="search-all-overlay" className="search-all-modal query" label={t('Query with JSONPath')} onClose={onClose}>
      <div className="search-all__header">
        <input
          className="search-all__input query__input"
          autoFocus
          spellCheck={false}
          placeholder="$.items[?(@.price > 10)].name"
          aria-label={t('JSONPath expression')}
          value={query}
          onChange={e => onQueryChange(e.target.value)}
        />
        <button className="compare-modal__close" onClick={onClose} aria-label={t('Close')}><Icon name="close" size={13} /></button>
      </div>

      <div className="query__bar">
        <span className="query__count" role="status">
          {data === undefined ? t('Fix the syntax errors before querying')
            : !result ? t('Type a path to see what it finds')
            : 'error' in result ? result.error
            : result.truncated ? t('More than {count} results; showing the first ones', { count: MAX_MATCHES })
            : matches.length === 1 ? t('1 result') : t('{count} results', { count: matches.length })}
        </span>
        <button className="btn" disabled={!matches.length} onClick={() => onCopy(matches.map(m => m.value))}>{t('Copy results')}</button>
        <button className="btn" disabled={!matches.length} onClick={() => onOpenResults(matches.map(m => m.value))}>{t('Open in new tab')}</button>
      </div>

      <div className="search-all__results">
        {!query.trim() && (
          <div className="query__examples">
            {EXAMPLES.map(example => (
              <button key={example} className="btn query__example" onClick={() => onQueryChange(example)}>{example}</button>
            ))}
          </div>
        )}
        {matches.slice(0, SHOWN).map((m, i) => (
          <button key={i} className="search-all__line query__match" onClick={() => onReveal(m.path)} title={t('Show in editor')}>
            <span className="query__path">{pathToString(m.path)}</span>
            <span className="search-all__line-text">{preview(m.value)}</span>
          </button>
        ))}
        {matches.length > SHOWN && (
          <p className="search-all__hint">{t('{count} more not listed; copy or open them all', { count: matches.length - SHOWN })}</p>
        )}
      </div>
    </Modal>
  )
}
