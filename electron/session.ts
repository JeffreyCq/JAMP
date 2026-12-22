// The open tabs live in a file rather than in the window's storage, which is
// too small for large documents and would drop the whole session without a word.
import { app, ipcMain } from 'electron'
import { join } from 'path'
import { readFileSync, renameSync, writeFileSync, unlinkSync } from 'fs'
import { rename, writeFile, unlink } from 'fs/promises'
import { unpackSession, type StoredSession } from '../src/shared/session'
import { readDocumentSync } from './documents'

const sessionPath = () => join(app.getPath('userData'), 'session.json')

// A newer write always wins over an older one that is still in progress.
let latest = 0

async function save(data: StoredSession): Promise<boolean> {
  const turn = ++latest
  const temporary = `${sessionPath()}.${turn}.tmp`
  try {
    await writeFile(temporary, JSON.stringify(data), { mode: 0o600 })
    if (turn === latest) await rename(temporary, sessionPath())
    else await unlink(temporary)
    return true
  } catch {
    await unlink(temporary).catch(() => {})
    return false
  }
}

function saveSync(data: StoredSession): boolean {
  const temporary = `${sessionPath()}.${++latest}.tmp`
  try {
    writeFileSync(temporary, JSON.stringify(data), { mode: 0o600 })
    renameSync(temporary, sessionPath())
    return true
  } catch {
    try { unlinkSync(temporary) } catch {}
    return false
  }
}

export function registerSession(): void {
  // Synchronous: the window needs its tabs before it draws anything.
  ipcMain.on('session:load', event => {
    try {
      const stored = JSON.parse(readFileSync(sessionPath(), 'utf-8')) as StoredSession
      event.returnValue = unpackSession(stored, path => {
        try {
          return readDocumentSync(path)
        } catch {
          return null
        }
      })
    } catch {
      event.returnValue = null
    }
  })
  ipcMain.handle('session:save', (_, data: StoredSession) => save(data))
  // Used while the window is closing, when there is no time to wait.
  ipcMain.on('session:save-sync', (event, data: StoredSession) => {
    event.returnValue = saveSync(data)
  })
}
