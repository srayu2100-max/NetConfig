// The guided firmware upgrade against a pretend Catalyst stack: the readings, both parts, and every way it must stop.
// Run: node scripts/test-firmware.mjs
const F = await import("../src/netconfig/nccm/firmware.ts");
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const NEW = "17.12.04", OLD = "17.09.04", FILE = `cat9k_iosxe.${NEW}.SPA.bin`, SHA = "ab".repeat(64), SIZE = 1_200_000_000;

function sw(o = {}) {
  const d = { v: OLD, free: 5e9, file: false, st: "", timer: false, up: true, boot: "flash:packages.conf;", mode: "INSTALL", priv: 15, model: "C9300-48P", sha: SHA, saved: true, sent: [], n: 2, lose: false, comesBack: true, ...o };
  const ver = () => `Cisco IOS XE Software, Version ${d.v}\nSwitch Ports Model              SW Version        SW Image              Mode   \n------ ----- -----              ----------        ----------            ----   \n` + Array.from({ length: d.n }, (_, i) => `${i ? " " : "*"}    ${i + 1} 65    ${d.model}          ${d.v}          CAT9K_IOSXE           ${d.mode}   `).join("\n");
  const sum = () => `[ Switch 1 2 ] Installed Package(s) Information:\nState (St): I - Inactive, U - Activated & Uncommitted,\n            C - Activated & Committed, D - Deactivated & Uncommitted\nType  St   Filename/Version    \nIMG   ${d.st === "U" ? "D" : "C"}    ${OLD}.0.5557\n${d.st ? `IMG   ${d.st}    ${NEW}.0.4567\n` : ""}Auto abort timer: ${d.timer ? "active on install_activate, time before rollback - 00:58:42" : "inactive"}`;
  const run = async (c, r = {}) => { d.sent.push(c); if (!d.up) return ""; const ask = (t) => { if (!(r.answers || []).some(([re]) => re.test(t))) throw new Error("no answer to: " + t); };
    if (c === "show privilege") return `Current privilege level is ${d.priv}`; if (c === "show version") return ver(); if (c === "show install summary") return sum();
    if (c === "show switch") return `Switch/Stack Mac Address : 00\n                                             H/W   Current\nSwitch#   Role    Mac Address     Priority Version  State \n-------------------------------------------------------------------------------------\n*1       Active   0c75.bd11.4e00     15     V01     Ready                \n 2       Standby  0c75.bd11.4f00     14     V01     ${d.lost ? "Provisioned" : "Ready"}`;
    if (c === "show boot system") return `Switch 1\nCurrent Boot Variables:\nBOOT variable = bootflash:old.bin;\n\nBoot Variables on next reload:\nBOOT variable = ${d.boot}\nManual Boot = no`;
    if (/include bytes free/.test(c)) return `11353194496 bytes total (${d.free} bytes free)`;
    if (c === `dir flash:${FILE}`) return d.file ? `Directory of flash:/${FILE}\n\n434184  -rw-       ${SIZE}  Dec 20 2026 08:11:22 +00:00  ${FILE}\n\n11353194496 bytes total (${d.free} bytes free)` : `%Error opening flash:/${FILE} (No such file or directory)`;
    if (c === "install remove inactive") { ask("Do you want to remove the above files? [y/n]"); d.free += 3e9; return "SUCCESS: install_remove  Thu Dec 24"; }
    if (c.startsWith("copy ")) { ask(`Destination filename [${FILE}]? `); if (d.copyFails) return "%Error opening http://x (Timed out)"; d.file = true; d.free -= SIZE; return `!!!!\n[OK - ${SIZE} bytes]\n${SIZE} bytes copied in 200.1 secs`; }
    if (c.startsWith("verify ")) return `%LINK-3-UPDOWN: Interface Gi1/0/9, changed state to up\n....Done!\nverify /sha512 (flash:${FILE}) = ${d.sha}`;
    if (c.startsWith("install add")) { d.st = "I"; d.free -= SIZE; return "install_add: START\nSUCCESS: install_add  Thu Dec 24"; }
    if (c === "write memory") return "Building configuration...\n[OK]";
    if (c.startsWith("install activate")) { ask("This operation may require a reload of the system. Do you want to proceed? [y/n]"); if (d.refuse) return "FAILED: install_activate exit(1)"; d.v = NEW; d.st = "U"; d.timer = true; d.down = 3; d.up = false; d.hung = !!d.telnet; if (d.lose) d.lost = true; return "SUCCESS: install_activate"; }
    if (c === "install commit") { d.st = "C"; d.timer = false; return "SUCCESS: install_commit"; } if (c === "install abort") { ask("Do you want to proceed? [y/n]"); d.v = OLD; d.st = "I"; d.timer = false; return "SUCCESS: install_abort"; }
    if (c === "show interfaces status") return `Port      Name               Status       Vlan       Duplex  Speed Type\nGi1/0/1   AP-1               connected    10         a-full a-1000 10/100/1000BaseTX\nGi1/0/2                      notconnect   1            auto   auto 10/100/1000BaseTX\nTe2/1/1   uplink one         ${d.lost ? "notconnect  " : "connected   "} trunk        full    10G SFP-10GBase-SR`;
    if (c === "show cdp neighbors") return `Capability Codes: R - Router\n\nDevice ID        Local Intrfce     Holdtme    Capability  Platform  Port ID\nCORE-01.example.com\n                 Ten 2/1/1         162             R S I  C9500-24Y Twe 1/0/1\nAP-1             Gig 1/0/1         140              R T   C9120AXI- Gig 0\n\nTotal cdp entries displayed : 2`;
    if (c === "show lldp neighbors") return "% LLDP is not enabled"; if (c === "show ip route summary") return "Route Source    Networks    Subnets     Replicates  Overhead    Memory (bytes)\nTotal           2           10          0           1248        3744"; return ""; };
  const io = { run, alive: () => d.up || !!d.hung, reconnect: () => { if (d.comesBack && --d.down <= 0) d.up = true; }, sleep: async () => {}, drop: () => { d.hung = false; d.dropped = true; } };
  const steps = [], h = { step: (n, s, t) => steps.push([n, s, t]), backup: async () => d.noBackup || "", stopped: () => !!d.stop }; return { d, io, steps, h }; }
