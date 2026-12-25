// What Ask AI knows about NetConfig itself (owner, 24 Dec 2026: "AI can ask everything in my app, how to use", "make it
// scan, advise how to use app and feature"). GUIDE is the one list of features with their steps: the AI answers from it
// and from the tool list (tools/Hub.tsx), the search answers from it when no AI is set up, and Scan takes its how-to from
// it. Each entry has the place it opens; NetConfig.tsx (goTo) knows the places.
import { TOOLS, GROUPS } from "./tools/Hub";
import { getLang } from "../lib/i18n";
import { PH } from "../i18n/phrases";

export type Topic = { go: string; name: string; how: string; words?: string };
const T = (go: string, name: string, how: string, words = ""): Topic => ({ go, name, how, words });
export const GUIDE: Topic[] = [
  T("new", "New session", "Press New session at the top right, choose SSH, Telnet, SFTP, FTP, RDP, VNC or a console cable, type the device's address and user name, then Save. Press Connect to open it.", "connect ssh telnet switch router login add remote desktop"),
  T("serial", "Console cable", "Plug the USB console cable into this computer and the switch. On Home press Open the console, choose the port and the speed (9600 for most switches), then Connect.", "serial usb com port baud new switch reset"),
  T("terminal", "Terminal on this computer", "On Home press Open the terminal. Ask AI beside it explains what is on the screen and suggests commands; nothing runs until you press Enter.", "shell zsh bash powershell"),
  T("find", "The box at the top", "Press Ctrl+K and type an address (admin@10.0.0.1), a command (ping 10.0.0.1, subnet 10.0.0.0/22) or the name of a tool or session, then press Enter.", "search quick find ctrl k"),
  T("import", "Import sessions", "Open Import sessions, choose the file from PuTTY, MobaXterm, SecureCRT or a CSV, tick the sessions to bring in, then Import. Passwords are not imported.", "putty mobaxterm securecrt csv move"),
  T("workspaces", "Workspaces", "Choose New workspace, give it a name and colour, and tick its devices. Open all then connects the whole group at once. Save tabs as workspace keeps what is open now.", "group folder open all tabs"),
  T("vault", "Vault (saved passwords)", "Open Vault and set a master password. Add password keeps each device password once; then choose it in a session's settings. They are kept encrypted on this computer only.", "password credential master key totp mfa secure"),
  T("vault", "Company vault (HashiCorp, CyberArk, Azure, 1Password)", "Open Vault and unlock it, then press Connect a company vault. Type its address and sign-in, then add where each device password is kept. NetConfig reads it only when it signs in.", "hashicorp cyberark azure key vault 1password company passwords"),
  T("set:tickets", "Tickets in ServiceNow or Jira", "Open Settings & Help, then Tickets, press Set up and type the address and sign-in. Then Make a ticket shows in Safe change, Security and Known holes. You see the text before it is sent.", "ticket servicenow jira incident change request"),
  T("devices", "Send back to NetBox", "Open Devices and press Send back to NetBox. Type the address and an API token, then Compare. It shows both values; tick what to write. Nothing changes before you press Write.", "netbox nautobot sync write serial version export"),
  T("devices", "Devices", "Open Devices in the menu and press Add device. Type its name and management IP, choose a workspace if you want one, then press Save and connect. Each row then has Connect, Back up and Edit. The IP Scanner can add what it finds, and NetBox and Nautobot can be imported too.", "inventory list netbox add switch"),
  T("backups", "Config backups", "Open Config backups in the menu, press Back up a device and choose it. Press Connect and sign in, then come back and press Back up now. If you can't connect, open By hand and paste the config or choose a file. Back up and check connected devices does all of them at once. Choose two versions to compare them; Roll back to this undoes a change after a dry run.", "backup config version history rollback diff compare restore vulnerability cve"),
  T("backups", "Firmware upgrade", "Open Config backups, then Firmware. Choose the device and the image file. Check and copy causes no outage; Switch over restarts it, so do that in a quiet hour.", "upgrade update ios xe catalyst software image version"),
  T("backups", "Test offline", "Open Config backups, then Test offline. Type the address of your Batfish computer, choose the devices, then check. It reads saved configs only and never reaches a device. Virtual lab files are made there too.", "batfish containerlab simulate check change before lab"),
  T("t:sched", "Scheduled backups and alerts", "Open Config backups, then History, and press Schedule backups (or open Schedules and alerts in Tools). Choose the time and the devices, type their passwords or fill them from the Vault, then Save. NetConfig must be open or kept in the background. Alerts can go to email, Slack, Teams, Telegram, Discord, LINE or ntfy.", "automatic nightly night every day schedule alert notify line telegram"),
  T("ai", "Set up with AI", "Open Set up with AI, choose your device and the job (new switch, VLAN, trunk, Wi-Fi…), fill in the details and press the button. The commands come as numbered steps with Copy and Send to console.", "configure switch vlan commands write config help"),
  T("guide", "Setup guide", "Open Set up with AI and choose Setup guide. Pick your model and follow it from the first cable to the last check.", "first setup beginner step by step model"),
  T("set:ai", "Set up the AI", "Open Settings & Help, then AI. Choose Claude, Gemini or ChatGPT and paste your own API key, or choose a free local model in Ollama. The Local MCP server is on the same page.", "api key claude gemini chatgpt openai ollama mcp"),
  T("sessions", "Broadcast, Snippets, Macros and recording", "Open a connected session first. Broadcast, beside the tabs, types in several sessions at once. Snippets keeps commands to reuse. Rec records what you type as a macro, and Record keeps the whole session to play again.", "same command many sessions snippet macro record split view transfer xmodem"),
  T("sessions", "Agent in a session", "In a connected session open Ask AI and choose Agent. Say the goal; it asks for one command at a time and nothing runs until you press Run.", "agent troubleshoot automatic ai"),
  T("t:bulk", "Run on many", "Connect the devices, open Run on many, write or choose the commands and do the dry run first. Then Run sends them to each device in turn, with checks before and after.", "bulk mass many devices template"),
  T("t:ipam", "IP plan", "Open IP plan, add a VLAN with its subnet, then add addresses. It shows the next free address, and the IP Scanner can add what it finds.", "ipam vlan subnet address free ip"),
  T("t:tftp", "Servers (TFTP, Syslog, DHCP, DNS, SNTP)", "Open Servers in the menu, choose the server, pick the network card and the folder, then Start. TFTP also shows the copy commands for the device.", "firmware upgrade tftp syslog dhcp server upload"),
  T("wifian", "Wi-Fi analyzer", "Open Wi-Fi in the menu to see the networks around you, their channels and signal. The speed test and Floor heatmap are in Tools.", "wifi channel signal wireless"),
  T("set:general", "Language and licence", "Open Settings & Help, then General, to choose English, Lao, Thai, French or Chinese and to enter the licence key.", "language thai lao french chinese license trial key"),
  T("set:terminal", "Terminal settings", "Open Settings & Help, then Terminal, for the text size, the colours, autocomplete and the highlight rules.", "font size colour color theme autocomplete highlight"),
  T("set:security", "FIPS mode and links", "Open Settings & Help, then Security and links, for FIPS mode and to let ssh:// and telnet:// links open in NetConfig.", "fips security ssh link browser"),
  T("set:team", "Team folder", "Open Settings & Help, then Team folder. Choose a shared folder and a passphrase. Sessions, snippets, scripts, devices and the IP plan are shared; passwords never are.", "share team sync colleague"),
  T("set:office", "Office server", "Open Settings & Help, then Office server. Type the server's address, compare the fingerprint, and say yes in the browser. The server backs up configs day and night, and new ones come into Config backups by themselves.", "server always on day night customers roles collector api sso company sign-in"),
  T("set:data", "Back up NetConfig itself, and updates", "Open Settings & Help, then Your data. Back up all data saves everything in one file, and Restore from backup puts it back. Updates are on the same page.", "backup restore export update version move computer data"),
  T("set:data", "Encrypt saved data", "Open Settings & Help, then Your data, and press Encrypt saved data. Write down the recovery code, type its last five characters and press Turn on. Configs and the daily copies are then encrypted.", "encrypt secure lock recovery code keychain protect configs"),
  T("t:problems", "Problem log", "Open the Problem log to see what went wrong and what to try, and to save a report.", "error bug crash not working broken help report"),
];
// Opens as "t:<tool>", or a place of GUIDE.
export const nameOf = (go: string) => { const g = GUIDE.find(x => x.go === go); if (go.startsWith("t:")) { const t = TOOLS.find(x => x[0] === go.slice(2)); if (t) return t[1]; }
  return ({ sessions: "Sessions", find: "the search box", vault: "Vault", serial: "the console", terminal: "a terminal", new: "New session", "set:general": "General settings", "set:data": "Your data", "set:ai": "AI settings" } as Record<string, string>)[go] || (g ? g.name : ""); };

