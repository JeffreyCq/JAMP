/**
 * after-pack.js
 * electron-builder afterPack hook — writes the icon and version details into
 * the packaged Windows .exe using rcedit, which avoids the winCodeSign symlink
 * issue on Windows machines without Developer Mode (build.win.signAndEditExecutable
 * is off for that reason).
 *
 * macOS signing is handled by electron-builder itself, so there's nothing to do
 * here for darwin builds.
 */

const path       = require('path')
const fs         = require('fs')
const { execFile } = require('child_process')
const { promisify } = require('util')

const execFileAsync = promisify(execFile)

module.exports = async function afterPack(context) {
  // ── Windows: embed icon via rcedit ───────────────────────────────────────────
  if (context.electronPlatformName !== 'win32') return

  // Everything comes from package.json, so it stays correct across renames and releases.
  const { productFilename, productName, version, description, companyName, copyright } = context.packager.appInfo

  const exePath   = path.join(context.appOutDir, `${productFilename}.exe`)
  const icoPath   = path.resolve(__dirname, '..', 'build', 'icon.ico')
  const rceditExe = path.resolve(__dirname, '..', 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe')

  if (!fs.existsSync(exePath))   { console.warn('[after-pack] exe not found:', exePath);        return }
  if (!fs.existsSync(icoPath))   { console.warn('[after-pack] icon.ico not found:', icoPath);   return }
  if (!fs.existsSync(rceditExe)) { console.warn('[after-pack] rcedit.exe not found:', rceditExe); return }

  console.log('[after-pack] Embedding icon into', path.basename(exePath), '…')

  const args = [
    exePath,
    '--set-icon',             icoPath,
    '--set-file-version',     version,
    '--set-product-version',  version,
    '--set-version-string', 'ProductName',      productName,
    '--set-version-string', 'FileDescription',  description || productName,
    '--set-version-string', 'CompanyName',      companyName || productName,
    '--set-version-string', 'LegalCopyright',   copyright,
    '--set-version-string', 'OriginalFilename', `${productFilename}.exe`,
  ]

  await execFileAsync(rceditExe, args)
  console.log('[after-pack] ✅ Icon embedded successfully')
}
