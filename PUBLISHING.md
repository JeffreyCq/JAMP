# Publishing JAMP

How to get JAMP into the Microsoft Store and the Mac App Store, plus direct download. The build configuration is in the repository; the developer accounts, payments, certificates and store forms are yours to do.

## Before either store

| Item | Where it stands |
|---|---|
| Price | Recommended: a **paid app**. The store handles payment and licensing, so no code is needed. A free app with a Pro tier would need in-app purchases in both stores. |
| Privacy policy URL | `PRIVACY.md`. Once it is on the default branch: `https://github.com/JeffreyCq/JAMP/blob/main/PRIVACY.md`. After editing `src/shared/privacy.ts`, run `npm run privacy`. |
| AI permission | The app asks before the first document is sent to an AI service, and the permission can be withdrawn in Settings. |
| Reporting AI answers | Microsoft Store policy 11.16 requires it. The app has "Report an AI response" in the Transform menu, the command palette and Settings → AI. Answer the reports you get. |
| AI disclosure | Say in each store description that AI Repair uses live generative AI from the provider the user chooses. In Partner Center, also declare it during submission. |
| Notes for reviewers | AI repair needs an API key. Give reviewers a test key in the store's review notes, or say that the feature is optional. |
| Screenshots and listing | To be taken from the app in each language you list (English, Spanish). |

The repository is public and has no license file: others can read it, but have no permission to redistribute it. Nothing publishes installers from GitHub. If you make the repository private, the privacy and report links must move to another public page first.

## Microsoft Store (Windows)

1. Open a [Partner Center](https://partner.microsoft.com/dashboard) developer account (free for individual developers) and reserve the name "JAMP".
2. From **Product identity** copy the three values and set them before building (or edit `electron-builder.store.js`):

   ```powershell
   $env:JAMP_APPX_IDENTITY = "<Package/Identity/Name>"
   ```
   ```powershell
   $env:JAMP_APPX_PUBLISHER = "<Package/Identity/Publisher, starts with CN=>"
   ```
   ```powershell
   $env:JAMP_APPX_PUBLISHER_NAME = "<PublisherDisplayName>"
   ```

3. Build the package:

   ```powershell
   npm run dist:store:win
   ```

   The first run downloads electron-builder's Windows packaging tools. The result is in `release/store/`.
4. Upload it in Partner Center. The store signs it; no certificate of your own is needed.

To try the package locally before uploading, it has to be signed with a test certificate, or install the unpacked build with Developer Mode on.

Tiles are in `build/appx/` (`node scripts/generate-store-assets.js` rebuilds them from `build/icon.svg`).

## Mac App Store

Needs a Mac, macOS 13 or later for your users (required by this Electron version), and the [Apple Developer Program](https://developer.apple.com/programs/) (US$99 a year).

1. In App Store Connect create the app with the bundle ID `com.jamp.jsonmodifier`.
2. Create the **Apple Distribution** and **Mac Installer Distribution** certificates, and a Mac App Store **provisioning profile** for that bundle ID. Save the profile as `build/JAMP.provisionprofile`.
3. Build:

   ```powershell
   npm run dist:store:mac
   ```

4. Upload the `.pkg` from `release/store/` with Apple's Transporter app.

Already done for the App Sandbox:

- Entitlements in `build/entitlements.mas.plist`: sandbox, files the user picks, bookmarks, outgoing network (AI repair), JIT.
- Recent files and restored tabs keep **security-scoped bookmarks** (`electron/access.ts`), so they open in later launches.
- A file that was only dropped on the window or opened from Finder has no bookmark. Its tab keeps the full text, and saving it after a relaunch shows the Save dialog.

**Not tested:** the Mac build and the sandbox have only been written, not run. Before submitting, check on a Mac: open, save, quit, reopen; a recent file; a restored tab of a large file; drag and drop; AI repair.

App Store Connect will also ask about encryption (the app only uses standard HTTPS) and the age rating.

## Direct download

`npm run dist:win` and `npm run dist:mac` work as before. For a Mac download without Gatekeeper warnings:

1. Create a **Developer ID Application** certificate and an app-specific password.
2. In `package.json`: set `build.mac.identity` to that certificate and `build.mac.hardenedRuntime` to `true`, and add an entitlements file with `com.apple.security.cs.allow-jit`.
3. Set `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`, and enable `notarize`.

## Linux (later)

- **Snap Store:** add a `linux` target of type `snap` and upload with `snapcraft`.
- **Flathub:** needs its own Flatpak manifest and a reviewed pull request.
