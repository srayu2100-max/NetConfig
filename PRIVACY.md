# NetConfig privacy policy

NetConfig has no accounts and no analytics. It does not collect, sell or share your data.

- **Your data stays on your computer.** Sessions, devices, IP plans, config backups, test results and settings are kept
  in NetConfig's own folder on your computer. Saved passwords are kept in the vault, encrypted with your master
  password. Backups go only where you save them. Saved configs are not encrypted unless you turn on Encrypt saved data (Settings › Your data).
- **The problem log.** NetConfig writes errors, and each button clicked and page opened, to text files in the folder
  "NetConfig Log" in your home folder, kept for 30 days. They stay on your computer: a report is sent only if you send
  it. What you type is not written, and passwords NetConfig recognises are taken out. Tools › Problem log turns the
  recording of clicks off.
- **NetConfig connects only where you tell it to.** It opens SSH, Telnet, SFTP, FTP, VNC and console sessions to the
  devices you choose, and runs network tests (ping, port checks, speed tests) against the addresses and test servers
  you pick, such as Cloudflare's speed test (speed.cloudflare.com) or an iperf3 server.
- **The Wi-Fi and LAN video test** streams a public test video (by default Akamai's test stream at
  dash.akamaized.net, or a stream address you type), as a video app would. NetConfig sends it nothing else.
- **Known holes and End of support** (Config backups). When you press the button, NetConfig asks NVD (nvd.nist.gov) about
  each software name and version your devices run, and downloads public lists from CISA (cisa.gov) and endoflife.date.
  No device names, addresses, serial numbers or configs are sent. An NVD key you add is sent to NVD only.
- **Test offline and Device APIs**. Batfish gets your saved configs, with passwords and keys hidden, only at the address you typed,
  and NetConfig deletes them there afterwards. Virtual lab files are saved on this computer only. Device APIs talks only to the
  device you typed.
- **Office server.** If you install one, it runs on your own computer and nothing goes to us. NetConfig sends it the devices of a
  scheduled backup, with their passwords, only when you press Send, and gets new configs from it. The server connects to your
  devices, to the company sign-in and the alert address you typed, and to nothing else.
- **Your company's systems.** If you connect HashiCorp Vault, CyberArk, Azure Key Vault, 1Password Connect, ServiceNow, Jira,
  NetBox or Nautobot, NetConfig talks to the address you typed. A ticket sends the title and text you see before you press
  Create, and the result of the safe change it belongs to. NetBox gets only the values you tick. The keys for company vaults
  and tickets are kept encrypted on your computer.
- **Updates.** NetConfig looks for new versions on its GitHub Releases page. This doesn't send your data.
- **Licence.** The licensee name and licence key you enter are kept on your computer. A licence key that needs online
  activation is sent, when you activate it and about once a week after, to the Talio Enterprise licence server with a
  one-way hash of your computer's id (not the id itself) and the computer's name, so the server can count the computers
  the key is used on. When NetConfig starts, and every 6 hours, it also tells the Talio Licensing Portal that it is
  installed, during the free trial too: a random install number, the computer's name, its operating system, the NetConfig
  version and the Talio licence file, if there is one. Your sessions, devices, configs and passwords are not sent.
- **Children.** NetConfig is a tool for network work and is not made for children.

Questions: open an issue at https://github.com/srayu2100-max/NetConfig/issues.

Last changed: 24 December 2026.
