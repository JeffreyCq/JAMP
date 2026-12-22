// Packaging for the Microsoft Store and the Mac App Store. It starts from the
// "build" section of package.json, so the direct-download builds stay as they are.
//
//   npm run dist:store:win     (on Windows)
//   npm run dist:store:mac     (on a Mac)
//
// See PUBLISHING.md for where each value below comes from.
const fs = require('fs')
const path = require('path')
const { build } = require('./package.json')

// The direct download signs with a local certificate that the store rejects;
// left out, electron-builder picks the Apple distribution certificate itself.
const { identity, ...mac } = build.mac

const profile = 'build/JAMP.provisionprofile'

module.exports = {
  ...build,
  directories: { ...build.directories, output: 'release/store' },
  mac,
  mas: {
    category: 'public.app-category.developer-tools',
    entitlements: 'build/entitlements.mas.plist',
    entitlementsInherit: 'build/entitlements.mas.inherit.plist',
    hardenedRuntime: false,
    ...(fs.existsSync(path.join(__dirname, profile)) ? { provisioningProfile: profile } : {})
  },
  appx: {
    // Partner Center > your app > Product identity. Replace all three.
    identityName: process.env.JAMP_APPX_IDENTITY || 'PublisherName.JAMP',
    publisher: process.env.JAMP_APPX_PUBLISHER || 'CN=00000000-0000-0000-0000-000000000000',
    publisherDisplayName: process.env.JAMP_APPX_PUBLISHER_NAME || 'Publisher Name',
    applicationId: 'JAMP',
    displayName: 'JAMP',
    backgroundColor: '#1e1e2e',
    languages: ['en-US', 'es-ES']
  }
}
