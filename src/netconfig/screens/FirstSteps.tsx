// First steps on Home (owner, 24 Dec 2026: a new user could not tell how a device gets into Config backups): add a
// device, connect to it, save its settings, protect the passwords. Each ticks itself from what is really saved, only the
// next one has the green button, and the box goes away when all four are done or it is hidden.
import { useState } from "react";
import { Check } from "lucide-react";
import { P, btn, pri } from "../theme";

const HIDE = "netconfig.firstStepsHidden";
export function FirstSteps({ devices, configs, connected, vault, onAdd, onConnect, onBackup, onVault }) {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(HIDE) === "1"; } catch (e) { return false; } });
  const steps: [string, string, string, boolean, () => void][] = [
    ["add", "Add your first device", "A switch, router, firewall or access point. You need its IP address.", devices.length > 0, onAdd],
    ["connect", "Connect to it", "Sign in with the device's own user name and password.", connected || configs.length > 0, onConnect],
    ["backup", "Save a copy of its settings", "If a change breaks something later, you can go back to this copy.", configs.length > 0, onBackup],
    ["vault", "Protect your passwords", "Choose one master password. NetConfig then keeps the device passwords encrypted.", !!vault, onVault]];
  const label = { add: "Add device", connect: "Connect", backup: "Back up", vault: "Set a master password" };
  const next = steps.findIndex(s => !s[3]), done = steps.filter(s => s[3]).length;
  if (hidden || next < 0 || vault === undefined) return null;
  return <section id="ncfFirst" aria-label="First steps" className="rounded-2xl border p-5" style={{ background: P.panel, borderColor: "#2fb36d55" }}>
    <div className="flex items-center gap-3 mb-3"><h2 className="m-0 text-[16px] font-bold text-white">First steps</h2><span className="text-[12px]" style={{ color: P.muted }}>{`${done} of 4 done`}</span><span className="flex-1" />
      <button type="button" id="ncfFirstHide" className="text-[12px] underline" style={{ color: P.muted }} onClick={() => { setHidden(true); try { localStorage.setItem(HIDE, "1"); } catch (e) {} }}>Hide</button></div>
    <ol className="m-0 p-0 list-none">{steps.map(([k, t, d, ok, go], i) => <li key={k} data-first={k} data-done={ok} className="flex items-center gap-3.5 py-2.5 border-t" style={{ borderColor: P.line }}>
      <span className="w-7 h-7 shrink-0 rounded-full grid place-items-center text-[13px] font-bold" style={ok ? { background: P.accent, color: "#08140d" } : { background: "#22262b", color: i === next ? "#fff" : P.muted }}>{ok ? <Check className="w-4 h-4" aria-label="Done" /> : i + 1}</span>
      <div className="flex-1 min-w-0"><div className="text-[14px] font-semibold" style={{ color: ok ? P.muted : "#fff" }}>{t}</div>{!ok && <div className="text-[12.5px]" style={{ color: P.muted }}>{d}</div>}</div>
      {!ok && (i === next || k === "vault") && <button type="button" data-firstgo={k} className={i === next ? pri : btn} onClick={go}>{label[k]}</button>}</li>)}</ol></section>;
}
