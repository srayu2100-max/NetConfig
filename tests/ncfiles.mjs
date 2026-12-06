// The SFTP file browser beside an SSH session (the plan's Phase 1, 6 Dec 2026): Files opens it with the terminal's
// sign-in, lists the device's folder, opens sub-folders, downloads, uploads, makes and renames folders and deletes.
// window.netconfigDesktop stands in for the desktop app and records what is asked.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__f=[];const FS={"/home/admin":[{name:"configs",dir:true,size:0},{name:"notes.txt",dir:false,size:2048}],"/home/admin/configs":[{name:"core.cfg",dir:false,size:70000}]};
window.netconfigDesktop={app:"netconfig",
  term:{open:async()=>({ok:true,id:"t1"}),write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  sftp:{open:async(o)=>{window.__f.push(["open",o]);return{ok:true,id:"f1",home:"/home/admin"};},
    list:async(id,d)=>{window.__f.push(["list",d]);return FS[d]?{ok:true,path:d,items:FS[d]}:{ok:false,message:"That file or folder is not there."};},
    download:async(id,f)=>{window.__f.push(["download",f]);return{ok:true,saved:"/Users/me/Downloads/"+f.split("/").pop()};},
    upload:async(id,d)=>{window.__f.push(["upload",d]);return{ok:true,sent:["a.bin","b.bin"]};},
    mkdir:async(id,p)=>{window.__f.push(["mkdir",p]);return{ok:true};},rename:async(id,a,b)=>{window.__f.push(["rename",a,b]);return{ok:true};},
    remove:async(id,p,d)=>{window.__f.push(["remove",p,d]);return{ok:true};},close:async(id)=>{window.__f.push(["close",id]);},onEvent:()=>()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};window.confirm=()=>true;`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
const calls = () => p.evaluate(() => window.__f);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Linux jump box"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.30"); await p.fill('#ncfEdit [aria-label="Username"]', "admin");
await p.click("#ncfSave"); await W(800);
const T = '[data-term="Linux jump box"]';
if (await p.locator(`${T} [data-files]`).isDisabled()) ok("Files waits until the session is connected"); else bad("Files enabled before connecting");
await connectIfNeeded(p, `${T} [data-connect]`); await W(400); await p.keyboard.type("pw\r"); await W(600);
await p.click(`${T} [data-files]`); await W(800);
let c = await calls();
if (c[0] && c[0][0] === "open" && c[0][1].host === "10.99.0.30" && c[0][1].user === "admin" && c[0][1].password === "pw") ok("Files opens SFTP with the terminal's sign-in, without asking again"); else bad("open: " + JSON.stringify(c[0]));
if (await p.locator("#ncfFiles [data-file]").count() === 2 && await p.inputValue('#ncfFiles [aria-label="Folder on the device"]') === "/home/admin") ok("the home folder is listed beside the terminal"); else bad("no list");
await p.dblclick('#ncfFiles [data-file="configs"]'); await W(500);
if (await p.locator('#ncfFiles [data-file="core.cfg"]').count()) ok("double-click opens a folder"); else bad("folder not opened");
await p.dblclick('#ncfFiles [data-file="core.cfg"]'); await W(500);
c = await calls(); if (c.some(x => x[0] === "download" && x[1] === "/home/admin/configs/core.cfg")) ok("double-click on a file downloads it"); else bad("no download");
await p.click("#ncfFiles [data-upload]"); await W(500);
c = await calls(); if (c.some(x => x[0] === "upload" && x[1] === "/home/admin/configs")) ok("Upload sends into the folder shown"); else bad("no upload");
await p.click('#ncfFiles [aria-label="Up one folder"]'); await W(500);
await p.click("#ncfFiles [data-mkdir]"); await W(200); await p.fill('#ncfFiles [aria-label="New folder name"]', "backups"); await p.click("#ncfFiles [data-askok]"); await W(500);
c = await calls(); if (c.some(x => x[0] === "mkdir" && x[1] === "/home/admin/backups")) ok("New folder makes it in the folder shown"); else bad("no mkdir " + JSON.stringify(c.slice(-3)));
await p.click('#ncfFiles [data-file="notes.txt"]'); await W(200); await p.click("#ncfFiles [data-rename]"); await W(200);
await p.fill('#ncfFiles [aria-label="New name"]', "notes-old.txt"); await p.click("#ncfFiles [data-askok]"); await W(500);
c = await calls(); if (c.some(x => x[0] === "rename" && x[1] === "/home/admin/notes.txt" && x[2] === "/home/admin/notes-old.txt")) ok("Rename"); else bad("no rename");
await p.click('#ncfFiles [data-file="notes.txt"]'); await W(200); await p.click("#ncfFiles [data-delete]"); await W(500);
c = await calls(); if (c.some(x => x[0] === "remove" && x[1] === "/home/admin/notes.txt" && x[2] === false)) ok("Delete asks, then deletes the file"); else bad("no delete");
await p.fill('#ncfFiles [aria-label="Folder on the device"]', "/nope"); await p.press('#ncfFiles [aria-label="Folder on the device"]', "Enter"); await W(500);
if (/not there/.test(await p.locator("#ncfFiles").innerText())) ok("a folder that isn't there says so"); else bad("no error");
await p.click('#ncfFiles [aria-label="Close files"]'); await W(400);
c = await calls(); if (!await p.locator("#ncfFiles").count() && c.some(x => x[0] === "close")) ok("closing the panel closes the SFTP connection"); else bad("not closed");
console.log("FTP session");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ftp"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Old NAS"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.3.3"); await p.fill('#ncfEdit [aria-label="Username"]', "backup");
await p.click("#ncfSave"); await W(800);
await p.evaluate(() => { window.__f = []; });
await p.click('[data-term="Old NAS"] [data-openfiles]'); await W(300); await p.keyboard.type("nas-pw\r"); await W(800);
c = await calls(); const fo = c.find(x => x[0] === "open");
if (fo && fo[1].proto === "ftp" && fo[1].port === 21 && fo[1].user === "backup" && fo[1].password === "nas-pw" && fo[1].host === "10.99.3.3") ok("an FTP session opens the file browser in its tab, on port 21, with the password asked"); else bad("ftp open: " + JSON.stringify(fo));
if (await p.locator('[data-term="Old NAS"] #ncfFiles').count() || await p.locator("#ncfFiles").count()) ok("the file browser is shown for the FTP server"); else bad("no ftp file panel");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