// Without an AI: the entries that share the most words with the question.
const STOP = new Set("a an and are at can do does for from how i in is it me my of on or please show that the this to use using want what where which with you your app netconfig feature".split(" "));
// The screen's language counts too: Thai, Lao and Chinese are written without spaces, so words are found with Intl.Segmenter.
const CODE: Record<string, string> = { la: "lo" };
const wordsOf = (s: string): string[] => { const l = s.toLowerCase(); try { return [...new (Intl as any).Segmenter(CODE[getLang()] || getLang(), { granularity: "word" }).segment(l)].filter((x: any) => x.isWordLike).map((x: any) => x.segment); } catch (e) { return l.split(/[^\p{L}\p{N}]+/u); } };
export function searchGuide(q: string): Topic[] {
  const ws = [...new Set(wordsOf(String(q)).filter(w => (w.length > 1 || w > "\u02ff") && !STOP.has(w)).map(w => w.length > 4 ? w.replace(/(ing|es|s)$/, "") : w))]; if (!ws.length) return [];
  const all = [...GUIDE, ...TOOLS.filter(t => !GUIDE.some(g => g.go === `t:${t[0]}`)).map(t => T(`t:${t[0]}`, t[1], t[2], t[6]))], own: Record<string, string> = PH[getLang()] || {};
  const n = (s: string, points: number) => { const have = [...wordsOf(s), ...(own[s] ? wordsOf(own[s]) : [])]; return ws.reduce((sum, w) => sum + (have.some(x => x.startsWith(w)) ? points : 0), 0); };
  return all.map((t, i) => ({ t, i, n: n(t.name, 3) + n(t.words || "", 2) + n(t.how, 1) })).filter(x => x.n > 1).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 3).map(x => x.t); }

