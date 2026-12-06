// Talio Console (owner, 17 Nov 2026): claude.ai doesn't let pages inside it use USB serial ports ("serial is
// disallowed by permissions policy"), so NetConfig hands over a small console page instead. The person opens the
// file in Chrome or Edge on their own computer, where the console cable is allowed. One file, nothing loaded from the
// internet: a terminal, the baud rate, Connect / Disconnect, Send break, and Save log.

// Does this page allow Web Serial? false when the browser has it but the page's permissions policy blocks it.
export function serialAllowed() {
  if (typeof navigator === "undefined" || !("serial" in navigator)) return false;
  try { const pp = (document as any).permissionsPolicy || (document as any).featurePolicy; if (pp && pp.allowsFeature) return !!pp.allowsFeature("serial"); } catch (e) {}
  return true;
}
const esc = (s) => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const consoleName = (name) => `${String(name || "Console").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 60)} - NetConfig Console.html`;

export function consoleHtml(name, baud = 9600) {
  const t = esc(name || "Console"), b = [9600, 19200, 38400, 57600, 115200].includes(+baud) ? +baud : 9600;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t} - NetConfig Console</title>
<style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;height:100vh;display:flex;flex-direction:column;background:#0b1020;color:#e2e8f0;font:13px system-ui,sans-serif}
header{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;background:#161b2e;border-bottom:1px solid #2a3350}h1{font-size:14px;margin:0 12px 0 0}
button,select{font:inherit;height:30px;border-radius:6px;border:1px solid #334155;background:#1e2640;color:#e2e8f0;padding:0 10px;cursor:pointer}button:disabled{opacity:.45;cursor:default}
#go{background:#d97706;border-color:#d97706;color:#fff;font-weight:600}#state{margin-left:auto;color:#94a3b8}#state.on{color:#34d399}
#out{flex:1;margin:0;padding:10px 12px;overflow:auto;white-space:pre-wrap;word-break:break-all;font:13px/1.35 Menlo,Consolas,monospace;background:#090d16;outline:none}#out:focus{box-shadow:inset 0 0 0 2px #3b82f6}
#msg{padding:6px 12px;color:#fca5a5;min-height:0}#msg:empty{display:none}footer{padding:6px 12px;color:#64748b;font-size:12px;border-top:1px solid #1e2640}</style></head>
<body><header><h1>${t}</h1><label>Baud <select id="baud">${[9600, 19200, 38400, 57600, 115200].map(x => `<option${x === b ? " selected" : ""}>${x}</option>`).join("")}</select></label>
<button id="go">Connect USB cable</button><button id="stop" disabled>Disconnect</button><button id="brk" disabled title="Send a break (for ROMMON / password recovery)">Send break</button><button id="clr">Clear</button><button id="log">Save log</button><span id="state">Not connected</span></header>
<div id="msg" role="alert"></div><pre id="out" tabindex="0" aria-label="Console output. Click here and type to send to the device."></pre>
<footer>Click the black area and type: every key goes to the device. Paste with Ctrl+V (or Cmd+V). 8 data bits, no parity, 1 stop bit, no flow control. Made by NetConfig.</footer>
<script>
const out=document.getElementById("out"),msg=document.getElementById("msg"),st=document.getElementById("state"),go=document.getElementById("go"),stop=document.getElementById("stop"),brk=document.getElementById("brk");
let port=null,writer=null,reader=null,log="";const dec=new TextDecoder(),enc=new TextEncoder();
const MAX=400000;function show(s){s=s.replace(/\\x1b\\[[0-9;?]*[A-Za-z]/g,"").replace(/\\r\\n/g,"\\n").replace(/\\r/g,"");let t=out.textContent;for(const ch of s){if(ch==="\\b"||ch==="\\x7f")t=t.slice(0,-1);else if(ch>=" "||ch==="\\n"||ch==="\\t")t+=ch;}
 if(t.length>MAX)t=t.slice(-MAX);out.textContent=t;out.scrollTop=out.scrollHeight;}
function say(m){msg.textContent=m||"";}
function state(on){st.textContent=on?"Connected at "+document.getElementById("baud").value+" baud":"Not connected";st.className=on?"on":"";go.disabled=on;stop.disabled=!on;brk.disabled=!on;document.getElementById("baud").disabled=on;}
async function send(s){if(!writer)return;try{await writer.write(enc.encode(s));}catch(e){say("Couldn't send: "+e.message);}}
go.onclick=async()=>{say("");if(!("serial" in navigator)){say("This browser can't use a console cable. Open this file in Chrome or Edge on a computer.");return;}
 try{port=await navigator.serial.requestPort();await port.open({baudRate:+document.getElementById("baud").value,dataBits:8,stopBits:1,parity:"none",flowControl:"none"});
  writer=port.writable.getWriter();state(true);show("\\n[connected]\\n");out.focus();
  (async()=>{while(port&&port.readable){reader=port.readable.getReader();try{for(;;){const{value,done}=await reader.read();if(done)break;const s=dec.decode(value,{stream:true});log+=s;show(s);}}catch(e){}finally{try{reader.releaseLock();}catch(e){}}if(!writer)break;}})();
 }catch(e){port=null;say(e&&e.name==="NotFoundError"?"No port was chosen. Plug in the console cable and try again.":e&&e.name==="InvalidStateError"?"That port is already open in another program or tab. Close it there first.":"The port couldn't be opened: "+(e&&e.message));}};
stop.onclick=async()=>{try{reader&&await reader.cancel();}catch(e){}try{writer&&writer.releaseLock();}catch(e){}writer=null;try{port&&await port.close();}catch(e){}port=null;state(false);show("\\n[disconnected]\\n");};
brk.onclick=async()=>{if(!port)return;try{await port.setSignals({break:true});await new Promise(r=>setTimeout(r,300));await port.setSignals({break:false});show("\\n[break sent]\\n");}catch(e){say("This cable can't send a break: "+e.message);}out.focus();};
document.getElementById("clr").onclick=()=>{out.textContent="";out.focus();};
document.getElementById("log").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([log],{type:"text/plain"}));a.download=${JSON.stringify(`${name || "Console"} log.txt`)}.replace(/[\\\\/:*?"<>|]/g,"_");a.click();};
const KEYS={Enter:"\\r",Backspace:"\\x7f",Tab:"\\t",Escape:"\\x1b",ArrowUp:"\\x1b[A",ArrowDown:"\\x1b[B",ArrowRight:"\\x1b[C",ArrowLeft:"\\x1b[D",Delete:"\\x1b[3~",Home:"\\x1b[H",End:"\\x1b[F"};
out.addEventListener("keydown",e=>{if(!writer)return;const m=e.metaKey||(e.ctrlKey&&e.shiftKey);if(m)return;
 if(e.ctrlKey&&e.key.length===1){const c=e.key.toUpperCase().charCodeAt(0);if(c>=64&&c<=95){e.preventDefault();send(String.fromCharCode(c-64));}return;}
 if(KEYS[e.key]){e.preventDefault();send(KEYS[e.key]);}else if(e.key.length===1&&!e.altKey){e.preventDefault();send(e.key);}});
out.addEventListener("paste",e=>{e.preventDefault();send((e.clipboardData.getData("text")||"").replace(/\\r?\\n/g,"\\r"));});
navigator.serial&&navigator.serial.addEventListener("disconnect",()=>{if(port){writer=null;port=null;state(false);show("\\n[the cable was unplugged]\\n");}});
</script></body></html>`;
}
