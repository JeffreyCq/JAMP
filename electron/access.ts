// Which folders and files the app may return to.
//
// The Mac App Store sandbox only lets an app reopen a file in a later launch if
// it kept a "security-scoped bookmark" from the moment the user picked it.
// Everywhere else only the last dialog folder matters.
import { app } from 'electron'
import { join, dirname } from 'path'
import { existsSync, readFileSync, writeFileSync } from 'fs'

interface Access {
  folder?: string
  bookmarks: Record<string, string>
}

const MAX_BOOKMARKS = 100

const accessPath = () => join(app.getPath('userData'), 'file-access.json')

let cache: Access | null = null

function load(): Access {
  if (cache) return cache
  try {
    const stored = JSON.parse(readFileSync(accessPath(), 'utf-8')) as Access
    cache = { folder: stored.folder, bookmarks: stored.bookmarks ?? {} }
  } catch {
    cache = { bookmarks: {} }
  }
  return cache
}

// Called with what a dialog returned; `bookmarks` is only filled in by the sandbox.
export function remember(paths: string[], bookmarks: (string | undefined)[] = []): void {
  const access = load()
  access.folder = dirname(paths[0])
  paths.forEach((path, i) => {
    const bookmark = bookmarks[i]
    if (!bookmark) return
    delete access.bookmarks[path] // newest last
    access.bookmarks[path] = bookmark
  })
  for (const old of Object.keys(access.bookmarks).slice(0, -MAX_BOOKMARKS)) delete access.bookmarks[old]
  try {
    writeFileSync(accessPath(), JSON.stringify(access), { mode: 0o600 })
  } catch {
    // The dialog will start elsewhere next time.
  }
}

// Where a file dialog should start.
export function dialogPath(fileName = ''): string | undefined {
  const { folder } = load()
  if (folder && existsSync(folder)) return join(folder, fileName)
  return fileName || undefined
}

// Opens up a bookmarked file for reading or writing; call the result when done.
export function startAccess(path: string): () => void {
  const bookmark = process.mas ? load().bookmarks[path] : undefined
  if (!bookmark) return () => {}
  try {
    return app.startAccessingSecurityScopedResource(bookmark) as () => void
  } catch {
    return () => {}
  }
}
