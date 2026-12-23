// TLS grade in Certificate check (owner, 20 Dec 2026, market report item 18: "protocols, ciphers, forward secrecy, HSTS,
// OCSP stapling, chain gaps, CT"). The desktop app tries each protocol and cipher suite (electron/diag.js) and grades
// the server with SSL Labs' published rules as of March 2025, so the letter matches what people see on ssllabs.com.
import { useEffect, useState } from "react";
import { RefreshCw, CircleCheck, CircleX, TriangleAlert, Info } from "lucide-react";
import { desktop } from "../../lib/desktop";

const muted = { color: "#8a919b" }, panel = "nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] p-4";
export const gradeColor = (g: string) => g === "A+" || g === "A" ? "#34D399" : g === "A-" ? "#86EFAC" : g === "B" ? "#FBBF24" : g === "C" ? "#FB923C" : "#F87171";
const PROTO = [["TLSv1", "TLS 1.0", false], ["TLSv1.1", "TLS 1.1", false], ["TLSv1.2", "TLS 1.2", true], ["TLSv1.3", "TLS 1.3", true]] as const;
const tag = (c: string) => { const fs = /^(ECDHE|DHE|EDH)-|^TLS_/.test(c), aead = /GCM|CHACHA20|CCM|^TLS_/.test(c), weak = /RC4|DES-CBC3|3DES|NULL|EXP|anon|MD5/i.test(c);
  return weak ? ["Insecure", "#F87171"] : !fs ? ["No forward secrecy", "#FBBF24"] : !aead ? ["Weak (CBC)", "#FDE68A"] : ["Strong", "#34D399"]; };
const Yes = ({ ok, warn = false, children }) => <div className="flex items-start gap-2">{ok ? <CircleCheck className="w-4 h-4 mt-0.5 flex-none" style={{ color: "#34D399" }} /> : warn ? <TriangleAlert className="w-4 h-4 mt-0.5 flex-none" style={{ color: "#FBBF24" }} /> : <CircleX className="w-4 h-4 mt-0.5 flex-none" style={{ color: "#F87171" }} />}<span>{children}</span></div>;

