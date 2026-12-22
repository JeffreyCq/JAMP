import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'
import type { SessionData, StoredSession } from '../src/shared/session'
import type { Lang } from '../src/shared/i18n'
import type { AiConfig, AiKeyStatus, AiModelsResult, AiRepairResult, ProviderId } from '../src/shared/ai'

export interface OpenedFile {
  path: string
  name: string
  content: string
}

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,

  // Scales the whole interface (Settings → Appearance).
  setZoom: (factor: number): void => webFrame.setZoomFactor(factor),

  ai: {
    keyStatus: (): Promise<AiKeyStatus> => ipcRenderer.invoke('ai:key-status'),
    // An empty key removes the saved one.
    setKey: (provider: ProviderId, key: string, baseUrl?: string): Promise<AiKeyStatus> =>
      ipcRenderer.invoke('ai:set-key', provider, key, baseUrl),
    listModels: (config: AiConfig): Promise<AiModelsResult> =>
      ipcRenderer.invoke('ai:list-models', config),
    repair: (requestId: string, config: AiConfig, text: string, isJsonLines: boolean): Promise<AiRepairResult> =>
      ipcRenderer.invoke('ai:repair', requestId, config, text, isJsonLines),
    cancel: (requestId: string): Promise<void> => ipcRenderer.invoke('ai:cancel', requestId)
  },

  // Inside the Mac App Store sandbox a file can't always be read again later.
  sandboxed: process.mas === true,

  session: {
    load: (): SessionData | null => ipcRenderer.sendSync('session:load'),
    save: (data: StoredSession): Promise<boolean> => ipcRenderer.invoke('session:save', data),
    saveNow: (data: StoredSession): boolean => ipcRenderer.sendSync('session:save-sync', data)
  },

  setLanguage: (lang: Lang): Promise<void> => ipcRenderer.invoke('set-language', lang),

  setDarkFrame: (dark: boolean): Promise<void> =>
    ipcRenderer.invoke('set-dark-frame', dark),

  openFile: (kind?: 'import'): Promise<OpenedFile[] | null> =>
    ipcRenderer.invoke('open-file', kind),

  readFile: (filePath: string): Promise<OpenedFile | null> =>
    ipcRenderer.invoke('read-file', filePath),

  // Resolves the real disk path of a File dropped onto the window — the DOM
  // File object alone doesn't expose it once contextIsolation is on.
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  saveFile: (content: string, filePath?: string | null, name?: string): Promise<{ path: string } | null> =>
    ipcRenderer.invoke('save-file', content, filePath ?? null, name),

  onFileOpen: (cb: (content: string, filePath: string) => void): (() => void) => {
    const handler = (_: Electron.IpcRendererEvent, content: string, filePath: string) =>
      cb(content, filePath)
    ipcRenderer.on('file-opened', handler)
    return () => ipcRenderer.removeListener('file-opened', handler)
  },

  onFileOpenError: (cb: (message: string) => void): (() => void) => {
    const handler = (_: Electron.IpcRendererEvent, message: string) => cb(message)
    ipcRenderer.on('file-opened-error', handler)
    return () => ipcRenderer.removeListener('file-opened-error', handler)
  }
})
