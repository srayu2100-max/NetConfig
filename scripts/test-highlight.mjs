// Checks the terminal colours (src/netconfig/highlight.ts): node scripts/test-highlight.mjs
import * as H from "../src/netconfig/highlight.ts";
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
// Which colour each word got: "word" -> the text colour (r;g;b) or the background after "bg".
const tags = (s) => { const out = {}; const re = /\x1b\[([0-9;]+)m([^\x1b]+)\x1b\[[0-9;]+m/g; let m; while ((m = re.exec(s))) { const c = m[1];
  const fg = /38;2;(\d+;\d+;\d+)/.exec(c), bg = /48;2;(\d+;\d+;\d+)/.exec(c); out[m[2]] = (fg ? fg[1] : "") + (bg ? " bg" + bg[1] : ""); } return out; };
const kind = (k) => { const b = H.BUILTIN.find((x) => x.k === k).style, rgb = (h) => { const v = parseInt(h.slice(1), 16); return `${v >> 16};${(v >> 8) & 255};${v & 255}`; }; return rgb(b.fg) + (b.bg ? " bg" + rgb(b.bg) : ""); };
const h = H.makeHighlighter({});
let t = tags(h("Gi1/0/3 is down, line protocol is down (err-disabled) on Vlan20 10.1.1.1/24 up"));
ok(t["down"] === kind("error") && t["err-disabled"] === kind("error") && t["up"] === kind("ok"), "on by default: errors in red, good states in green");
ok(t["10.1.1.1/24"] === kind("ip") && t["Gi1/0/3"] === kind("iface") && t["Vlan20"] === kind("vlan"), "IPv4 with its mask, interfaces and VLANs each have their own colour");
t = tags(h("peer fe80::1 and 2001:db8:0:0:0:0:0:1 at 12:30:45, mac 001a.2b3c.4d5e 00:1A:2B:3C:4D:5E"));
ok(t["fe80::1"] === kind("ip6") && t["2001:db8:0:0:0:0:0:1"] === kind("ip6") && !t["12:30:45"], "IPv6 addresses are coloured; a time of day is not");
ok(t["001a.2b3c.4d5e"] === kind("mac") && t["00:1A:2B:3C:4D:5E"] === kind("mac"), "MAC addresses in Cisco and colon form");
t = tags(h("%SYS-2-MALLOCFAIL: x\r\n%LINK-3-UPDOWN: y\r\n%SPANTREE-4-BLOCK: z\r\nWarning: 12 CRC"));
ok(t["%SYS-2-MALLOCFAIL"] === kind("critical") && t["%LINK-3-UPDOWN"] === kind("error") && t["%SPANTREE-4-BLOCK"] === kind("warn") && t["Warning"] === kind("warn") && t["CRC"] === kind("warn"), "syslog severity picks the colour: 0-2 critical, 3 error, 4 warning");
const dev = "\x1b[32mgreen\x1b[0m down \x1b[2J\x1b]0;title\x07";
ok(h(dev).includes("\x1b[32mgreen\x1b[0m") && h(dev).includes("\x1b[2J") && h(dev).includes("\x1b]0;title\x07"), "the device's own escape sequences are left exactly as they are");
ok(H.makeHighlighter({ on: false })("down 10.0.0.1") === "down 10.0.0.1", "built-in colours can be turned off");
t = tags(H.makeHighlighter({ off: { ip: true } })("down 10.0.0.1")); ok(!t["10.0.0.1"] && t["down"], "one built-in kind can be turned off alone");
// Your own rules.
const rules = [H.newRule({ pattern: "core-sw1", fg: "#ff00ff", word: true }), H.newRule({ pattern: String.raw`BGP.*Down`, regex: true, word: false, fg: "#ffffff", bg: "#9a3412", line: true })];
const mine = H.makeHighlighter({ rules });
t = tags(mine("core-sw1 is down; xcore-sw1y"));
ok(t["core-sw1"] === "255;0;255" && Object.keys(t).filter((k) => k.includes("core")).length === 1, "a word rule colours the whole word only, and wins over the built-in colours");
const line = mine("BGP 10.0.0.2 Down\r\nnext line");
ok(/48;2;154;52;18m BGP|48;2;154;52;18mBGP/.test(line) && !/next line\x1b/.test(line) && /48;2;154;52;18m[^\x1b]*Down|Down/.test(line), "a whole-line rule colours its line, not the next one");
t = tags(line); ok(t["10.0.0.2"] && t["10.0.0.2"].includes("bg154;52;18"), "words inside a coloured line keep their colour on the line's background");
ok(tags(H.makeHighlighter({ rules: [H.newRule({ pattern: "Admin", caseSensitive: true, word: false })] })("admin Admin"))["Admin"] && !tags(H.makeHighlighter({ rules: [H.newRule({ pattern: "Admin", caseSensitive: true, word: false })], on: false })("admin"))["admin"], "match case is honoured");
ok(tags(H.makeHighlighter({ adhoc: "Gi1/0/24", rules })("uplink Gi1/0/24 core-sw1"))["Gi1/0/24"].includes("bg250;204;21"), "the ad hoc word is marked in yellow, over the built-in colours");
ok(!(H.compile({ pattern: "(", regex: true }) instanceof RegExp) && !(H.compile({ pattern: "a*", regex: true }) instanceof RegExp) && H.compile({ pattern: "a.b" }).test("a.b") && !H.compile({ pattern: "a.b" }).test("axb"), "a broken or empty-matching pattern is refused; a plain word is taken literally");
ok(H.makeHighlighter({ rules: [{ ...H.newRule({ pattern: "(" , regex: true }) }] })("x") === "x", "a broken rule is skipped, not thrown");
// Which set a session uses.
const cfg = { hlSets: [{ id: "a", name: "A", rules: [rules[0]] }, { id: "b", name: "B", rules: [] }], hlDefault: "a" };
ok(H.rulesFor(cfg, {}).length === 1 && H.rulesFor(cfg, { hlSet: "b" }).length === 0 && H.rulesFor(cfg, { hlSet: "none" }).length === 0 && H.rulesFor({}, {}).length === 0, "sessions use the default set unless they choose another, or none");
ok(H.PRESETS.every((p, i) => H.presetSet(i).rules.every((r) => H.compile(r) instanceof RegExp)), "every ready-made set's patterns compile");
// Speed: a screenful of show output colours quickly.
const big = "Gi1/0/1  connected 10 a-full a-1000 10.0.0.1 001a.2b3c.4d5e\r\n".repeat(2000), t0 = performance.now(); mine(big); const ms = performance.now() - t0;
ok(ms < 400, `2,000 lines of output colour in ${Math.round(ms)} ms`);
console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
