# LinkCore

LinkCore (called NetConfig up to version 1.0.34) is a desktop app for macOS to set up and look after network devices: switches, routers,
firewalls and access points. It has no sign-in and no
cloud (it only checks its licence and reports its install to the Talio Enterprise licence service; see `PRIVACY.md`). Everything it saves stays on the computer it runs on.

## What it does

- **Sessions:** console cable (USB serial), SSH (with a jump host) and Telnet connect inside the app. SSH signs in with
  a password, a private key file (passphrase from the vault or asked) or the SSH agent. Logon actions wait for a prompt
  and type the answer; a session can reconnect by itself when the link drops. **Files** opens an SFTP browser beside
  an SSH terminal (download, upload, new folder, rename, delete). FTP opens in the computer's own program.
  The box at the top (Ctrl+K) connects (`admin@10.0.0.1`, `telnet 10.0.0.1 23`, `com3:9600`), runs a tool (`ping 10.0.0.1`,
  `trace 10.0.0.1`, `ports 10.0.0.1`, `subnet 10.0.0.0/22`) or finds a tool or session by name. Exit asks first while
  sessions, tunnels or servers are still running. A sessions list grouped by workspace, split view, and Import sessions from PuTTY, MobaXterm, SecureCRT or CSV.
- **Audit log** (Tools): every connection, every line sent to a device (typed, broadcast, snippet, logon action, Send
  to console) and every SFTP file moved, with the computer's user. Passwords are logged hidden. Each entry is chained
  to the one before by its SHA-256 hash, so Check the log finds an entry changed or removed; Export CSV for an audit.
- **Session recordings** (Tools › Manage devices): Record in a session (or "Record this session every time", or every
  session) keeps what the terminal shows with its times, to play again at any speed, from any command, or from an entry
  in the audit log. Passwords typed at a prompt never show, so are never in it; vault passwords and the secrets in device
  commands are taken out before anything is written. That can't catch every secret, so each recording is also encrypted
  (AES-256-GCM, its key locked by the keychain) and stays out of backups. Its SHA-256 is in the audit log, so a changed
  recording is found. Exports to asciinema (.cast) or text are not encrypted, and say so.
- **Scripts** (Tools › Manage devices): JavaScript that types commands, waits for the answers and decides what to do,
  run on one open session or several. Record script writes one from what you type. A script has no access to files, the
  network or passwords: `sendPassword()` has the app type the session's vault password, and every line sent is in the
  audit log under the script's name. A script or a saved command can be a button under the terminal, shown in every
  session, one workspace or one session.
- **Send to chosen sessions** (Broadcast, Snippets and Scripts): this session, the ones on screen, a workspace, a saved
  group or all of them. Save group keeps the ticked sessions under a name.
- **Team folder** (Settings): sessions, snippets, scripts, devices and the IP plan shared through a file share or cloud
  drive, encrypted with the team's passphrase (AES-256-GCM). The newest change to each record wins. Vault passwords, key
  files and logon actions are never shared, and a session whose address someone else changes loses its saved password
  here. Everyone with the passphrase can change what is shared; there are no roles.
- **FIPS mode** (Settings, off by default): only algorithms NIST approves. Telnet, FTP without TLS, VNC, Mosh, Remote
  Desktop inside the app, SNMP v1/v2c and post-quantum SSH are refused, each with its reason. LinkCore itself is not a
  FIPS 140 validated module: Electron's encryption library has no certificate.
- **Mosh** (session settings, SSH): the session goes on when the network changes or the computer sleeps. For servers with
  the mosh package and UDP 60000 to 61000 open; not through a jump host.
- **Autocomplete**: the rest of a command in grey while you type, from the commands you sent before on that kind of
  device and a short list of common ones; Right arrow takes it, Alt+Right one word. The AI is asked only if you turn it on
  in Settings. Lines that may hold a password or key are not kept or sent.
