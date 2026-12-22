// What is kept about the open tabs between launches.

// Clean files this big are read again from disk instead of being copied.
export const REREAD_OVER = 5 * 1024 * 1024

export interface SessionEntry {
  name: string
  filePath: string | null
  content: string
  savedContent: string
  isJsonLines: boolean
}

export interface SessionData {
  entries: SessionEntry[]
  activeIndex: number
}

// As written to disk. `savedContent` is left out when it equals `content`, and
// `content` too when it can be read back from the file itself.
export interface StoredEntry {
  name: string
  filePath: string | null
  content: string | null
  savedContent?: string
  isJsonLines: boolean
}

export interface StoredSession {
  entries: StoredEntry[]
  activeIndex: number
}

// With `canReread` off, every text is kept in the session itself.
export function packSession({ entries, activeIndex }: SessionData, canReread = true): StoredSession {
  return {
    activeIndex,
    entries: entries.map(({ name, filePath, content, savedContent, isJsonLines }) => {
      const clean = content === savedContent
      return {
        name,
        filePath,
        isJsonLines,
        content: canReread && clean && filePath && content.length > REREAD_OVER ? null : content,
        ...(clean ? {} : { savedContent })
      }
    })
  }
}

// `read` returns a file's text, or null when it can't: that tab is then dropped.
export function unpackSession(stored: StoredSession, read: (path: string) => string | null): SessionData {
  const entries: SessionEntry[] = []
  for (const e of stored.entries) {
    const content = e.content ?? (e.filePath ? read(e.filePath) : null)
    if (content === null) continue
    entries.push({
      name: e.name,
      filePath: e.filePath,
      isJsonLines: e.isJsonLines,
      content,
      savedContent: e.savedContent ?? content
    })
  }
  return { entries, activeIndex: stored.activeIndex }
}
