# NetConfig in the Microsoft Store (free, no certificate)

Windows' **Smart App Control** blocks apps that aren't signed by a trusted publisher, and NetConfig's `.exe` installer
isn't signed (a signing certificate costs money every year). The Microsoft Store fixes this for free:

- Signing up as an **individual developer is free** (since September 2025; start at
  [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com), not Partner Center, or you may see the old fee).
- You upload NetConfig as an **MSIX/AppX package**, and **Microsoft signs it** after it passes certification. A
  Microsoft-signed app runs with Smart App Control on, with no "unknown publisher" warning.
- The Store **updates NetConfig by itself**. A Store copy doesn't use the GitHub updater (`electron/updater.js`
  turns it off when `process.windowsStore` is true, and Settings › Updates says the Store handles it).

The `.exe` from GitHub Releases stays as it is, for people without Smart App Control.

## One time: get the Store identity (only the owner can do this)

1. Go to [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com) › **Get started for free** ›
   **Individual developer (free)**. Sign in with a Microsoft account.
2. Verify your identity: a photo of a government ID (passport or ID card) and a selfie, taken on your phone.
   Approval usually takes from minutes to a few days.
3. In [Partner Center](https://partner.microsoft.com/dashboard/apps-and-games/overview) › **Apps and games** ›
   **New product** › **MSIX or PWA app**, reserve the name **NetConfig** (or another free name, such as
   "NetConfig Network Tools").
4. Open the app › **Product management** › **Product identity**. Copy three values:

   | Partner Center shows | Put it in the GitHub variable |
   |---|---|
   | Package/Identity/Name (such as `12345MAX.NetConfig`) | `STORE_IDENTITY_NAME` |
   | Package/Identity/Publisher (such as `CN=1A2B3C4D-…`) | `STORE_PUBLISHER` |
   | Package/Properties/PublisherDisplayName | `STORE_PUBLISHER_NAME` |

5. On GitHub: the repository › **Settings › Secrets and variables › Actions › Variables** tab ›
   **New repository variable**, once for each of the three. (Variables, not secrets: they are not secret.)

From the next release on, **Build installers** puts `NetConfig-<version>-Store.appx` on the GitHub Release beside the
`.exe`. Without the variables it still makes a test package, to check it builds, but leaves it off the release.

## Each version: send it to the Store

1. Download `NetConfig-<version>-Store.appx` from the newest [GitHub Release](https://github.com/srayu2100-max/NetConfig/releases/latest).
2. Partner Center › NetConfig › **Start submission** (later: **Update**).
3. **Packages**: drag in the `.appx`.
4. The first time only, fill in:
   - **Pricing and availability**: Free, the markets you want.
   - **Properties**: category *Developer tools* (or *Utilities & tools*); privacy policy URL
     `https://github.com/srayu2100-max/NetConfig/blob/main/PRIVACY.md`.
   - **Age ratings**: answer the questions (no user content, no purchases).
   - **Store listing (English)**: a short description and at least one screenshot (1366×768 or larger).
   - **Submission options**: NetConfig needs the `runFullTrust` capability (it is a desktop app: SSH, serial
     console, iperf3). Partner Center asks why: write *"Desktop network tool: opens SSH/Telnet/serial sessions and
     runs network tests (ping, iperf3) that need full desktop access."*
5. **Submit to the Store**. Certification usually takes 1 to 3 working days. Then NetConfig is in the Store, and anyone
   (you too) installs it from there: Smart App Control lets it run.

For an update, steps 1 to 3 and 5 are enough; the Store version number must be higher than the last one, which each
release already is.

## Good to know

- Your data: a Store copy keeps its data in its own place, separate from a copy installed with the `.exe`. To move,
  use Settings › Your data › **Back up all data** in the old copy and **Restore from backup** in the Store copy.
- The Store may take a day or so after you submit an update before installed copies get it.
- Smart App Control can also simply be turned off (Windows Security › App & browser control › Smart App Control
  settings › Off). Recent Windows 11 updates let you turn it back on later without reinstalling Windows.
