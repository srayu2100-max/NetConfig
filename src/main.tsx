// NetConfig desktop app: the records are loaded from this computer first, then NetConfig is drawn.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { watchPage } from "./lib/trouble";
import { loadStore } from "./lib/store";
import { onBump } from "./lib/live";
import { NetConfig } from "./netconfig/NetConfig";
import { jsPDF } from "jspdf";
import { startDomTx } from "./i18n/dom";
import { Broken } from "./netconfig/screens/Problems";
import { Unlock } from "./netconfig/screens/DataLock";
import { LicenseGate, useLicense } from "./netconfig/screens/License";

// The Wi-Fi reports and the survey PDF (wifiReport.ts, Wifi.tsx) use the PDF maker from window.jspdf.
(window as any).jspdf = { jsPDF };

// Errors of the page, and every click, go to the problem log (electron/trouble.js) from the first moment.
watchPage();

// Settings saved by versions before 1.0 used keys that start "talio.netconfig."; they move to "netconfig." once.
try { for (const k of Object.keys(localStorage)) if (k.startsWith("talio.netconfig.")) { const nk = k.slice(6); if (localStorage.getItem(nk) === null) localStorage.setItem(nk, localStorage.getItem(k) || ""); localStorage.removeItem(k); } } catch (e) {}

// The licence (lib/license.ts): on the first start it asks for the licensee and starts the 39-day trial; once the
// trial has ended only a Talio Enterprise licence key opens NetConfig.
function App() { const [, tick] = useState(0); useEffect(() => onBump(() => tick(x => x + 1)), []); const lic = useLicense(); return <><NetConfig /><LicenseGate st={lic} /></>; }

loadStore().then((state) => { createRoot(document.getElementById("root")!).render(<Broken whole>{state === "locked" ? <Unlock /> : <App />}</Broken>); startDomTx(); });
