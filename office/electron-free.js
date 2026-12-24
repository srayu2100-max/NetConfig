// electron/cfgbackup.js asks for Electron when it is loaded. Here only its text functions are used, so an empty one will do.
const M = require("module"), load = M._load; M._load = function (n, ...a) { return n === "electron" ? { app: {}, ipcMain: { handle() {} }, BrowserWindow: {} } : load.call(this, n, ...a); };
try { module.exports = require("../electron/cfgbackup.js"); } finally { M._load = load; }
