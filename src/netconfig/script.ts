// Scripts for sessions (the market report's Should 28, SecureCRT's scripting): JavaScript that types in a session, waits
// for answers and reads them. Each run has a Web Worker of its own, so a script can't freeze the page, can be stopped,
// and can't reach the page, the vault, files or the network: all it has is nc, whose calls are answered here.
// What it sends goes through the session like typing does, so the audit log has it, marked with the script's name.
import { plainText } from "./screens/AskAi";
import { S } from "../lib/live";

export const SCRIPTS = "netconfig/d/scripts";
export type Run = { id: number; name: string; key: string; session: string; state: "running" | "done" | "stopped" | "failed"; out: string[]; ask: null | { q: string; hide: boolean; answer: (v: string | null) => void }; stop: () => void };
export const RUNS: Run[] = [];
const subs = new Set<() => void>();
export const onRuns = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const tell = () => { for (const f of [...subs]) f(); };

export const EXAMPLE = `// nc is this session. Every call that waits needs "await".
const version = await nc.run("show version");
const m = version.match(/Version ([\\w.()]+)/);
nc.print(nc.name + ": " + (m ? m[1] : "version not found"));
`;
export const HELP: [string, string][] = [["await nc.run(\"show clock\")", "Sends a command, waits for the prompt and gives back the answer. --More-- is handled."],
  ["await nc.send(\"yes\")", "Types a line and Enter, without waiting."], ["await nc.type(\"q\")", "Types without Enter."],
  ["await nc.waitFor(\"[confirm]\", 30)", "Waits for a text or a /pattern/ (seconds), and gives back what came before it."],
  ["await nc.sendPassword()", "Types the session's vault password. The script never sees it."], ["await nc.ask(\"Which VLAN?\")", "Asks you; null when you cancel."],
  ["await nc.sleep(2)", "Waits, in seconds."], ["nc.print(text)", "Writes in the output."], ["await nc.save(\"report.txt\", text)", "Saves a file, with the Save window."], ["nc.name, nc.host", "The session's name and address."]];

// Runs in the worker before the script: the network and storage are taken away, then nc is made.
const PRELUDE = `(()=>{const post=self.postMessage.bind(self);let n=0;const wait=new Map();
for(const k of ["fetch","XMLHttpRequest","WebSocket","EventSource","WebTransport","importScripts","Worker","SharedWorker","indexedDB","caches","BroadcastChannel","RTCPeerConnection","navigator","postMessage","close"])
  for(let o=self;o;o=Object.getPrototypeOf(o))if(Object.prototype.hasOwnProperty.call(o,k))try{delete o[k]}catch(e){}
self.addEventListener("message",e=>{const w=wait.get(e.data.id);if(!w)return;wait.delete(e.data.id);e.data.err?w[1](new Error(e.data.err)):w[0](e.data.v)});
const call=op=>(...a)=>new Promise((y,x)=>{const id=++n;wait.set(id,[y,x]);post({id,op,a})});
const nc={print:(...a)=>post({op:"print",a:[a.map(x=>typeof x==="string"?x:JSON.stringify(x,null,1)).join(" ")]})};
for(const k of ["run","send","type","waitFor","sendPassword","ask","sleep","save"])nc[k]=call(k);
self.__nc=(name,host)=>Object.freeze(Object.assign(nc,{name,host}));self.__end=err=>post({op:"end",a:[err]});})();\n`;

