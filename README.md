# NetConfig

NetConfig is a desktop app for Windows, Mac and Linux to set up and look after network devices: switches, routers,
firewalls and access points. It has no web version, no sign-in and no cloud. Everything it saves stays on the computer
it runs on.

## What it does

- **Sessions:** console cable (USB serial), SSH (with a jump host) and Telnet connect inside the app. SFTP, FTP and
  RDP open in the computer's own programs. Quick connect, a sessions list with folders, split view, and Import sessions
  from PuTTY, MobaXterm, SecureCRT or CSV.
- **Run on many:** Broadcast sends the same keys to several sessions. Snippets are saved commands with fill-in values.
- **Network:** Devices, config Backups with the differences between versions, the config Builder, the AI Config page
  (without AI it gives NetConfig's own commands for the chosen device), and the Setup guide for each model.
- **Tools:** IP plan, IP scanner, ping, traceroute, port scan, LAN scan, MAC vendor lookup, subnet and VLSM
  calculators, TFTP, Syslog, DHCP, DNS and SNTP servers.
- **WiFi:** the WiFi analyzer (the networks this computer hears), a WiFi survey on a floor plan, and the Wi-Fi and
  LAN speed test with PDF reports.
- **Languages:** English, Lao, Thai, French and Chinese (Settings › Select System Language), remembered on this computer.
- **Vault:** device passwords kept encrypted with a master password (PBKDF2, AES-256-GCM), on this computer only.

## Where the data is kept

In one file, `netconfig-data.json`, in the app's own folder:

| System  | Folder |
|---------|--------|
| Windows | `%APPDATA%\NetConfig` |
| Mac     | `~/Library/Application Support/NetConfig` |
| Linux   | `~/.config/NetConfig` |

To move NetConfig to another computer, copy that file. Export sessions (More › Export sessions) saves the sessions
without their passwords.

## Install

Installers are made on GitHub's free build machines (Actions › **Build installers**):

- **Windows:** `NetConfig Setup <version>.exe`. If Windows says "Windows protected your PC", press More info › Run anyway.
- **Mac:** `NetConfig-<version>-universal.dmg` (Intel and Apple silicon). Open it and drag NetConfig to Applications.
  The first time, right-click NetConfig › Open, because the app is not signed.
- **Linux:** `NetConfig-<version>.AppImage`. Make it executable (`chmod +x`), then open it.

To publish installers on a GitHub Release, run **Build installers** by hand with a release name such as `v1.0.0`, or
push a tag such as `v1.0.0`.

## Build it yourself

Needs Node.js 22.

```
npm ci
npm run dev          # build the screens and open the app
npm run dist:win     # or dist:mac, dist:linux: the installer, in release/
```

## Tests

```
npm run build
node tests/run-all.mjs            # the screens, in Chromium (Playwright)
node scripts/test-nettools.cjs    # ping, scans, TFTP, WiFi parsing
node scripts/test-terminal.cjs    # SSH, jump host, old SSH methods
node scripts/test-services.cjs    # DHCP, DNS, SNTP (as administrator / root: ports 53 and 67)
```

## Layout

- `src/` — the screens (React). `src/netconfig/` is NetConfig itself; `src/lib/store.ts` keeps the records on this
  computer; `src/lib/files.ts` saves files with the computer's own Save dialog.
- `electron/` — the desktop app: the window (`main.js`), what the screens may use (`preload.js`), SSH and Telnet
  (`terminal.js`), and the network tools (`nettools.js`).
- `server/speedtest-worker.js` — an optional test server for the Wi-Fi and LAN test, free on your own Cloudflare
  account (Workers, free plan). The test also works without it.
- `public/netconfig/oui.json` — the IEEE MAC vendor list (from the BSD-2 oui-data package, see `oui-LICENSE.txt`).

## History

NetConfig was part of Talio Secure Office (repositories Talio-Enterprise-Suite and Talio-Secure-Office-APP). Its
history was brought here with it: each earlier commit is marked "Imported from …" with the repository and commit it
came from, and holds only NetConfig's own files.

## Licence

MIT, see `LICENSE`.