- **Schedules and alerts** (Tools › Manage devices): jobs that run by themselves while LinkCore is open or kept in the tray ("Keep
  running in the background", optionally started with the computer). **Scheduled config backups** sign in to each
  device over SSH or Telnet each night or every few hours, keep a version only when the config changed (with the
  number of versions to keep), and raise an alert when a config changed or a device couldn't be read. Alerts go to
  email (SMTP), a webhook, Slack, Microsoft Teams (Workflows), Telegram, Discord, LINE (Messaging API) and ntfy, each
  with the lowest severity it gets and the sources it takes, plus a notification on this computer. Other parts of
  LinkCore use the same hub (`electron/alerts.js`, `notify({ source, severity, title, body, key })`) and scheduler
  (`electron/scheduler.js`, `define(kind, { run })` and `upsert({ kind, everyMinutes | dailyAt, params })`).
- **Config search and rollback:** Config backups searches every device's config (a word or a regular expression, the
  newest versions or every version). **Roll back to this** on a kept version fills Run on many with the lines that
  undo what changed (Cisco IOS/Catalyst, Aruba, Comware, Huawei, Junos), shows the dry run with the device's session
  chosen, and sends only after Run is confirmed, written to the audit log.
- **Config history in Git** (Config backups): choose a folder and every kept version becomes a commit there, one file
  per device (`git log -p Core-SW-01.cfg` shows each change); push it to your own Git server. LinkCore writes the
  repository itself, so git doesn't have to be installed. **Import from NetBox** (Devices) reads the devices from
  NetBox or Nautobot with an API token (not saved) and adds the chosen ones with their IP, vendor, role, site and
  serial. **Approval before a run** (Run on many): one click, typing RUN and the number of devices with every line
  shown, or a second person's name and approval PIN; who approved goes to the audit log.
- **Compliance packs** (Config backups): CIS, NIST, PCI DSS and ISO 27001, the DISA STIG for Cisco IOS XE switches (NDM V3R6 and
  L2S V3R2, all 64 requirements; what a config can't prove is marked "by hand"), and evidence for HIPAA, SOC 2, NIS2 and DORA.
- **Audit report** (Config backups › Overview): one PDF with the devices, changes, compliance, findings, known holes and support dates.
- **Known holes and End of support** (Config backups): Check now compares each device's software version with NVD (the US
  list of security holes, CVE) and CISA's list of holes attackers use, for Cisco IOS, IOS XE and NX-OS, Junos, FortiOS,
  AOS-CX and RouterOS. The newest backup shows whether the feature a hole is in is configured, so what is urgent comes
  first; each hole can be marked not relevant, confirmed or planned, and that goes to the audit log. Support dates come
  from endoflife.date (IOS XE, FortiOS, RouterOS) and from your own list for hardware. Both export to CSV. Only a software
  name and version are sent, and only when you press the button (`electron/vuln.js`, `src/netconfig/nccm/vuln.ts`).
- **Your company's systems** (24 Dec 2026): device passwords can stay in HashiCorp Vault, CyberArk (Central Credential Provider),
  Azure Key Vault or 1Password Connect and are read when they are needed (Vault, `electron/extvault.js`). **Tickets**: make a
  ServiceNow or Jira ticket from a safe change, a finding or a known hole; a safe change writes its result on it (Settings,
  `electron/tickets.js`). **Send back to NetBox** (Devices): serial, software version and backup date, after a comparison.
- **Firmware upgrade** (24 Dec 2026, Config backups › Firmware): guided, for Catalyst 9200, 9300 and 9500 with IOS XE 16.12 or
  later in install mode. Check and copy (backup, space, stack, hash, unpack) without an outage; Switch over restarts one switch at
  a time, compares ports, neighbours and routes, and commits, or stops and asks. The switch's own timer goes back if nobody
  commits (`src/netconfig/nccm/firmware.ts`). Tested against a pretend switch only.
- **Test offline** (24 Dec 2026, Config backups › Test offline): Batfish on a computer of yours reads the saved configs and says
  what is wrong in them and what a change would stop or open, before it reaches a device (`electron/batfish.js`,
  `src/netconfig/nccm/offline.ts`; Cisco, Juniper and FortiGate; tested with a real Batfish 2026.08.27). Virtual lab files: the
  saved configs and the Topology map as a Containerlab lab (`nccm/lab.ts`; checked against Containerlab's own schema, not started
  with real device images). Passwords and keys are hidden or left out in both.
