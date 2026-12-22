import React, { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { THEMES } from '../themes'
import {
  DEFAULT_SETTINGS,
  FONTS,
  MAX_FONT,
  MIN_FONT,
  UI_SCALES,
  type Indent,
  type Settings,
  type UpdateSettings
} from '../settings'
import { PROVIDERS, providerDef, consentKey, destinationHost, type AiKeyStatus, type ProviderId } from '../shared/ai'
import { PRIVACY } from '../shared/privacy'
import { reportAiUrl } from '../shared/support'
import { getLanguage, type LanguageSetting } from '../shared/i18n'
import { COMMANDS, keyLabel } from '../commands'
import { friendlyError } from '../utils/jsonUtils'
import { t } from '../shared/i18n'

export type SettingsSection = 'appearance' | 'editor' | 'files' | 'ai' | 'shortcuts' | 'privacy'

const SECTIONS: [SettingsSection, string][] = [
  ['appearance', 'Appearance'],
  ['editor', 'Editor'],
  ['files', 'Files'],
  ['ai', 'AI'],
  ['shortcuts', 'Shortcuts'],
  ['privacy', 'Privacy']
]

interface SettingsDialogProps {
  section: SettingsSection
  onSectionChange: (section: SettingsSection) => void
  settings: Settings
  update: UpdateSettings
  keyStatus: AiKeyStatus | null
  onKeyStatus: (status: AiKeyStatus) => void
  recentCount: number
  onClearRecents: () => void
  isMac: boolean
  onClose: () => void
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="set-row">
      <span className="set-row__text">
        <span className="set-row__title">{title}</span>
        {hint && <span className="set-row__hint">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

function Toggle({ title, hint, checked, onChange }: {
  title: string
  hint?: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <Row title={title} hint={hint}>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    </Row>
  )
}

function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}) {
  return (
    <div className="set-row">
      <span className="set-row__title">{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map(([id, name]) => (
          <button
            key={id}
            type="button"
            className={`segmented__btn${value === id ? ' segmented__btn--active' : ''}`}
            aria-pressed={value === id}
            onClick={() => onChange(id)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}

function Appearance({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  return (
    <>
      <h4 className="set-heading">{t('Theme')}</h4>
      <div className="theme-grid" role="group" aria-label={t('Theme')}>
        {THEMES.map(theme => (
          <button
            key={theme.id}
            type="button"
            className={`theme-card${settings.theme === theme.id ? ' theme-card--active' : ''}`}
            aria-pressed={settings.theme === theme.id}
            onClick={() => update({ theme: theme.id })}
          >
            <span className="theme-card__swatch" aria-hidden="true">
              {theme.swatch.map(c => <span key={c} style={{ background: c }} />)}
            </span>
            <span className="theme-card__name">
              <Icon name={theme.icon} size={13} /> {t(theme.name)}
              {settings.theme === theme.id && <Icon name="check" size={13} className="theme-card__check" />}
            </span>
          </button>
        ))}
      </div>

      <h4 className="set-heading">{t('Interface')}</h4>
      <Segmented<LanguageSetting>
        label={t('Language')}
        value={settings.language}
        options={[['auto', t('Automatic')], ['en', 'English'], ['es', 'Español']]}
        onChange={language => update({ language })}
      />
      <Segmented
        label={t('Size')}
        value={settings.uiScale}
        options={UI_SCALES.map(s => [s, `${Math.round(s * 100)}%`])}
        onChange={uiScale => update({ uiScale })}
      />
      <Segmented
        label={t('Editor and tree')}
        value={settings.layout}
        options={[['side', t('Side by side')], ['stacked', t('Stacked')]]}
        onChange={layout => update({ layout })}
      />
      <Toggle title={t('Tree panel')} checked={settings.showTree} onChange={showTree => update({ showTree })} />
      <Toggle title={t('Status bar')} checked={settings.showStatusBar} onChange={showStatusBar => update({ showStatusBar })} />
      <Toggle
        title={t('Icon bar')}
        hint={t('Every tool as an icon under the toolbar')}
        checked={settings.showIconBar}
        onChange={showIconBar => update({ showIconBar })}
      />
    </>
  )
}

function EditorSettings({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  return (
    <>
      <Row title={t('Text size')}>
        <input
          type="number"
          className="set-input set-input--narrow"
          min={MIN_FONT}
          max={MAX_FONT}
          value={settings.fontSize}
          onChange={e => {
            const n = Number(e.target.value)
            if (n >= MIN_FONT && n <= MAX_FONT) update({ fontSize: n })
          }}
        />
      </Row>
      <Row title={t('Font')} hint={t('Falls back to another monospace font if not installed')}>
        <select className="set-input" value={settings.fontFamily} onChange={e => update({ fontFamily: e.target.value })}>
          {FONTS.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </Row>
      <Segmented<Indent>
        label={t('Indent')}
        value={settings.indent}
        options={[[2, t('2 spaces')], [4, t('4 spaces')], ['tab', t('Tab')]]}
        onChange={indent => update({ indent })}
      />
      <Toggle title={t('Wrap long lines')} checked={settings.wordWrap} onChange={wordWrap => update({ wordWrap })} />
      <Toggle title={t('Line numbers')} checked={settings.lineNumbers} onChange={lineNumbers => update({ lineNumbers })} />
      <Toggle title={t('Minimap')} checked={settings.minimap} onChange={minimap => update({ minimap })} />
      <Toggle title={t('Show spaces and tabs')} checked={settings.whitespace} onChange={whitespace => update({ whitespace })} />
    </>
  )
}

function Files({ settings, update, recentCount, onClearRecents }: {
  settings: Settings
  update: UpdateSettings
  recentCount: number
  onClearRecents: () => void
}) {
  return (
    <>
      <Toggle
        title={t('Auto-save')}
        hint={t('Files that already exist on disk are saved as you type')}
        checked={settings.autoSave}
        onChange={autoSave => update({ autoSave })}
      />
      <Toggle
        title={t('Reopen last session\'s files')}
        hint={t('Unsaved work is always kept, even when this is off')}
        checked={settings.restoreSession}
        onChange={restoreSession => update({ restoreSession })}
      />
      <div className="set-row">
        <span className="set-row__text">
          <span className="set-row__title">{t('Recent files')}</span>
          <span className="set-row__hint">{recentCount === 0 ? t('The list is empty') : t('{count} on the welcome screen', { count: recentCount })}</span>
        </span>
        <button type="button" className="btn" onClick={onClearRecents} disabled={recentCount === 0}>{t('Clear list')}</button>
      </div>
    </>
  )
}

function Ai({ settings, update, keyStatus, onKeyStatus }: {
  settings: Settings
  update: UpdateSettings
  keyStatus: AiKeyStatus | null
  onKeyStatus: (status: AiKeyStatus) => void
}) {
  const id: ProviderId = settings.aiProvider
  const provider = providerDef(id)
  const [draft, setDraft] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const saved = !!keyStatus?.saved[id]
  const model = settings.aiModels[id] ?? ''
  const consent = consentKey(id, settings.aiBaseUrl)
  const allowed = settings.aiConsent.includes(consent)
  const host = destinationHost(id, settings.aiBaseUrl)

  useEffect(() => {
    setDraft('')
    setModels([])
    setMessage(null)
  }, [id])

  const saveKey = async (key: string) => {
    const api = window.electronAPI
    if (!api) return
    try {
      const status = await api.ai.setKey(id, key, settings.aiBaseUrl)
      onKeyStatus(status)
      setDraft('')
      setMessage({ text: !key ? t('Key removed') : status.encrypted ? t('Key saved') : t('Key kept until you quit: this system can’t encrypt it') })
    } catch (e) {
      setMessage({ text: friendlyError(e), error: true })
    }
  }

  const loadModels = async () => {
    const api = window.electronAPI
    if (!api) return
    setLoading(true)
    setMessage(null)
    try {
      const result = await api.ai.listModels({ provider: id, model, baseUrl: settings.aiBaseUrl })
      if (result.ok) {
        setModels(result.models)
        setMessage({ text: t('{count} models available', { count: result.models.length }) })
      } else {
        setMessage({ text: result.error, error: true })
      }
    } catch (e) {
      setMessage({ text: friendlyError(e), error: true })
    } finally {
      setLoading(false)
    }
  }

  const setModel = (value: string) => update(s => ({ aiModels: { ...s.aiModels, [id]: value } }))

  return (
    <>
      <Row title={t('Provider')}>
        <select className="set-input" value={id} onChange={e => update({ aiProvider: e.target.value as ProviderId })}>
          {PROVIDERS.map(p => <option key={p.id} value={p.id}>{t(p.name)}</option>)}
        </select>
      </Row>

      {id === 'custom' && (
        <Row title={t('Base URL')} hint={t('https, or http for a server on this computer')}>
          <input
            className="set-input"
            type="url"
            placeholder="http://localhost:11434/v1"
            value={settings.aiBaseUrl}
            onChange={e => update({ aiBaseUrl: e.target.value.trim() })}
            spellCheck={false}
          />
        </Row>
      )}

      <div className="set-block">
        <label className="set-row__title" htmlFor="ai-key">{t('API key')}</label>
        <div className="set-inline">
          <input
            id="ai-key"
            className="set-input"
            type="password"
            autoComplete="off"
            placeholder={saved ? t('•••••••• saved — type to replace') : t(provider.keyPlaceholder)}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && draft.trim()) void saveKey(draft) }}
          />
          <button type="button" className="btn btn--primary" onClick={() => saveKey(draft)} disabled={!draft.trim()}>{t('Save')}</button>
          {saved && <button type="button" className="btn" onClick={() => saveKey('')}>{t('Remove')}</button>}
        </div>
        {provider.keyUrl && (
          <span className="set-row__hint">
            {t('Get a key at')} <a className="set-link" href={`https://${provider.keyUrl}`} target="_blank" rel="noreferrer">{provider.keyUrl}</a>
          </span>
        )}
      </div>

      <div className="set-block">
        <label className="set-row__title" htmlFor="ai-model">{t('Model')}</label>
        <div className="set-inline">
          <input
            id="ai-model"
            className="set-input"
            list="ai-models"
            placeholder={provider.defaultModel || t('Load the list or type a model id')}
            value={model}
            onChange={e => setModel(e.target.value.trim())}
            spellCheck={false}
          />
          <datalist id="ai-models">
            {models.map(m => <option key={m} value={m} />)}
          </datalist>
          <button type="button" className="btn" onClick={loadModels} disabled={loading}>
            {loading ? t('Loading…') : t('Load models')}
          </button>
        </div>
        {models.length > 0 && (
          <select className="set-input" aria-label={t('Choose a model')} value={model} onChange={e => setModel(e.target.value)}>
            <option value="">{provider.defaultModel ? t('Default ({model})', { model: provider.defaultModel }) : t('Choose a model…')}</option>
            {models.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        )}
      </div>

      <div className="set-row">
        <span className="set-row__text">
          <span className="set-row__title">{t('Permission to send documents')}</span>
          <span className="set-row__hint">
            {allowed ? t('Allowed for {host}', { host }) : t('You will be asked the first time you run AI Repair')}
          </span>
        </span>
        {allowed && (
          <button type="button" className="btn" onClick={() => update(s => ({ aiConsent: s.aiConsent.filter(k => k !== consent) }))}>
            {t('Withdraw')}
          </button>
        )}
      </div>

      <p className={`set-message${message?.error ? ' set-message--error' : ''}`} role="status">{message?.text}</p>
      <p className="set-note">
        {t('AI Repair sends the whole document to the provider you choose, and only when you run it. Keys are stored encrypted on this computer.')}{' '}
        <a className="set-link" href={reportAiUrl()} target="_blank" rel="noreferrer">{t('Report an AI response')}</a>
      </p>
    </>
  )
}

// Links in the policy open in the browser.
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https:\/\/[^\s)]+)/).map((part, i) =>
        part.startsWith('https://')
          ? <a key={i} className="set-link" href={part} target="_blank" rel="noreferrer">{part}</a>
          : part
      )}
    </>
  )
}

function Privacy() {
  const policy = PRIVACY[getLanguage()]
  return (
    <div className="privacy" tabIndex={0}>
      <h4 className="privacy__title">{policy.title}</h4>
      <p className="set-row__hint">{policy.updated}</p>
      {policy.sections.map(s => (
        <section key={s.title}>
          <h5 className="set-heading">{s.title}</h5>
          {s.text && <p><Linked text={s.text} /></p>}
          {s.items && <ul>{s.items.map(item => <li key={item}><Linked text={item} /></li>)}</ul>}
        </section>
      ))}
    </div>
  )
}

function Shortcuts({ isMac }: { isMac: boolean }) {
  const rows: [string, string][] = Object.values(COMMANDS)
    .filter(c => c.keys.length > 0)
    .map(c => [t(c.title), keyLabel(c.keys[0], isMac)])
  rows.push([t('Go to tab 1–9'), `${keyLabel('Mod', isMac)}${isMac ? '' : '+'}1…9`])
  rows.push([t('Fix the error under the cursor'), keyLabel('Mod+.', isMac)])
  return (
    <ul className="set-shortcuts">
      {rows.map(([title, keys]) => (
        <li key={title}>
          <span>{title}</span>
          <kbd className="welcome__kbd">{keys}</kbd>
        </li>
      ))}
    </ul>
  )
}

export function SettingsDialog({
  section,
  onSectionChange,
  settings,
  update,
  keyStatus,
  onKeyStatus,
  recentCount,
  onClearRecents,
  isMac,
  onClose
}: SettingsDialogProps) {
  const onNavKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (SECTIONS.findIndex(s => s[0] === section) + step + SECTIONS.length) % SECTIONS.length
    onSectionChange(SECTIONS[next][0])
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
  }

  // Keeps the AI key, models and shortcuts: only the look and the editor reset.
  const resetAppearance = () => {
    const { language, autoSave, restoreSession, aiProvider, aiModels, aiBaseUrl, aiConsent, ...look } = DEFAULT_SETTINGS
    update(look)
  }

  return (
    <Modal overlayClassName="api-modal-overlay" className="settings" label={t('Settings')} onClose={onClose}>
      <div className="compare-modal__header">
        <h3>{t('Settings')}</h3>
        <button className="compare-modal__close" onClick={onClose} aria-label={t('Close')}><Icon name="close" size={13} /></button>
      </div>
      <div className="settings__body">
        <div className="settings__nav" role="tablist" aria-orientation="vertical" aria-label={t('Settings sections')} onKeyDown={onNavKeyDown}>
          {SECTIONS.map(([id, name]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`settings-tab-${id}`}
              aria-selected={section === id}
              aria-controls="settings-panel"
              tabIndex={section === id ? 0 : -1}
              className={`settings__tab${section === id ? ' settings__tab--active' : ''}`}
              onClick={() => onSectionChange(id)}
            >
              {t(name)}
            </button>
          ))}
          <span className="settings__version">JAMP {__APP_VERSION__}</span>
        </div>
        <div className="settings__panel" role="tabpanel" id="settings-panel" aria-labelledby={`settings-tab-${section}`}>
          {section === 'appearance' && <Appearance settings={settings} update={update} />}
          {section === 'editor' && <EditorSettings settings={settings} update={update} />}
          {section === 'files' && <Files settings={settings} update={update} recentCount={recentCount} onClearRecents={onClearRecents} />}
          {section === 'ai' && <Ai settings={settings} update={update} keyStatus={keyStatus} onKeyStatus={onKeyStatus} />}
          {section === 'shortcuts' && <Shortcuts isMac={isMac} />}
          {section === 'privacy' && <Privacy />}
          {(section === 'appearance' || section === 'editor') && (
            <button type="button" className="btn settings__reset" onClick={resetAppearance}>
              {t('Reset appearance and editor')}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