const job = (x = {}) => ({ file: FILE, from: "http://10.99.0.5:8080/", hash: SHA, clean: false, downgrade: false, minutes: 60, ...x });
const pre = async (o, j) => { const s = sw(o); return { ...s, r: await F.prepare(s.io, job(j), s.h) }; }, over = async (o, j) => { const s = sw({ st: "I", file: true, ...o }); return { ...s, r: await F.switchOver(s.io, job(j), s.h) }; };
const did = (s, re) => s.d.sent.some(c => re.test(c)), CHANGES = /^(copy|install|write)/;

ok(!F.checkJob(job()) && F.checkJob(job({ file: "image.bin" })) && F.checkJob(job({ hash: "123" })) && F.checkJob(job({ from: "scp://bob:pw@10.0.0.1/" })) && F.checkJob(job({ from: "http://10.0.0.1/a b" })) && F.checkJob(job({ from: "http://10.0.0.1/x\nreload" })) && F.checkJob(job({ minutes: 5 })), "the form takes only a Cisco file name, a hash and an address without a password");
ok(F.newer("17.12.04", "17.9.4a") === 1 && F.newer("17.09.04a", "17.9.4") === 1 && F.newer("17.09.04", "17.9.4") === 0 && F.parseFile("cat9k_lite_iosxe.17.12.04.SPA.bin").family === "cat9k_lite", "versions are compared as numbers");
let s = await pre();
ok(s.r.ok && did(s, /^copy http:\/\/10\.99\.0\.5:8080\/cat9k_iosxe/) && did(s, /^verify \/sha512/) && did(s, /^install add file/) && !did(s, /activate|commit|write/), "part one copies, checks and unpacks, and doesn't restart anything");
s = await pre({ st: "I", file: true }); ok(s.r.ok && !did(s, CHANGES), "already unpacked: nothing is done again");
s = await pre({ sha: "cd".repeat(64) }); ok(!s.r.ok && /hash is different/.test(s.r.why) && !did(s, /^install/), "a wrong hash stops before unpacking");
s = await pre({ free: 1e9 }); ok(!s.r.ok && /1\.0 GB free/.test(s.r.why) && !did(s, CHANGES), "too little space stops before copying");
s = await pre({ free: 1e9 }, { clean: true }); ok(s.r.ok && did(s, /install remove inactive/), "with the tick, unused software files are removed first");
s = await pre({ free: 1e9, file: true }, { clean: true }); ok(!s.r.ok && !did(s, CHANGES), "the clean-up doesn't run when it would remove the upgrade file");
s = await pre({ copyFails: true }); ok(!s.r.ok && /copy failed/.test(s.r.why), "a failed copy says why");
for (const [o, j, re, m] of [[{ priv: 1 }, {}, /enable mode/, "no enable mode"], [{ mode: "BUNDLE" }, {}, /bundle mode/, "bundle mode"], [{ model: "C9200L-48P-4X" }, {}, /file is for Catalyst 9300/, "a file for another family"], [{ model: "C9407R" }, {}, /isn't covered/, "a chassis"], [{ v: NEW }, {}, /already runs/, "the same version"], [{ v: "17.15.01" }, {}, /older than what runs/, "an older version without the tick"], [{ v: "16.09.05" }, {}, /16\.12 or later/, "software that is too old"], [{ lost: true }, {}, /1 of 2 stack members/, "a stack member that isn't ready"], [{ boot: "flash:cat9k.bin;" }, {}, /packages\.conf/, "a wrong boot setting"], [{ st: "U", timer: true }, {}, /waiting for a decision/, "an upgrade that waits"], [{ noBackup: "No config came back." }, {}, /No config/, "no backup"], [{ stop: true }, {}, /Stopped/, "Stop"]])
  { s = await pre(o, j); ok(!s.r.ok && re.test(s.r.why) && !did(s, CHANGES), `stops before any change: ${m}`); }
s = await over(); ok(s.r.ok && did(s, /^install activate auto-abort-timer 60$/) && s.d.sent.indexOf("write memory") < s.d.sent.findIndex(c => /activate/.test(c)) && did(s, /install commit/) && s.d.v === NEW, "part two saves, activates with the timer, compares and commits");
s = await over({ st: "" }); ok(!s.r.ok && /isn't ready/.test(s.r.why) && !did(s, CHANGES), "part two needs part one");
s = await over({ lose: true }); ok(!s.r.ok && s.r.decide && /not ready/.test(s.r.why) && /Te2\/1\/1/.test(s.r.why) && !did(s, /commit/), "a lost port or stack member isn't committed: the person decides");
ok(!(await F.goBack(s.io)) && s.d.v === OLD, "Go back sends install abort");
s = await over({ comesBack: false }); ok(!s.r.ok && !s.r.decide && /own timer/.test(s.r.why) && /console cable/.test(s.r.why), "a switch that doesn't come back is reported with what to do");
s = await over({ telnet: true }); ok(s.r.ok && s.d.dropped, "a dead connection that still looks open is closed and opened again");
s = await over({ refuse: true }); ok(!s.r.ok && /old software still runs/.test(s.r.why), "a refused activation is reported");
ok(F.cdp(await sw().io.run("show cdp neighbors")).join() === "AP-1 on Gig1/0/1,CORE-01.example.com on Ten2/1/1", "CDP neighbours are read, also with a long name on its own line");

// The session tab as the way in: prompts, questions and --More--.
{ const taps = new Set(); let live = true; const out = (t, ms = 5) => setTimeout(() => taps.forEach(f => f(t)), ms), wrote = [];
  const c = { live: () => live, tap: (f) => { taps.add(f); return () => taps.delete(f); }, raw: (x) => { wrote.push(["raw", x]); out("line 3\r\nSW-1#"); }, write: (x) => { wrote.push(x); if (x === "show a") out("show a\r\nline 1\r\n --More-- "); else if (/^copy/.test(x)) out(`${x}\r\nDestination filename [f]? `); else if (x === "") { out("\r\n!!!!", 50); out("!!\r\n100 bytes copied in 2 secs\r\nSW-1#", 900); } } };
  const io = F.sessionIo(() => c); const a = await io.run("show a"), b = await io.run("copy x flash:f", { done: /bytes copied in/, max: 9000, answers: [[/Destination filename \[[^\]]*\]\?\s*$/i, ""]] });
  ok(/line 1[\s\S]*line 3/.test(a) && !/SW-1#/.test(a) && wrote.some(x => x[0] === "raw") && /100 bytes copied/.test(b) && taps.size === 0, "the session answers --More-- and the copy's question, and waits for the end"); }
console.log(bad ? `${bad} FAILED` : "OK"); process.exit(bad ? 1 : 0);
