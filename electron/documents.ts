// Reading and writing the user's files.
import { statSync, readFileSync } from 'fs'
import { readFile, stat, writeFile } from 'fs/promises'
import { startAccess } from './access'

// Beyond this the window becomes unusable and JavaScript strings run out.
export const MAX_DOCUMENT_BYTES = 300 * 1024 * 1024
const TOO_LARGE = 'FILE_TOO_LARGE: the file is larger than 300 MB'

export async function readDocument(filePath: string): Promise<string> {
  const stop = startAccess(filePath)
  try {
    if ((await stat(filePath)).size > MAX_DOCUMENT_BYTES) throw new Error(TOO_LARGE)
    return await readFile(filePath, 'utf-8')
  } finally {
    stop()
  }
}

export function readDocumentSync(filePath: string): string {
  const stop = startAccess(filePath)
  try {
    if (statSync(filePath).size > MAX_DOCUMENT_BYTES) throw new Error(TOO_LARGE)
    return readFileSync(filePath, 'utf-8')
  } finally {
    stop()
  }
}

export async function writeDocument(filePath: string, content: string): Promise<void> {
  const stop = startAccess(filePath)
  try {
    await writeFile(filePath, content, 'utf-8')
  } finally {
    stop()
  }
}
