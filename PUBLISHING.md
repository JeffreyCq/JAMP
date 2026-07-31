# Publishing JAMP to app stores

A practical guide to getting JAMP into as many app stores as reasonably possible, plus the easiest non-store distribution option. Ordered roughly by effort (cheapest/fastest first).

Every option below needs **you** to hold the actual developer account (they're tied to your identity/payment method) — I can help write and test the build configuration, but account creation, payment, and the actual store submission forms have to happen on your end.

---

## 0. Quick reference

| Target | Cost | Account needed | Review time | Effort |
|---|---|---|---|---|
| Direct download (notarized) | $99/yr | Apple Developer Program | None (automated) | Low |
| Microsoft Store | $19 one-time | Microsoft Partner Center | ~1–3 days | Medium |
| Snap Store (Linux) | Free | Ubuntu One / Snapcraft | Automated or ~1 day | Medium |
| Mac App Store | $99/yr | Apple Developer Program | 1–3 days (can be longer) | High |
| Flathub (Linux) | Free | GitHub account | Days–weeks (human review) | High |

---

## 1. Direct distribution, notarized (recommended first step)

Not technically a "store," but it's the option that removes the Gatekeeper warning entirely for **any** download source (your website, GitHub Releases, email) — and it's a prerequisite-free version of what the Mac App Store requires anyway.

**What you need:**
1. Enroll in the [Apple Developer Program](https://developer.apple.com/programs/) ($99/year, your own Apple ID).
2. In Xcode or developer.apple.com, create a **Developer ID Application** certificate (different from the local self-signed one JAMP currently uses).
3. Create an **app-specific password** for your Apple ID (for notarization uploads).

**What changes in the project:**
- `package.json` → `build.mac.identity` switches from `"JAMP Internal Code Signing"` to your Developer ID cert name (e.g. `"Developer ID Application: Your Name (TEAMID)"`).
- `build.mac.hardenedRuntime` → `true` (currently `false`, required for notarization).
- Add a `notarize` config (electron-builder handles this via `@electron/notarize` automatically once `hardenedRuntime` is on and Apple credentials are present as env vars: `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`).
- Add an entitlements file (`build/entitlements.mac.plist`) — hardened runtime needs at least:
  ```xml
  <key>com.apple.security.cs.allow-jit</key><true/>
  ```
  (Monaco/V8 need JIT; without this the app won't launch under hardened runtime.)

Once set up, `npm run dist:mac` produces a notarized, double-click-and-run `.dmg` — no more right-click-to-open workaround needed for end users.

---

## 2. Microsoft Store (Windows)

**What you need:**
1. [Microsoft Partner Center](https://partner.microsoft.com/dashboard) account ($19 one-time for individuals).
2. Reserve the app name "JAMP" in Partner Center (first-come-first-served, do this early).

**What changes in the project:**
- Add an `appx` target to `build.win.target` in `package.json`:
  ```json
  { "target": "appx", "arch": ["x64"] }
  ```
- Add a `build.appx` block with `publisher`, `publisherDisplayName`, and `identityName` — these values come from Partner Center once you reserve the name.
- electron-builder produces a `.appx`/`.msix` package; upload it through Partner Center's dashboard (or automate via `electron-builder --publish` with a Partner Center API key, later).

The existing NSIS/portable `.exe` builds keep working independently — Store presence is additive, not a replacement.

---

## 3. Snap Store (Linux)

The most approachable Linux option — no separate manifest format, electron-builder builds Snaps natively.

**What you need:**
1. Free [Ubuntu One](https://snapcraft.io/) / Snapcraft account.
2. `snapcraft login` locally (or in CI) once you have the account.

**What changes in the project:**
- Add a `linux` target in `package.json`:
  ```json
  "linux": {
    "target": [{ "target": "snap", "arch": ["x64"] }],
    "category": "Development"
  }
  ```
- Build with `electron-builder --linux snap`, then `snapcraft upload <file>.snap --release=stable`.

## 4. Flathub (Linux)

More involved — Flathub doesn't use electron-builder's output directly. It wants a Flatpak manifest (`.yml`/`.json`) describing how to build the app from source inside a sandboxed runtime, submitted as a PR to Flathub's own GitHub repo, then reviewed by their (volunteer) team. Expect this to take real calendar time and some back-and-forth. Worth doing once the app is stable, not as a first step.

---

## 5. Mac App Store (MAS)

The highest-effort option, and it requires an **architecture change**, not just build config:

**What you need:**
1. Apple Developer Program (same $99/yr as direct distribution — one enrollment covers both).
2. In App Store Connect: register the app, reserve the bundle ID, fill in the listing (description, screenshots at required sizes, privacy policy URL, age rating, pricing).
3. A **Mac App Store distribution certificate** + **provisioning profile** (different from the Developer ID cert used for direct distribution — App Store Connect / Xcode generate these once you create the app record).

**Required code changes — App Sandbox:**

MAS apps *must* run inside Apple's App Sandbox. This is the part that actually affects JAMP's code, not just build config:

- Add `build.mas` config with a dedicated entitlements file (`build/entitlements.mas.plist`) enabling:
  - `com.apple.security.app-sandbox` (required)
  - `com.apple.security.files.user-selected.read-write` (files picked via the Open dialog — works automatically, no code change)
  - `com.apple.security.network.client` (for the AI Repair feature's API calls)
- **Recent Files / Session Restore break under sandboxing** as currently implemented: JAMP stores raw file paths and re-reads them later. A sandboxed app can only re-open a path it was *explicitly granted access to*, and that access doesn't survive a relaunch unless the path was saved as a **security-scoped bookmark** (`app.startAccessingSecurityScopedResource()` in Electron) at the time it was opened, and resolved back to the path via that bookmark on restore.
  - This needs a real code change: swap the plain-path storage in `recent_files`/`session_v1` (localStorage) for bookmark data on macOS, falling back to plain paths on Windows/Linux where sandboxing doesn't apply.
- Drag-and-drop and the Open dialog continue to work as-is — sandboxed apps are automatically granted access to files the user explicitly interacts with via drag-drop or `NSOpenPanel`.

**Recommendation:** ship direct distribution (Option 1) first, then tackle the MAS sandboxing changes as a separate, focused piece of work once you're ready — trying to do both at once risks breaking the simpler distribution path while chasing sandbox entitlement issues.

---

## Suggested order

1. **Direct notarized build** — biggest quality-of-life win for the least effort, and required knowledge carries over to MAS anyway.
2. **Microsoft Store** — cheap, no code changes needed.
3. **Snap Store** — cheap, minor config only.
4. **Mac App Store** — once you're ready to take on the sandboxing/security-scoped-bookmarks work.
5. **Flathub** — whenever there's time for the community review process.
