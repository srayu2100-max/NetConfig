// Settings › AI › Local MCP server (the market report's Must 5, 21 Dec 2026): turn on the server that lets outside AI
// agents (Claude Code, Claude Desktop, Cursor, VS Code…) read NetConfig's devices, facts, config backups and audit
// log, and propose changes as draft jobs (electron/mcp.js). Off until turned on; this computer only; a token.
import { useEffect, useState } from "react";
import { Copy, RefreshCw, Plug } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { inp } from "../shared";

export function McpSettings() {
  const M = desktop() && desktop().mcp, [st, setSt] = useState<any>(null), [port, setPort] = useState(""), [msg, setMsg] = useState(""), [show, setShow] = useState(false);
  useEffect(() => { if (M) M.status().then((s) => { setSt(s); setPort(String(s.port || "")); }); }, []);
  if (!M) return null;
  const set = async (o) => { const r = await M.set(o); setSt(r); setMsg(r && r.message ? r.message : ""); };
  const copy = (t) => { navigator.clipboard && navigator.clipboard.writeText(t); setMsg("Copied."); };
  return <div className="rounded p-3 border border-slate-700 space-y-2" id="ncfMcp"><b className="flex items-center gap-1.5"><Plug className="w-4 h-4 text-cyan-300" />Local MCP server</b>
    <p className="text-slate-400">Lets AI agents on this computer (Claude Code, Claude Desktop, Cursor, VS Code) read your devices, their facts, config backups and the audit log, and propose changes. A proposed change waits in Change with AI for your dry run and approval: an agent can never send anything to a device. Passwords and keys are hidden, and every call is in the audit log.</p>
    <label className="flex items-center gap-2"><input type="checkbox" id="ncfMcpOn" checked={!!(st && st.on)} onChange={(e) => set({ on: e.target.checked })} /><span>Turn on the MCP server{st && st.on ? (st.running ? ": running" : ": not running") : ""}</span></label>
    <label className="flex items-center gap-2"><span className="text-slate-400">Port</span><input aria-label="MCP port" className={`${inp} !w-24`} value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} onBlur={() => { if (st && port !== String(st.port)) set({ port: Number(port) }); }} /></label>
    {st && st.on && <div className="space-y-1.5">
      <p className="text-slate-400">Address: <code className="mono text-slate-200">{st.url}</code></p>
      <div className="flex flex-wrap gap-1.5"><button type="button" className="nc2-btn h-7 px-2 rounded text-[11px] inline-flex items-center gap-1" onClick={() => copy(st.claudeCode)}><Copy className="w-3 h-3" />Copy the Claude Code command</button>
        <button type="button" className="nc2-btn h-7 px-2 rounded text-[11px] inline-flex items-center gap-1" onClick={() => copy(st.json)}><Copy className="w-3 h-3" />Copy the JSON config</button>
        <button type="button" className="nc2-btn h-7 px-2 rounded text-[11px]" onClick={() => setShow(x => !x)}>{show ? "Hide the token" : "Show the token"}</button>
        <button type="button" id="ncfMcpNewToken" className="nc2-btn h-7 px-2 rounded text-[11px] inline-flex items-center gap-1" onClick={async () => { const r = await M.newToken(); setSt(r); setMsg("A new token is made. Agents set up with the old one must be set up again."); }}><RefreshCw className="w-3 h-3" />New token</button></div>
      {show && <code className="block mono text-[11px] break-all text-amber-200">{st.token}</code>}</div>}
    {msg && <p className="text-amber-300">{msg}</p>}</div>;
}