const MORE = /(--\s?More\s?--|---- More ----|<--- More --->)\s*$/i, lastLine = (t: string) => t.slice(t.lastIndexOf("\n") + 1);
// The prompt's fixed part: "SW1(config)#" and "SW1#" are the same device, so the words before ( # > $ % are what counts.
const stem = (l: string) => (l.trim().match(/^[^\s(#>$%]+/) || [""])[0];
const atPrompt = (l: string, st: string) => /[#>$%\]]\s*$/.test(l) && l.length < 200 && (!st || l.trim().startsWith(st));

// api: what a session gives NetConfig (screens/Session.tsx, reg). Answers the run; ended() hears how it went.
export function runScript(sc: { name: string; code: string }, key: string, api: any, ended?: (r: Run) => void): Run {
  let buf = "", wake: null | (() => void) = null; const via = `script ${sc.name}`.slice(0, 40);
  const url = URL.createObjectURL(new Blob([PRELUDE, `(async(nc)=>{\n${sc.code}\n})(self.__nc(${JSON.stringify(api.name)},${JSON.stringify(api.host || "")})).then(()=>self.__end(""),e=>self.__end(String((e&&e.message)||e)));`], { type: "text/javascript" }));
  const w = new Worker(url), un = api.tap((t: string) => { buf = (buf + t).slice(-2e6); if (wake) wake(); });
  const r: Run = { id: Date.now() + Math.random(), name: sc.name, key, session: api.name, state: "running", out: [], ask: null, stop: () => finish("stopped", "Stopped.") };
  const print = (t: string) => { r.out.push(t); if (r.out.length > 5000) r.out.splice(0, 1000); tell(); };
  const finish = (state: Run["state"], why = "") => { if (r.state !== "running") return; r.state = state; w.terminate(); URL.revokeObjectURL(url); un(); if (wake) wake(); const a = r.ask; r.ask = null; if (a) a.answer(null); if (why) r.out.push(why); tell(); ended && ended(r); };
  const need = () => { if (r.state !== "running") throw new Error("Stopped."); if (!api.live()) throw new Error(`${api.name} isn't connected.`); };
  // Looks again whenever text comes (and every 100 ms), until look() answers something or the time is up.
  const until = async <T,>(look: () => T | undefined, secs: number, what: string): Promise<T> => { const t0 = Date.now();
    for (;;) { need(); const v = look(); if (v !== undefined) return v; if (Date.now() - t0 > secs * 1000) throw new Error(`Waited ${secs} s for ${what}. The last line was: ${lastLine(plainText(buf)).trim() || "(nothing)"}`);
      await new Promise<void>((res) => { const k = setTimeout(res, 100); wake = () => { clearTimeout(k); res(); }; }); wake = null; } };
  const secs = (x: any, d: number) => { const n = Number(x); return n > 0 ? Math.min(n, 86400) : d; };
  const OPS: Record<string, (...a: any[]) => Promise<any>> = {
    send: async (t) => { need(); buf = ""; api.type(String(t ?? "") + "\r", via); }, type: async (t) => { need(); buf = ""; api.type(String(t ?? ""), via); },
    run: async (cmd, s) => { need(); const c = String(cmd ?? ""), st = stem(lastLine(plainText(api.log().slice(-2000)))); buf = ""; api.type(c + "\r", via); let len = -1, since = 0;
      const text = await until(() => { const t = plainText(buf), l = lastLine(t);
        if (MORE.test(l)) { buf = buf.replace(/[^\n]*$/, ""); api.type(" ", via); return undefined; }
        if (buf.length !== len) { len = buf.length; since = Date.now(); return undefined; }
        return t.includes("\n") && atPrompt(l, st) && Date.now() - since >= 150 ? t : undefined; }, secs(s, 60), `the prompt after "${c}"`);
      const L = text.replace(/\r/g, "").split("\n"); L.pop(); if (L[0] !== undefined && L[0].includes(c.trim())) L.shift(); return L.join("\n").trim(); },
    waitFor: async (p, s) => { const re = p instanceof RegExp ? new RegExp(p.source, p.flags.replace(/[gy]/g, "")) : null;
      return until(() => { const t = plainText(buf), m = re ? re.exec(t) : null, i = re ? (m ? m.index : -1) : t.indexOf(String(p)); if (i < 0) return undefined; buf = t.slice(i + (m ? m[0].length : String(p).length)); return t.slice(0, i); }, secs(s, 30), re ? String(p) : `"${p}"`); },
    sendPassword: async () => { need(); buf = ""; if (!api.password || !(await api.password(via))) throw new Error(`${api.name} has no vault password, or the vault is locked.`); },
    ask: (q) => new Promise((res) => { r.ask = { q: String(q ?? ""), hide: false, answer: (v) => { r.ask = null; tell(); res(v); } }; tell(); }),
    sleep: (s) => new Promise((res) => setTimeout(res, secs(s, 1) * 1000)),
    save: async (name, text) => S.downloads.save({ filename: String(name || "script.txt").replace(/[\\/:*?"<>|]/g, "_"), data: new Blob([String(text ?? "")], { type: "text/plain" }) }) };
  w.onmessage = async (e) => { const { id, op, a } = e.data || {}; if (r.state !== "running") return;
    if (op === "print") return print(String(a[0])); if (op === "end") return finish(a[0] ? "failed" : "done", a[0] ? `Error: ${a[0]}` : "");
    if (!Object.prototype.hasOwnProperty.call(OPS, op)) return;
    try { const v = await OPS[op](...a); if (r.state === "running") w.postMessage({ id, v }); } catch (x: any) { if (r.state === "running") w.postMessage({ id, err: (x && x.message) || String(x) }); } };
  // A mistake in the script's text: its line, without the lines put before it.
  w.onerror = (e) => { e.preventDefault(); const n = e.lineno - PRELUDE.split("\n").length; finish("failed", `Error${n > 0 ? ` on line ${n}` : ""}: ${String(e.message || "the script couldn't start").replace(/^Uncaught /, "")}`); };
  RUNS.unshift(r); if (RUNS.length > 30) { const i = RUNS.map((x) => x.state).lastIndexOf("done"); if (i > 0) RUNS.splice(i, 1); } tell(); return r;
}

// The recorder: what is typed in a session, written as a script. A password becomes sendPassword(), never its text.
export function recordScript(api: any): () => string {
  const L: string[] = [`// Recorded in ${String(api.name).replace(/\s+/g, " ")}, ${new Date().toLocaleString("en-GB")}`];
  // The command just before a question doesn't end at a prompt, so it is only sent; waiting for one would hang the script.
  const asked = () => { const i = L.length - 1; if (i > 0) L[i] = L[i].replace(/^await nc\.run\(/, "await nc.send("); };
  const un = api.lines(({ text, hidden, prompt }) => { const p = prompt.trim();
    if (hidden) { asked(); L.push(`await nc.waitFor(/${/passphrase/i.test(p) ? "passphrase" : /secret/i.test(p) ? "secret" : "password"}/i);`, "await nc.sendPassword();"); return; }
    if (/[#>$%]$/.test(p) || !p) { if (text.trim()) L.push(`await nc.run(${JSON.stringify(text)});`); return; }
    // A question ("Proceed? [confirm]").
    asked(); L.push(`await nc.waitFor(${JSON.stringify(p.slice(-40))});`, `await nc.send(${JSON.stringify(text)});`); });
  return () => { un(); return L.length > 1 ? L.join("\n") + "\n" : ""; };
}
// Which sessions a button shows for: "" all, "s:<id>" one session, "f:<name>" the sessions in a workspace of that name (inWs: the names of its workspaces, given by NetConfig.tsx).
export const showsFor = (on: string, s: any) => !on || (!!s && (on === `s:${s.id}` || (on.startsWith("f:") && (s.inWs || []).includes(on.slice(2)))));