// What Scan reads: only numbers and yes or no, never a name, an address or a password, because the AI may be sent it.
export type Facts = { page: string; sessions: number; telnet: number; devices: number; unbacked: number; vault: boolean; ai: boolean; workspaces: number; vlans: number; schedule: boolean | null; used: string[] };
export type Finding = { ok: boolean; title: string; why: string; go: string };
export function scan(f: Facts): { fix: Finding[]; good: string[]; tryNext: Topic[] } {
  const fix: Finding[] = [], good: string[] = [], n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  const see = (bad: boolean, title: string, why: string, go: string, fine: string) => { if (bad) fix.push({ ok: false, title, why, go }); else if (fine) good.push(fine); };
  see(!f.vault, "Your passwords are not protected yet", "The Vault keeps them encrypted behind one master password.", "vault", "Passwords are in the encrypted Vault");
  see(!f.sessions, "No saved sessions yet", "Save a device once and connect to it with one press.", "new", `${n(f.sessions, "saved session", "saved sessions")}`);
  see(!f.devices, "Your device list is empty", "Backups, Change with AI and the IP plan work from this list.", "devices", `${n(f.devices, "device", "devices")} in the list`);
  if (f.devices) see(f.unbacked > 0, `${n(f.unbacked, "device has", "devices have")} no config backup this week`, "With a backup you can see what changed and roll back.", "backups", "Every device was backed up this week");
  if (f.devices && f.schedule !== null) see(!f.schedule, "Backups don't run by themselves", "A nightly job backs up every device and warns you when a config changes.", "t:sched", "Backups run on a schedule");
  if (f.telnet) fix.push({ ok: false, title: `${n(f.telnet, "session uses", "sessions use")} Telnet`, why: "Telnet sends passwords as plain text. Use SSH if the device supports it.", go: "sessions" });
  see(!f.ai, "The AI is not set up", "With it, you can ask anything in your own words.", "set:ai", "The AI is ready");
  const said = new Set(fix.map(x => x.go)), want = [f.sessions >= 3 && !f.workspaces && "workspaces", f.sessions > 1 && "t:bulk", !f.vlans && "t:ipam", "guide", "t:sched", "wifian", "set:data", "t:tftp"].filter(Boolean) as string[];
  return { fix, good, tryNext: want.filter(g => !said.has(g) && !f.used.includes(g)).slice(0, 3).map(g => GUIDE.find(x => x.go === g)!) }; }

