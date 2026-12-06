// Saving a file NetConfig makes (CSV, logs, reports, exported sessions). In the desktop app the computer's own
// Save dialog opens (electron/main.js, file:save); opened as a plain page the browser downloads it.
const w: any = typeof window !== "undefined" ? window : {};
export const downloads = {
  // Answers the name the file was saved as, or "" when the person cancelled.
  save: async ({ filename, data }: { filename: string; data: Blob }): Promise<string> => {
    if (w.__SEED) { (w.__saves = w.__saves || []).push(filename); w.__lastBlob = data; return filename; }   // the tests
    const b = w.netconfigDesktop && w.netconfigDesktop.files;
    if (b) { const r = await b.save(filename, new Uint8Array(await data.arrayBuffer())); return r && r.ok ? r.name : ""; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000); return filename;
  },
};
