// NetConfig desktop app: the records are loaded from this computer first, then NetConfig is drawn.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { loadStore } from "./lib/store";
import { onBump } from "./lib/live";
import { NetConfig } from "./netconfig/NetConfig";
import { jsPDF } from "jspdf";
import { startDomTx } from "./i18n/dom";

// The Wi-Fi reports and the survey PDF (wifiReport.ts, Wifi.tsx) use the PDF maker from window.jspdf.
(window as any).jspdf = { jsPDF };

function App() { const [, tick] = useState(0); useEffect(() => onBump(() => tick(x => x + 1)), []); return <NetConfig />; }

loadStore().then(() => { createRoot(document.getElementById("root")!).render(<App />); startDomTx(); });
