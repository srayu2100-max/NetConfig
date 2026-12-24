# NetConfig office server

A small server for your office. It backs up network configs day and night, also when nobody's Mac is on. It keeps customers apart,
gives each person their own rights, signs people in with their company account, reads other sites through collectors, and has an API.
It runs on a computer of yours. Nothing goes to a cloud of ours.

You need one computer that is always on (Linux, a Mac, a NAS with Docker) and can reach your devices over SSH or Telnet.

## Install it

Download `NetConfig-Office-….tar.gz` from the NetConfig release and unpack it.

**With Docker.** Set `OFFICE_HOST` and `TZ` in `compose.yml`, then:

    docker compose up -d --build
    docker compose logs office

**Without Docker**, with Node.js 22.13 or newer:

    node office/main.js serve --data /var/lib/netconfig-office --host netconfig.company.local

The first start prints an address, the fingerprint of its certificate, and a code. Open the address in a browser, type the code, and make
yourself the owner. Then add a customer (your own company counts too) and its devices, and turn on its schedule.

To start it with the computer on Linux, make a user and a service:

    sudo useradd --system --home /var/lib/netconfig-office --create-home netconfig-office

    # /etc/systemd/system/netconfig-office.service
    [Unit]
    After=network-online.target
    [Service]
    User=netconfig-office
    ExecStart=/usr/bin/node /opt/netconfig-office/office/main.js serve --data /var/lib/netconfig-office --host netconfig.company.local
    Restart=always
    NoNewPrivileges=true
    ProtectSystem=strict
    ReadWritePaths=/var/lib/netconfig-office
    PrivateTmp=true
    [Install]
    WantedBy=multi-user.target

    sudo systemctl enable --now netconfig-office
    sudo journalctl -u netconfig-office      # shows the code

| Setting | Or as | What |
| --- | --- | --- |
| `--data` | `OFFICE_DATA` | Folder for everything it keeps |
| `--port` | `OFFICE_PORT` | 8443 unless you say so |
| `--host` | `OFFICE_HOST` | The name people type, for its own certificate |
| `--cert`, `--key` | `OFFICE_CERT`, `OFFICE_KEY` | A certificate of your company (PEM). Better than its own: browsers don't warn |
| `--bind` | `OFFICE_BIND` | Listen on one address only |
| `--behind-proxy` | `OFFICE_BEHIND_PROXY=1` | Plain HTTP for a reverse proxy that does HTTPS. The proxy must set `X-Forwarded-For`, and nobody else may reach the port |
| | `OFFICE_KEY_FILE` | The master key somewhere else than in the data folder, such as a Docker secret |

## Connect NetConfig

In NetConfig: Settings › Office server. Type the address, compare the fingerprint, and say yes in the browser. Choose the customer. New
configs then come into Config backups by themselves, and an admin can send over the devices of a scheduled backup.

## Company sign-in

On the server's page: Company sign-in. It works with any OpenID Connect provider. The return address to register there is
`https://<your server>/auth/back`. The server must be able to reach the provider.

- **Microsoft Entra ID**: App registrations › New, platform Web. Issuer `https://login.microsoftonline.com/<tenant id>/v2.0`. Under Token
  configuration add the groups claim. Entra sends group ids, so map those. For someone in more than 200 groups it sends none:
  choose "Groups assigned to the application".
- **Google Workspace**: issuer `https://accounts.google.com`. Google sends no groups: add people by email and give rights by hand.
- **Okta**: issuer `https://<company>.okta.com`, and a groups claim for the ID token.
- **Keycloak**: issuer `https://<host>/realms/<realm>`, with a Group Membership mapper for the ID token.

Keep one owner with a password, for the day the provider doesn't work.

## Rights

| | Viewer | Operator | Admin | Owner |
| --- | --- | --- | --- | --- |
| See devices, and configs with passwords hidden | ✓ | ✓ | ✓ | ✓ |
| Back up now, see passwords in configs | | ✓ | ✓ | ✓ |
| Devices, schedule, collectors, the customer's log | | | ✓ | ✓ |
| Customers, people, company sign-in, the whole log | | | | ✓ |

The first three are given per customer. Someone without rights for a customer isn't told that it exists.

## A collector for another site

For a network the server can't reach. Add it on the customer's page under Collectors and run the line it shows on a computer in that network,
with this same package. It only calls out over HTTPS, so no port has to be opened there. After that, `node office/main.js collect` with the
same `--data` folder starts it again; make it a service like above. Then choose the collector in each device.

## API

`/api/v1`, described in `/api/v1/openapi.json`. Make a token under API tokens: it is for one customer, with one role, and ends.

    curl -H "Authorization: Bearer nco_…" https://netconfig.company.local:8443/api/v1/customers

## Back it up, move it, update it

Everything is in the data folder. Stop the server, copy the folder, and keep `master.key` in another place than the rest: whoever has both
can read the configs and passwords, and without the key nobody can. To update, stop it, replace the program's folder, and start it.

## What it keeps, and how

Device passwords and config texts are encrypted (AES-256-GCM) with a key per customer, in a file per customer. Names, addresses and the audit
log are not encrypted. Passwords of people are kept as scrypt hashes, tokens as hashes. Each line of the audit log carries the hash of the
one before, so a changed or missing line shows. An owner of the computer itself can read everything: keep it as safe as your devices.
