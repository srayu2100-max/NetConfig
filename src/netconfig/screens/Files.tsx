import { useEffect, useRef, useState } from "react";
import { desktop } from "../../lib/desktop";
import { Folder, X } from "lucide-react";
import { P } from "../shared";

export function Files({ name, open, onClose, setNote }) {
  const F = desktop().sftp, [id, setId] = useState(null), [dir, setDir] = useState(""), [items, setItems] = useState([]), [err, setErr] = useState(""), [busy, setBusy] = useState("Connecting…"), [prog, setProg] = useState(null), [sel, setSel] = useState(null);
  const idR = useRef(null);
  const go = async (to, fid = idR.current) => { setErr(""); setBusy("Reading…"); const r = await F.list(fid, to); setBusy("");
    if (!r.ok) return setErr(r.message); setDir(r.path); setItems(r.items); setSel(null); };
  useEffect(() => { let gone = false; (async () => { const r = await open(); if (gone) { if (r.ok) F.close(r.id); return; } if (!r.ok) { setBusy(""); return setErr(r.message || "SFTP couldn't open."); }
      idR.current = r.id; setId(r.id); go(r.home, r.id); })();
    const off = F.onEvent((ev) => { if (ev.id !== idR.current) return; if (ev.kind === "progress") setProg(ev); if (ev.kind === "end") { setErr(`The file connection ended: ${ev.message}`); setId(null); } });
    return () => { gone = true; off(); if (idR.current) F.close(idR.current); }; }, []);
  const join = (a, b) => (a.endsWith("/") ? a : a + "/") + b, up = () => go(dir.replace(/\/[^/]+\/?$/, "") || "/");
  const act = async (label, f) => { setErr(""); setBusy(label); try { const r = await f(); if (r && !r.ok && !r.cancelled) setErr(r.message); return r; } finally { setBusy(""); setProg(null); } };
  const download = (it) => act(`Downloading ${it.name}…`, async () => { const r = await F.download(id, join(dir, it.name)); if (r.ok) setNote(`${it.name} is saved: ${r.saved}`); return r; });
  const upload = () => act("Uploading…", async () => { const r = await F.upload(id, dir); if (r.ok) { setNote(`${r.sent.length} file${r.sent.length === 1 ? "" : "s"} sent to ${dir}.`); go(dir); } return r; });
  const [ask, setAsk] = useState(null), mkdir = () => setAsk({ kind: "mkdir", v: "" });
  const doAsk = async () => { const a = ask; setAsk(null); const v = String(a.v || "").trim(); if (!v || /[/\\]/.test(v)) return setErr("Type a name without / or \\.");
    if (a.kind === "mkdir") { const r = await act("Making the folder…", () => F.mkdir(id, join(dir, v))); if (r && r.ok) go(dir); }
    if (a.kind === "rename") { const r = await act("Renaming…", () => F.rename(id, join(dir, a.it.name), join(dir, v))); if (r && r.ok) go(dir); } };
  const remove = async (it) => { if (!window.confirm || !window.confirm(`Delete ${it.name} on the device?`)) return; const r = await act("Deleting…", () => F.remove(id, join(dir, it.name), it.dir)); if (r && r.ok) go(dir); };
  const size = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n > 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;
  return <div id="ncfFiles" className="w-80 shrink-0 flex flex-col text-[11px]" style={{ background: P.panel, borderLeft: `1px solid ${P.line}` }}>
    <div className="flex items-center gap-1 px-2 py-1" style={{ borderBottom: `1px solid ${P.line}` }}><Folder className="w-3.5 h-3.5 text-blue-400" /><b className="truncate">Files on {name}</b>
      <button type="button" aria-label="Close files" onClick={onClose} className="ml-auto text-slate-400 hover:text-white"><X className="w-3 h-3" /></button></div>
    <div className="flex items-center gap-1 px-2 py-1"><button type="button" aria-label="Up one folder" disabled={!id || dir === "/"} onClick={up} className="px-1.5 rounded bg-slate-700 disabled:opacity-40">↑</button>
      <input aria-label="Folder on the device" className="nc2-in rounded px-1.5 py-0.5 flex-1 min-w-0" value={dir} onChange={(e) => setDir(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") go(dir); }} />
      <button type="button" aria-label="Refresh" disabled={!id} onClick={() => go(dir)} className="px-1.5 rounded bg-slate-700 disabled:opacity-40">⟳</button></div>
    <div className="flex flex-wrap gap-1 px-2 pb-1"><button type="button" data-upload disabled={!id || !!busy} onClick={upload} className="px-2 py-0.5 rounded bg-blue-600 text-white disabled:opacity-40">Upload</button>
      <button type="button" data-mkdir disabled={!id || !!busy} onClick={mkdir} className="px-2 py-0.5 rounded bg-slate-700 disabled:opacity-40">New folder</button>
      <button type="button" data-download disabled={!sel || sel.dir || !!busy} onClick={() => download(sel)} className="px-2 py-0.5 rounded bg-slate-700 disabled:opacity-40">Download</button>
      <button type="button" data-rename disabled={!sel || !!busy} onClick={() => setAsk({ kind: "rename", it: sel, v: sel.name })} className="px-2 py-0.5 rounded bg-slate-700 disabled:opacity-40">Rename</button>
      <button type="button" data-delete disabled={!sel || !!busy} onClick={() => remove(sel)} className="px-2 py-0.5 rounded bg-slate-700 text-red-300 disabled:opacity-40">Delete</button></div>
    {ask && <div className="flex gap-1 px-2 pb-1"><input autoFocus aria-label={ask.kind === "mkdir" ? "New folder name" : "New name"} className="nc2-in rounded px-1.5 py-0.5 flex-1" value={ask.v} onChange={(e) => setAsk({ ...ask, v: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") doAsk(); if (e.key === "Escape") setAsk(null); }} />
      <button type="button" data-askok onClick={doAsk} className="px-2 rounded bg-blue-600 text-white">OK</button></div>}
    {(busy || prog) && <div className="px-2 pb-1 text-amber-300">{prog && prog.total ? `${prog.name}: ${Math.round(100 * prog.got / prog.total)}% of ${size(prog.total)}` : busy}</div>}
    {err && <div role="alert" className="px-2 pb-1 font-semibold text-red-400">{err}</div>}
    <div className="flex-1 overflow-y-auto"><table className="w-full"><tbody>{items.map(it => <tr key={it.name} data-file={it.name} onClick={() => setSel(it)} onDoubleClick={() => it.dir ? go(join(dir, it.name)) : download(it)}
      className={`cursor-pointer ${sel && sel.name === it.name ? "bg-blue-900/60" : "hover:bg-slate-700/50"}`}><td className="px-2 py-0.5 truncate max-w-[11rem]">{it.dir ? "📁 " : ""}{it.name}</td><td className="px-2 text-right text-slate-400 whitespace-nowrap">{it.dir ? "" : size(it.size)}</td></tr>)}</tbody></table>
      {id && !items.length && !busy && !err && <p className="px-2 py-2 text-slate-500">This folder is empty.</p>}</div>
    <p className="px-2 py-1 text-slate-500" style={{ borderTop: `1px solid ${P.line}` }}>Double-click a folder to open it, or a file to download it.</p></div>;
}
