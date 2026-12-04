// What the Talio page gets from the desktop app, as window.talioDesktop (Talio-Enterprise-Suite src/lib/desktop.ts):
//   app: "secure-office"  the page shows Secure Office only after signing in
//   term                  NetConfig's SSH and Telnet sessions, connected by the app itself (terminal.js)
const { contextBridge, ipcRenderer } = require("electron");

const open = new Map();   // session id -> { onData, onEnd }
ipcRenderer.on("term:data", (_e, id, data) => { const h = open.get(id); if (h) h.onData(data); });
ipcRenderer.on("term:end", (_e, id, info) => { const h = open.get(id); if (!h) return; open.delete(id); h.onEnd({ ...(info || {}), id }); });

let n = 0;
contextBridge.exposeInMainWorld("talioDesktop", {
  app: "secure-office",
  term: {
    // opts: { proto: "ssh" | "telnet", host, port, user, password, cols, rows }. Answers { ok, id } or { ok: false, code, message }.
    open: async (opts, onData, onEnd) => {
      const id = `t${Date.now().toString(36)}${(n++).toString(36)}`;
      open.set(id, { onData: (d) => { try { onData(d); } catch (e) {} }, onEnd: (i) => { try { onEnd(i); } catch (e) {} } });
      const r = await ipcRenderer.invoke("term:open", id, opts);
      if (!r || !r.ok) open.delete(id);
      return r;
    },
    write: (id, data) => ipcRenderer.invoke("term:write", id, String(data)),
    resize: (id, cols, rows) => ipcRenderer.invoke("term:resize", id, cols, rows),
    close: (id) => ipcRenderer.invoke("term:close", id),
    forgetHost: (host, port) => ipcRenderer.invoke("term:forget", host, port),
  },
});
