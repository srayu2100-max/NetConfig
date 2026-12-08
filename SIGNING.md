# Signing the NetConfig installers

Unsigned, NetConfig works, but Windows shows "Windows protected your PC" and a Mac asks to right-click › Open the first
time. An unsigned Mac app installs automatic updates with its own small installer (`electron/macupdate.js`) rather
than Apple's, which only accepts signed apps. Signing needs paid accounts in the owner's name, so the build is ready for it and waits for these
secrets. Without them, **Build installers** keeps making unsigned installers, as now.

Secrets go in the repository's **Settings › Secrets and variables › Actions**. Nothing else needs to change: the
**Signing setup** step of `.github/workflows/build.yml` turns signing on for each system whose secrets are there.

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

## Windows: free, through the Microsoft Store

The free way: publish NetConfig in the Microsoft Store, which signs it, so Smart App Control lets it run. Steps are in
[STORE.md](STORE.md). The two paid ways below sign the `.exe` itself.

## Windows: choose one (paid)

Since June 2023 a Windows code-signing key must live in a hardware module or a cloud service, so there is no longer a
plain certificate file to buy. Two ways are ready:

### A. Azure Artifact Signing (formerly Trusted Signing), the cheapest

A monthly Azure subscription (Basic tier) with Microsoft checking the publisher's identity. It is offered to
organisations in a limited list of countries (the USA, Canada, the EU, the UK and Australia when this was written):
check that yours is on it before you pay.

1. In the Azure portal, create an **Artifact Signing account**, complete **identity validation**, and create a
   **Public Trust** certificate profile.
2. Create an app registration (Microsoft Entra ID) with a client secret, and give it the
   **Artifact Signing Certificate Profile Signer** role on the account.

| Secret | Value |
|--------|-------|
| `AZURE_TENANT_ID` | the directory (tenant) ID |
| `AZURE_CLIENT_ID` | the app registration's client ID |
| `AZURE_CLIENT_SECRET` | its client secret |

| Variable (the Variables tab, not secrets) | Value |
|--------|-------|
| `AZURE_PUBLISHER_NAME` | the name on the certificate, exactly as validated |
| `AZURE_ENDPOINT` | the account's endpoint, such as `https://weu.codesigning.azure.net` |
| `AZURE_ACCOUNT` | the Artifact Signing account name |
| `AZURE_PROFILE` | the certificate profile name |

### B. A certificate file from a certificate authority

If your certificate authority gives you a `.pfx` / `.p12` file you are allowed to use on a build machine:

| Secret | Value |
|--------|-------|
| `WIN_CSC_LINK` | the file as base64 |
| `WIN_CSC_KEY_PASSWORD` | its password |

Most authorities now sell OV certificates only on a USB token or through their own cloud signing service (SSL.com
eSigner, Certum SimplySign, DigiCert KeyLocker and others). Those need a small signing script for that service: say
which one you chose and it can be added to the workflow.

## Automatic updates

Installed copies look for new versions on the GitHub Releases of the repository named under `build.publish` in
`package.json` (now `srayu2100-max/NetConfig`). The app reads that page without signing in, so the repository must be
**public**, or the releases must go to a separate public repository (then `build.publish.repo` names it, and the
workflow needs a token that can write there).
Windows and Linux update whether signed or not. A Mac signed with a Developer ID updates through Apple's updater; an
unsigned one replaces NetConfig.app itself (from 1.0.1 on, and only when NetConfig is in a folder it can write, such as
Applications). If macOS blocks that, turn NetConfig on in System Settings › Privacy & Security › App Management.
