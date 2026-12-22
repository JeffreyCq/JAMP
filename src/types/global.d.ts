import type { SessionData, StoredSession } from '../shared/session'
import type { Lang } from '../shared/i18n'
import type { AiConfig, AiKeyStatus, AiModelsResult, AiRepairResult, ProviderId } from '../shared/ai'

export {}

declare global {
  interface OpenedFile {
    path: string
    name: string
    content: string
  }

  interface Window {
    electronAPI?: {
      platform: string
      setZoom: (factor: number) => void
      ai: {
        keyStatus: () => Promise<AiKeyStatus>
        setKey: (provider: ProviderId, key: string, baseUrl?: string) => Promise<AiKeyStatus>
        listModels: (config: AiConfig) => Promise<AiModelsResult>
        repair: (requestId: string, config: AiConfig, text: string, isJsonLines: boolean) => Promise<AiRepairResult>
        cancel: (requestId: string) => Promise<void>
      }
      sandboxed: boolean
      session: {
        load: () => SessionData | null
        save: (data: StoredSession) => Promise<boolean>
        saveNow: (data: StoredSession) => boolean
      }
      setLanguage: (lang: Lang) => Promise<void>
      setDarkFrame: (dark: boolean) => Promise<void>
      openFile: (kind?: 'import') => Promise<OpenedFile[] | null>
      readFile: (filePath: string) => Promise<OpenedFile | null>
      getPathForFile: (file: File) => string
      saveFile: (content: string, filePath?: string | null, name?: string) => Promise<{ path: string } | null>
      onFileOpen: (cb: (content: string, filePath: string) => void) => () => void
      onFileOpenError: (cb: (message: string) => void) => () => void
    }
    MonacoEnvironment?: {
      getWorker: (moduleId: string, label: string) => Worker
    }
  }
}
