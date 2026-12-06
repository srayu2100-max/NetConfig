// The NetConfig desktop app (Windows, Mac and Linux) gives the page window.netconfigDesktop (electron/preload.js):
// real SSH and Telnet sessions (term), the network tools run from this computer (net), the local store and Save.
export const desktop = (): any => { try { return (window as any).netconfigDesktop || null; } catch (e) { return null; } };
// SSH and Telnet from the desktop app.
export const desktopTerm = () => { const d = desktop(); return d && d.term ? d.term : null; };