- **Office server** (24 Dec 2026, `office/`, Settings › Office server): a server on a computer of yours that backs up configs day and
  night, keeps customers apart, has viewer, operator and admin rights, company sign-in (OpenID Connect), collectors for other
  sites, alerts, an audit log and an API. LinkCore connects to it with a code and takes its new configs into Config backups
  (`electron/office.js`). Each release has it as `LinkCore-Office-….tar.gz`; [office/README.md](office/README.md) tells how to
  install it. Tested with a pretend switch and a stand-in sign-in provider, not yet with Entra ID, Google or Okta.
- **Device APIs** (24 Dec 2026, Tools): NETCONF with a dry run and a change that goes back by itself, RESTCONF, and gNMI once or
  live, read only (`electron/devapi.js`, `netconf.js`, `gnmi.js`). Tested against stand-in devices only.
- **Tunnels:** SSH port forwarding (-L, -R and a SOCKS proxy, -D) runs inside the app and keeps running until Stop.
- **Run on many:** Broadcast sends the same keys to several sessions. Snippets are saved commands with fill-in values.
  Tools › Run on many sends a template or script to many devices, with a dry run and checks before and after.
- **Sign-in security:** SSH uses the post-quantum hybrid key exchange (ML-KEM-768 with X25519, as OpenSSH 9.9+)
  first whenever the device offers it, and a session can refuse anything else. X11 forwarding opens the device's
  graphical programs on this computer's X server (XQuartz, VcXsrv, X410, Xorg). A one-time code (MFA) the device or jump
  host asks for is asked in the terminal, or filled in from a TOTP key kept in the vault.
- **VNC, RDP and FTP:** a VNC session shows the remote screen in its tab (noVNC through the app, no proxy needed:
  password, fit to window, view only, Ctrl+Alt+Del, send clipboard). An RDP session shows the remote desktop in
  its tab too (IronRDP: NLA sign-in, a certificate remembered like an SSH key, shared clipboard text, full screen,
  Ctrl+Alt+Del and the Windows key; on a Mac, Cmd+C and Cmd+V work as Ctrl+C and Ctrl+V). For sound, drives, printers and
  smart cards, the same session opens in this computer's own client, or saves a .rdp file. An FTP session opens the file browser (FTPS when the
  server has TLS).
- **File transfer in a session:** Transfer ▸ sends a file with Xmodem, Xmodem-1K, Ymodem or Zmodem (for a ROMMON image
  over the console cable, or rz/sz on a server) and receives with Xmodem or Zmodem; sz on the device is noticed by
  itself. Kermit sends and receives too, for older gear and U-Boot's loadb. trz and tsz (trzsz) also work inside tmux and
  take whole folders: start them on the server and press the button that appears. The console cable has a Hex view that shows the bytes and sends bytes typed in hex.
- **Links:** ssh://, telnet:// and sftp:// links in a browser, a wiki or a ticket can open in LinkCore (Settings › Links
  from other apps, off at first). It shows the address and asks before it connects.
- **Macros and workspaces:** ● Rec in a session records what you type; keep it under a name and play it from Macros in
  any session (a vault password is kept as {password}, never the password). The sessions list is grouped by workspace: New
  workspace names and colours a group and picks its devices (saved sessions, open tabs, or the Devices list), Open all
  opens and connects the whole group, and + adds a device to it. A device can be in several workspaces. Save tabs as
  workspace, beside the tabs, keeps the open devices, tools and split view. Folders of older and imported sessions
  become workspaces.
- **Network:** Devices, config Backups with the differences between versions, Set up with AI (an AI
  writes and explains the steps for any device and reads the errors you paste; Settings › AI chooses Claude with
  your own Anthropic API key, kept encrypted on the computer, or a free local model in Ollama; with neither, LinkCore's
  own commands for the job, step by step), with the Setup guide for each model on the same page.
