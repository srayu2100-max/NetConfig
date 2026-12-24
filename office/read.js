// Starts reader.js for one device and waits for its answer, five minutes at most. At most `max` run at once.
const { fork } = require("child_process"), path = require("path"); const MINUTES = 5; let running = 0; const queue = [];
const env = () => Object.fromEntries(["PATH", "TMPDIR", "LANG", "TZ", "NODE_EXTRA_CA_CERTS"].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
function start({ t, sec, done }) { running++; let over = false; const p = fork(path.join(__dirname, "reader.js"), [], { env: env(), execArgv: [], stdio: ["ignore", "ignore", "ignore", "ipc"] }), end = (r) => { if (over) return; over = true; clearTimeout(to); running--; done(r); if (queue.length) start(queue.shift()); };
  const to = setTimeout(() => { p.kill("SIGKILL"); end({ ok: false, message: `It took longer than ${MINUTES} minutes.` }); }, MINUTES * 60000); p.on("message", end); p.on("error", (e) => end({ ok: false, message: e.message })); p.on("exit", () => end({ ok: false, message: "The reader stopped by itself." })); p.send({ t, sec }); }
module.exports = (t, sec, max = 8) => new Promise((done) => { const j = { t, sec, done }; running < max ? start(j) : queue.push(j); });
