#!/usr/bin/env node
// Stands in for OpenSSH in scripts/test-terminal.cjs: asks for a security key PIN through SSH_ASKPASS, shows the
// "touch your key" notice (SSH_ASKPASS_PROMPT=none), then says who it is and echoes what it gets.
const { execFileSync, spawn } = require("child_process");
const args = process.argv.slice(2);
let pin = "";
try { pin = execFileSync(process.env.SSH_ASKPASS, ["Enter PIN for ED25519-SK key /home/me/.ssh/id_ed25519_sk: "], { encoding: "utf8" }).trim(); }
catch (e) { process.stderr.write("PIN entry cancelled\r\n"); process.exit(255); }
const note = spawn(process.env.SSH_ASKPASS, ["Confirm user presence for key ED25519-SK SHA256:abc"], { env: { ...process.env, SSH_ASKPASS_PROMPT: "none" }, stdio: "ignore" });
setTimeout(() => { note.kill(); process.stdout.write(`welcome pin=${pin} args=${args.join(" ")}\r\n`); process.stdin.on("data", (d) => process.stdout.write("echo:" + d)); }, 300);