- **Ask AI about LinkCore** (the button that floats over every page; drag it anywhere): ask how to do something and the
  answer comes with buttons that open the place. **Scan my app** checks how LinkCore is set up, says what to do next and
  how, and shows features to try. Without an AI it searches the built-in guide (`src/netconfig/appGuide.ts`). The AI is
  sent the question, the guide and counts (such as the number of devices), never names, addresses or passwords.
- **AI grounded in device facts** (Tools › Manage devices › Change with AI): LinkCore reads each device's facts (model, software
  version, serial, modules) from show version and show inventory or the vendor's own commands, pasted output, a config
  backup or SNMP sysDescr. The AI is given those facts, the newest config (passwords and keys hidden) and what changed
  since the one before. Whatever it writes becomes a change job: a dry run marks each line against the saved config
  (new, already there, removes something, risky), a person approves it (typing the device's name when the risk is
  high), it is sent on the device's connected session with checks after, and the rollback is one press away. Every
  step is in the audit log. Turn on "Two people approve" and each change needs a first approval and then a second one
  under another name; both names go into the audit log.
- **Explain a config change** (Config backups › What changed): the lines that take away sign-in, access control,
  routing or monitoring, turn a port off or open a rule to everything are flagged with a risk level at once, without
  the AI; Explain with AI says what changed, what users will notice, how risky it is and what to check after.
- **Terminal agent mode** (Ask AI › Agent, in SSH, Telnet and console sessions): give a goal and the AI asks for one
  command at a time, written for that device. Nothing runs until you press Run; a command that changes the config, or
  anything typed in configuration mode, waits for "Allow config changes", and a risky one for a second press. Explain
  selection (Ctrl+Shift+E) explains the text you selected in the terminal.
- **Local MCP server** (Settings › AI › Local MCP server, off until turned on): AI agents on the same computer, such as
  Claude Code, Claude Desktop, Cursor or VS Code, can list devices and their facts, read configs and their differences
  (secrets hidden), search all configs, read the IP plan with free addresses per subnet, read the change jobs and the
  audit log, and propose a change, which arrives as a draft job for a person to dry-run and approve. The agent can
  follow its job afterwards: the dry run, who approved it and what the device answered. It listens on 127.0.0.1 only, needs a token, speaks MCP 2026-07-28
  and the older initialize handshake, and logs every call.
- **Tools:** IP plan, IP scanner, ping, traceroute, port scan, LAN scan, MAC vendor lookup, subnet and VLSM
  calculators, TFTP (choose the network card, a folder for received files, what to do with a name already there,
  stop after 15 idle minutes, and the device's copy commands with Send to console), Syslog, DHCP, DNS and SNTP servers.
- **SNMP:** v1, v2c and v3 (MD5, SHA-1, SHA-2; DES, AES-128/192/256): a MIB browser with get, get next and set, and
  MIB files you load; SNMP walk as a list or a table, with CSV export; a trap receiver for v1, v2c and v3 traps and
  informs; and live graphs of every port's traffic, errors and status, plus CPU and memory (Cisco, Juniper, Huawei,
  Fortinet, HP / Aruba, Net-SNMP and HOST-RESOURCES); and a switch-port map that reads each switch's MAC and ARP
  tables on a timer and keeps where every device is plugged in, its IP and VLAN, first and last seen, its moves, and
  which devices aren't known yet.