export function TlsGrade({ host, run = 0 }: { host: string; run?: number }) {
  const D = desktop(), [r, setR] = useState<any>(null), [busy, setBusy] = useState(false), [step, setStep] = useState("");
  const go = async () => { if (!D || !D.diag || !host.trim() || busy) return; setBusy(true); setR(null); setStep("Connecting…");
    try { setR(await D.diag.tlsGrade({ host: host.trim() }, (e) => e && e.text && setStep(e.text))); } catch (e) { setR({ ok: false, message: e.message }); } setBusy(false); setStep(""); };
  useEffect(() => { if (run) go(); }, [run]);
  if (!D || !D.diag) return null;
  return <div className="space-y-3" id="ncfTlsGrade">
    <div className="flex items-center gap-2"><h3 className="m-0 text-[14px] font-semibold text-slate-100">TLS grade</h3><span style={muted}>protocols, cipher suites, HSTS, OCSP stapling and the chain, graded like SSL Labs</span><span className="flex-1" />
      <button type="button" id="ncfTlsGo" disabled={busy || !host.trim()} onClick={go} className="nc2-btn h-8 px-3 rounded-md inline-flex items-center gap-1.5 text-[12px]"><RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />{r ? "Grade again" : "Grade TLS"}</button></div>
    {busy && <div className={panel} style={muted}>{step} This takes 10 to 30 seconds: each cipher suite is tried on its own.</div>}
    {r && !r.ok && <div className={panel} style={{ color: "#F87171" }}>{r.message}</div>}
    {r && r.ok && <>
      <div className={`${panel} flex flex-wrap items-center gap-5`}>
        <div id="ncfTlsLetter" className="grid place-items-center w-24 h-24 rounded-2xl text-[40px] font-black flex-none" style={{ background: gradeColor(r.grade) + "22", color: gradeColor(r.grade), boxShadow: `inset 0 0 0 2px ${gradeColor(r.grade)}66` }}>{r.grade}</div>
        <div className="flex-1 min-w-[260px] space-y-1.5"><div className="text-[15px] font-semibold text-slate-100">{r.grade === "A+" ? "Excellent: nothing to fix." : r.grade === "T" ? "Not trusted: browsers show a warning." : r.grade === "M" ? "The certificate is for another name." : `Why not A+`}</div>
          {r.caps.map((c, i) => <div key={i} className="flex gap-2" data-cap={c.to}><span className="mono font-bold w-8 flex-none" style={{ color: gradeColor(c.to) }}>{c.to}</span><span>{c.why}</span></div>)}
          {r.warnings.map((w, i) => <div key={`w${i}`} className="flex gap-2" style={{ color: "#fde68a" }}><Info className="w-4 h-4 mt-0.5 flex-none" /><span>{w}</span></div>)}</div></div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className={`${panel} space-y-2`}><h4 className="m-0 text-[13px] font-semibold text-slate-100">Protocols</h4>
          {PROTO.map(([k, l, good]) => <div key={k} className="flex items-center justify-between" data-proto={k}><span>{l}</span>
            <span className="px-2 py-0.5 rounded text-[11px] font-semibold" style={r.protocols[k] ? { background: good ? "#064e3b" : "#7f1d1d", color: good ? "#6ee7b7" : "#fecaca" } : { background: "#23272c", color: good && k === "TLSv1.3" ? "#fde68a" : "#94a3b8" }}>{r.protocols[k] ? (good ? "Yes" : "Yes: turn it off") : (k === "TLSv1.3" ? "No: turn it on" : "No")}{r.localLimits && r.localLimits.includes(k) ? " (not testable here)" : ""}</span></div>)}
          <h4 className="m-0 pt-2 text-[13px] font-semibold text-slate-100">Server</h4>
          <Yes ok={!!(r.hsts && r.hsts.on)} warn={!!(r.hsts && r.hsts.on && r.hsts.maxAge < 15552000)}>HSTS {r.hsts && r.hsts.on ? <span className="mono" style={muted}>max-age {Math.round(r.hsts.maxAge / 86400)} days{r.hsts.sub ? ", includeSubDomains" : ""}{r.hsts.preload ? ", preload" : ""}</span> : <span style={muted}>not sent{r.hsts && r.hsts.redirect ? ` (the page redirects to ${r.hsts.redirect})` : ""}</span>}</Yes>
          <Yes ok={r.ocspStapled} warn={!r.ocspStapled && !r.mustStaple}>OCSP stapling {r.ocspStapled ? "on" : r.mustStaple ? "off, but the certificate demands it (must-staple)" : "off"}</Yes>
          <Yes ok={r.ct} warn={!r.ct}>Certificate Transparency {r.ct ? "(SCTs in the certificate)" : "not found in the certificate"}</Yes>
          <Yes ok={!r.chainIncomplete && !r.selfSigned && !r.untrusted}>{r.chainIncomplete ? "The chain is incomplete: the intermediate certificate is missing" : r.selfSigned ? "Self-signed certificate" : r.untrusted ? `Not trusted: ${r.why}` : `Chain complete (${r.chain.length} certificate${r.chain.length === 1 ? "" : "s"})`}</Yes>
          <Yes ok={!r.mismatch}>{r.mismatch ? `The certificate doesn't cover ${r.host}` : "The name matches"}</Yes>
          <Yes ok={!(r.keyType === "RSA" && r.keyBits < 2048)}>Key {r.keyType} {r.keyBits ? `${r.keyBits}-bit` : ""}{r.curve ? ` (${r.curve})` : ""}</Yes></div>
        <div className={`${panel} space-y-2`}><h4 className="m-0 text-[13px] font-semibold text-slate-100">Cipher suites accepted ({r.ciphers.length})</h4>
          <div className="max-h-[320px] overflow-y-auto space-y-1" id="ncfTlsCiphers">{r.ciphers.map((c) => { const [t, col] = tag(c); return <div key={c} className="flex items-center justify-between gap-2"><span className="mono text-[12px]">{c}</span><span className="text-[11px] px-1.5 rounded" style={{ color: col, background: col + "1f" }}>{t}</span></div>; })}
            {!r.ciphers.length && <span style={muted}>None could be read.</span>}</div>
          {r.notTested && r.notTested.length > 0 && <p className="m-0 text-[11px]" style={muted}>Not tried (this computer's TLS library doesn't have them): {r.notTested.join(", ")}.</p>}
          <p className="m-0 text-[11px]" style={muted}>Used now: {r.protocol} · {r.cipher}{r.ephemeral && r.ephemeral.name ? ` · key exchange ${r.ephemeral.name} ${r.ephemeral.size || ""}` : ""}</p></div></div>
    </>}
  </div>;
}
