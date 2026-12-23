# Signing the NetConfig installer

Unsigned, NetConfig works, but a Mac asks to right-click › Open the first
time. An unsigned Mac app installs automatic updates with its own small installer (`electron/macupdate.js`) rather
than Apple's, which only accepts signed apps. Signing needs a paid account in the owner's name, so the build is ready for it and waits for these
secrets. Without them, **Build installers** keeps making an unsigned installer, as now.

Secrets go in the repository's **Settings › Secrets and variables › Actions**. Nothing else needs to change: the
**Signing setup** step of `.github/workflows/build.yml` turns signing on when the secrets are there.

## Mac: Apple Developer ID and notarization

What to get: an [Apple Developer Program](https://developer.apple.com/programs/) membership (99 USD a year, as a
person or an organisation).

1. In Xcode or at developer.apple.com › Certificates, make a **Developer ID Application** certificate, and export it
   from Keychain Access as a `.p12` file with a password.
2. At account.apple.com › Sign-In and Security › App-Specific Passwords, make a password for "NetConfig notarization".
3. Find your **Team ID** (10 letters and digits) at developer.apple.com › Account › Membership details.

| Secret | Value |
|--------|-------|
| `MAC_CSC_LINK` | the `.p12` file as base64 (`base64 -i DeveloperID.p12 \| pbcopy` on a Mac) |
| `MAC_CSC_KEY_PASSWORD` | the `.p12` file's password |
| `APPLE_ID` | the Apple Account email of the developer membership |
| `APPLE_APP_SPECIFIC_PASSWORD` | the app-specific password from step 2 |
| `APPLE_TEAM_ID` | the Team ID |

With these, the Mac build is signed with the hardened runtime (`build/entitlements.mac.plist`) and notarized by Apple,
so it opens with a double-click and updates itself.

## Automatic updates

Installed copies look for new versions on the GitHub Releases of the repository named under `build.publish` in
`package.json` (now `srayu2100-max/NetConfig`). The app reads that page without signing in, so the repository must be
**public**, or the releases must go to a separate public repository (then `build.publish.repo` names it, and the
workflow needs a token that can write there).
A Mac app signed with a Developer ID updates through Apple's updater; an
unsigned one replaces NetConfig.app itself (from 1.0.1 on, and only when NetConfig is in a folder it can write, such as
Applications). If macOS blocks that, turn NetConfig on in System Settings › Privacy & Security › App Management.