- **WiFi:** the WiFi analyzer (the networks this computer hears), a WiFi survey on a floor plan, and the Wi-Fi and
  LAN speed test with PDF reports. The installers carry iperf3 for the speed test. The survey map shows signal,
  second access point, SNR, 5/6 GHz, speed, ping, jitter, overlap and pass/fail against a requirement (voice, data,
  basic, IoT), and the PDF report says which points fail and why. Plan mode places access points and walls on the plan
  and shows the predicted signal. The Floor heatmap also has a 3D view of all floors (drag to turn), GPS for outdoors
  (a USB or Bluetooth receiver, a phone that sends NMEA over the Wi-Fi, or a phone's GPX track; Google Earth file), and
  Bluetooth at each point (beacons, locks and sensors, one device or all; macOS asks once for permission). Roaming and capture watches the access point you are joined to while you walk (every
  roam and drop, with the gap) and saves a packet capture for Wireshark (monitor mode on a Mac).
- **Languages:** English, Lao, Thai, French and Chinese (Settings › General), remembered on this computer.
- **Vault:** device passwords kept encrypted with a master password (PBKDF2, AES-256-GCM), on this computer only.
- **Backup and updates:** Settings › Your data backs up everything into one file and restores it; LinkCore checks
  for a new version by itself and installs it when it restarts (Settings › Your data).

## Where the data is kept

In one file, `netconfig-data.json`, in the app's own folder:

| System  | Folder |
|---------|--------|
| Mac     | `~/Library/Application Support/NetConfig` |

The folder keeps the app's old name, and so does its keychain entry ("NetConfig Safe Storage"), so what was saved before
the change of name opens after it (`electron/identity.js`). For the same reason the app id (`app.netconfig.desktop`), the
`netconfig` keys in the data and the backup files, and the product name inside licence keys stay as they are.

**Encrypt saved data** (Settings › Your data, off at first) encrypts that file, the daily copies, scheduled configs still
waiting and new backup files (AES-256-GCM). The key is in the Mac's keychain and a recovery code opens it elsewhere. When
neither gives the key, LinkCore asks and saves nothing over the data (`electron/datalock.js`). Not covered: a Git history
folder you choose, and the audit log. It is a switch because, until the app is signed by Apple, macOS can ask for the Mac's
password after each update.

**Back up all data** (Settings › Your data) saves every record and setting in one file; **Restore from
backup** puts it back, on this computer or another one. LinkCore also keeps a copy of its data by itself once a day
(the newest 14) and one just before each restore, in the `backups` folder beside the data file (Settings › Open the
copies folder). Export sessions (Settings › Your data) saves only the sessions, without their passwords.

## Install

LinkCore is made for macOS only. The installer is made on GitHub's free build machines (Actions › **Build installers**).
Earlier releases also had Windows and Linux installers and a web version; those copies keep working but get no new versions.

- **Mac:** `LinkCore-<version>-mac.dmg` (Intel and Apple silicon). Open it and drag LinkCore to Applications.
  Until the app is signed, the first time right-click LinkCore › Open.

**New versions go out by themselves.** Each pull request merged into `main` makes a new GitHub Release (the last
number plus one: v1.0.1, v1.0.2…) with the Mac files, in about 20 minutes. Installed copies
look for it when they start, every 10 minutes, when the computer wakes and when the network comes back, and download
it in the background. With no session running, LinkCore then restarts into it by itself after a 30-second notice
(Not now waits until LinkCore closes); with a session running it asks first, so nothing is cut. For a bigger step, set `version` in `package.json` (such as `1.1.0`)
in the pull request. A change to `.md` files only, or a merge whose message has `[no release]`, makes no release.
You can also run **Build installers** by hand with a release name such as `v1.2.0`, or push such a tag.

An unsigned Mac copy updates itself too, from version 1.0.32
on, when LinkCore is in the Applications folder (not run from the .dmg). A copy that was installed as NetConfig keeps the file name
NetConfig.app through the update to LinkCore, and becomes LinkCore.app with the update after that. Up to 1.0.31 it didn't know where to download
from, so those copies need the newest .dmg installed once by hand. The releases must be readable without signing in, so
the repository they are on must be public. Signing the installer is described in [SIGNING.md](SIGNING.md).

### Private code, public downloads

The code can be private while the installers stay public, on a second repository named `NetConfig-Downloads`:

1. Make the public repository `NetConfig-Downloads` in the same account, with a README (a release needs a first commit).
2. Make a fine-grained access token for that repository only, with **Contents: Read and write**, and save it in this
   repository as the Actions secret `DOWNLOADS_TOKEN`.
3. The next release is published on both repositories, and the app in it looks for updates on `NetConfig-Downloads`.
4. Give installed copies time to take that release, then make this repository private. A copy that is older than it finds
   no updates afterwards and needs the new .dmg once by hand.

The token has an end date: renew it before then, or releases stop with an error at "Publish on the downloads repository"
(nothing is published half-way). Without the secret, releases stay on this repository only.

## Build it yourself

Needs Node.js 22.

```
npm ci
npm run dev          # build the screens and open the app
npm run iperf3       # put iperf3 in vendor/iperf3 for the installer (scripts/get-iperf3.sh), on a Mac
npm run dist:mac     # the installer, in release/ (on a Mac)
```

## Free trial and licence keys (Talio Enterprise)

LinkCore is free for **39 days** from the first start. The first start asks for the **licensee** (the person or company
it is licensed to); after 39 days LinkCore asks for the licensee and a **licence key from Talio Enterprise**. The top bar
shows the days left; Settings › General › Licence and About show who it is licensed to. Saved data is never locked away.

- **Keys** are `NCL1.<details>.<signature>`: the licensee, email, edition, seats, end date and id, signed with Talio
  Enterprise's private Ed25519 key. The app holds only the public key, so a key can't be made or changed without the
  private key, and the licensee typed must match the key's.
- **Make a key:** `node scripts/license-make.cjs --private talio-license-private.pem --licensee "Acme Hotels Co., Ltd." --email it@acme.example --seats 10 --days 365 --server https://talio-license.<account>.workers.dev`.
  The private key is not in this repository; keep it safe (a password manager or an offline drive).
- **Online activation** (keys made with `--server`): the key is activated once on each computer against the licence
  server (`server/license-worker.mjs`, a Cloudflare Worker with KV, setup steps at its top). It counts computers per key,
  so one key can't be shared past its seats; each activation is good for 30 days on that computer and renews by itself
  when online. Settings › General › Licence › Remove frees the seat. Keys made without `--server` work offline on any computer.
- **Talio licence files** (`.lic`, from Talio Enterprise): Settings › General › Licence › Choose licence file. A file signed by
  the Talio licence generator works offline by its own dates (a reminder 30 days before the end, 7 days of grace).
- **Talio Licensing Portal:** a file issued in Talio › Licensing Portal is also checked with the Portal (the
  `talio-licence` service, action `check`) after activating, at every start, every 6 hours, and from Settings ›
  Licence › Check now. Only the licence file is sent. A renewal or a change of plan, seats or apps made in the Portal
  is taken in by itself, a new licence for the same company replaces the old one, a suspended licence stops LinkCore
  until it is resumed, and a revoked licence is taken off the computer. Offline, nothing changes.
- **Protection in the desktop app** (`electron/license.js`): the check runs in the app's back end, and every channel
  that does real work (sessions, file transfer, tunnels, tools, AI) is refused there once the trial has ended without a
  key, so hiding the licence window gives nothing. The trial dates are kept in three sealed places in the user's
  profile, so deleting the app's folder, editing the files or turning the clock back doesn't give a new trial. The
  installed app has no developer tools, and its Electron fuses (`build.electronFuses`) turn on the app-file integrity
  check and turn off `NODE_OPTIONS` and `--inspect`, so a changed app.asar doesn't start. `runAsNode`
  stays on because SSH's password helper (`sysssh.js`) runs as Node.

## Tests

```
npm run build
node scripts/test-licences.mjs     # the licence texts of LinkCore and of the parts inside it
node tests/run-all.mjs            # the screens, in Chromium (Playwright)
node scripts/test-nettools.cjs    # ping, scans, TFTP, WiFi parsing
node scripts/test-snmp.cjs        # SNMP v1/v2c/v3, walks, sets, traps (and against Net-SNMP when it is installed)
node scripts/test-terminal.cjs    # SSH, jump host, old SSH methods, key files, SSH agent
node scripts/test-tunnels.cjs     # tunnels: -L, -R and SOCKS (-D)
node scripts/test-sftp.cjs        # the SFTP file browser
node scripts/test-recording.cjs   # session recordings: secrets taken out, encryption, the audit log link
node scripts/test-fips.cjs         # FIPS mode, at every place that connects
node scripts/test-team.mjs         # the team folder: its merge and its encrypted files
node scripts/test-rdp.mjs          # Remote Desktop, against FreeRDP's server (apt install xvfb xterm freerdp3-shadow-x11)
node scripts/test-mosh.cjs        # Mosh, against the real mosh-server (apt install mosh), over a link that loses packets
node scripts/test-firmware.mjs    # the guided firmware upgrade against a pretend Catalyst stack
node scripts/test-device-apis.cjs  # NETCONF, RESTCONF and gNMI (stand-in devices)
node scripts/test-office.cjs         # the office server: rights, customers kept apart, collector, company sign-in (stand-ins)
node --import ./scripts/_ts-resolve.mjs scripts/test-offline.mjs  # Batfish, the config after a change, virtual lab files
node scripts/test-links-out.cjs   # company vaults, tickets and writing back to NetBox (stand-in servers)
node scripts/test-stig.mjs        # the DISA STIG pack, the evidence mappings and the audit report
node scripts/test-vuln.cjs        # known holes and support dates: versions, features, and the lists (stand-in servers)
node scripts/test-lock.cjs        # Encrypt saved data: the keychain, the recovery code, and never saving over locked data
node scripts/test-audit.cjs       # the audit log and its hash chain
node scripts/test-license.cjs     # the trial, licence keys, the back-end guard and online activation
node scripts/test-xmodem.mjs       # Xmodem, Xmodem-1K and Ymodem send and receive, and the hex view
node scripts/test-kermit.mjs       # Kermit, against C-Kermit and G-Kermit (apt install ckermit gkermit)
node scripts/test-links.cjs        # ssh://, telnet:// and sftp:// links
node scripts/test-services.cjs    # DHCP, DNS, SNTP (as administrator / root: ports 53 and 67)
```

## Layout

- `src/` — the screens (React). `src/netconfig/` is LinkCore itself; `src/lib/store.ts` keeps the records on this
  computer; `src/lib/files.ts` saves files with the computer's own Save dialog. Inside `src/netconfig/`:
  - `NetConfig.tsx` — the window: menu, tabs, the box at the top and the status bar. `shared.tsx` holds what several
    screens use (records, sessions, the pop-up window), and `theme.ts` the colours and the button and box styles.
  - `screens/` — one file per screen: a session tab, Devices, Config backups, Vault, Settings & Help (`SettingsPage.tsx`),
    the session window, Set up with AI (`AiConfig.tsx`: jobs in `AiHelper.tsx`, the Setup guide in `Guide.tsx`), Run on many and the others.
  - `tools/` — one file per tool in Tools: the Tools page (`Hub.tsx`), IP Scanner, Subnet tools, IP plan, Tunneling,
    the servers, the references, Wi-Fi and LAN with the Floor heatmap, and the SNMP tools (`Snmp.tsx`, with the MIB
    tree and MIB file reader in `mib.ts`, and the switch-port map in `PortMap.tsx`).
- `electron/` — the desktop app: the window, the data file and its backups (`main.js`), what the screens may use
  (`preload.js`), SSH and Telnet (`terminal.js`), tunnels (`tunnels.js`), the SFTP browser (`sftp.js`), the network tools (`nettools.js`), the SNMP engine (`snmp.js`) and automatic updates (`updater.js`).
- `build/` — the app icon (`icon.svg`, drawn into `icon.png`) and the Mac signing entitlements.
- `server/speedtest-worker.js` — an optional test server for the Wi-Fi and LAN test, free on your own Cloudflare
  account (Workers, free plan). The test also works without it.
- `public/netconfig/oui.json` — the IEEE MAC vendor list (from the BSD-2 oui-data package, see `oui-LICENSE.txt`).

## History

LinkCore was part of Talio Secure Office (repositories Talio-Enterprise-Suite and Talio-Secure-Office-APP). Its
history was brought here with it: each earlier commit is marked "Imported from …" with the repository and commit it
came from, and holds only LinkCore's own files.

## Licence

LinkCore is not open source: all rights reserved, see `LICENSE`. Copies published earlier with the MIT License stay
under it. `EULA.md` is the draft of the agreement for customers; it is not in force yet.

The open-source parts inside LinkCore keep their own licences. Each build collects their texts in
`dist/THIRD-PARTY-NOTICES.txt` (`scripts/notices.mjs`), shown in Settings & Help › About.
