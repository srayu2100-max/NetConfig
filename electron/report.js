// The audit report as a PDF (24 Dec 2026). The page builds the report as plain HTML (src/netconfig/nccm/report.ts); here a
// hidden window without scripts, network or preload prints it, so every script (Lao, Thai, Chinese …) comes out right.
const { ipcMain, app, dialog, BrowserWindow } = require("electron");
const fs = require("fs"), path = require("path"), os = require("os");
const MAX = 20 * 1024 * 1024;

async function toPdf(html) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "netconfig-report-")), file = path.join(dir, "report.html");
  const w = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: "report" } });
  try {
    w.webContents.session.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools):/i.test(d.url) }));
    fs.writeFileSync(file, html, { mode: 0o600 }); await w.loadFile(file);
    return await w.webContents.printToPDF({ pageSize: "A4", printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>",
      footerTemplate: '<div style="font:8px Helvetica,Arial;color:#667;width:100%;padding:0 14mm;text-align:right">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>', margins: { top: 0.55, bottom: 0.65, left: 0.55, right: 0.55 } });
  } finally { w.destroy(); fs.rmSync(dir, { recursive: true, force: true }); }
}
async function save(e, name, html) {
  if (typeof html !== "string" || !html.startsWith("<!DOCTYPE html>") || html.length > MAX) return { ok: false, message: "The report is too big. Choose fewer days." };
  const safe = String(name || "NetConfig audit report").replace(/[\/\\:*?"<>|\u0000-\u001f]/g, "-").slice(0, 120);
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { title: "Save the audit report", defaultPath: path.join(app.getPath("documents"), `${safe}.pdf`), filters: [{ name: "PDF", extensions: ["pdf"] }] });
  if (r.canceled || !r.filePath) return { ok: false, cancelled: true };
  try { const pdf = await toPdf(html); fs.writeFileSync(r.filePath, pdf); return { ok: true, path: r.filePath }; } catch (x) { return { ok: false, message: `The PDF couldn't be made: ${x.message}` }; }
}
function register(isApp) {
  ipcMain.handle("report:pdf", (e, name, html) => { let ok = false; try { ok = isApp(e.senderFrame.url); } catch (x) {} return ok ? save(e, name, html) : { ok: false }; });
}
module.exports = { register, toPdf };