const factsLine = (f: Facts) => `Page open now: ${f.page}. Saved sessions: ${f.sessions} (${f.telnet} with Telnet). Workspaces: ${f.workspaces}. Devices: ${f.devices}, ${f.unbacked} without a config backup this week. Scheduled backups: ${f.schedule === null ? "not known" : f.schedule ? "on" : "off"}. VLANs in the IP plan: ${f.vlans}. Vault: ${f.vault ? "set up" : "not set up"}.`;
const LANG: Record<string, string> = { la: "Lao", th: "Thai", fr: "French", zh: "Chinese" };
export const guidePrompt = (q: string, f: Facts, before: { who: string; text: string }[]) => `You are the help assistant of NetConfig, a macOS app for network engineers. The user asks how to use NetConfig. Many users are new to IT, and many write short or misspelled English.

NetConfig's guide. It is the only truth about what the app has. The code in brackets opens that place.
${GUIDE.map(g => `- [${g.go}] ${g.name}: ${g.how}`).join("\n")}

The tools, on the Tools page:
${GROUPS.map(g => `${g[1]}: ${TOOLS.filter(t => t[3] === g[0]).map(t => `[t:${t[0]}] ${t[1]} (${t[2]})`).join(" ")}`).join("\n")}

What NetConfig is set up with now: ${factsLine(f)}
${before.length ? `\nEarlier in this conversation:\n${before.map(m => `${m.who === "me" ? "User" : "You"}: ${m.text.slice(0, 1200)}`).join("\n")}\n` : ""}
The user asks: ${q}

Answer in ${LANG[getLang()] ? `${LANG[getLang()]}, the language of the app, unless the question is written in another language than that or English` : "the language of the question"}, in Markdown, in plain short sentences. Lead with the answer. Give the steps as a numbered list, at most 6, with the exact button and page names from the guide in bold, in English as they are written there. If the guide doesn't cover it, say that NetConfig may not have it and name the nearest feature; never invent a button, a setting or a feature. If it is a question about a network and not the app, answer it briefly and name the NetConfig tool that helps.
Last, on a line of its own, name up to 2 places to open, by their codes, like this:
OPEN: t:ipscan, devices`;
// The answer's text without its OPEN line, and the places in it that exist.
export function splitOpen(t: string): { text: string; go: string[] } {
  const m = String(t || "").match(/^\W*OPEN\W*:\W*(.*)$/im), go = m ? m[1].split(/[\s,]+/).map(x => x.replace(/[`*[\].]/g, "")).filter(x => nameOf(x)) : [];
  return { text: String(t || "").replace(/^\W*OPEN\b.*$/im, "").trim(), go: [...new Set(go)].slice(0, 2) }; }
// The places opened so far, on this computer, so Scan suggests what hasn't been tried.
const USED = "netconfig.used";
export const used = (): string[] => { try { const v = JSON.parse(localStorage.getItem(USED) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
export const markUsed = (go: string) => { const u = used(); if (!u.includes(go)) try { localStorage.setItem(USED, JSON.stringify([...u, go])); } catch (e) {} };
