// @ts-nocheck
// NetConfig model catalogue (owner, 17 Nov 2026): the switches, routers, firewalls and gateways hotels buy, by vendor,
// with how each is configured (its command family, or its app), the console port and speed, and the first login.
// Model families as published by each vendor in 2025-2026; "new" marks lines announced in 2025-2026. Check the
// exact model on the label: some features differ between models of one family.
// cli: the command family the config builder writes for (see nc.ts VENDORS); null = no builder yet, ask Claude.

export const LOGIN = {
  iosxe: "No default password: on first boot it offers the setup dialog. Answer no, then type enable and set an enable secret (step Harden).",
  cbs: "cisco / cisco on first login; it makes you choose a new user and password.",
  cx: "admin with no password; it asks you to set one at the first login.",
  aoss: "manager with no password (press Enter). Set one straight away.",
  comware: "On first console login it asks you to set a password (older software: admin with no password).",
  huawei: "On first console login it asks you to set a password (older software: admin / admin@huawei.com).",
  junos: "root with no password. Set one (step Harden) before the first commit.",
  fortios: "admin with an empty password; it asks for a new one at once.",
  mikrotik: "admin; the password is on the sticker (older models: empty).",
  app: "No console setup: the device is adopted in the vendor's app, which sets the password.",
  dellos6: "No default: the first boot runs the setup wizard that makes the admin user.",
  label: "See the quick start guide or the label on the device.",
};

// [vendor, family, models, type, cli, console, baud, login, note, isNew]
const ROWS = [
  // ---- Cisco (switches) ----
  ["Cisco", "Catalyst 9350 Smart Switch", "C9350 24- and 48-port PoE models", "Access switch", "ios", "RJ45 or USB-C", 9600, "iosxe", "Cisco's 2025 \"smart switch\" for campus access (IOS-XE).", true],
  ["Cisco", "Catalyst 9610 Smart Switch", "C9610 (modular chassis)", "Core switch", "ios", "RJ45 or USB-C", 9600, "iosxe", "2025 modular core for large campuses.", true],
  ["Cisco", "Catalyst 9200 / 9200L / 9200CX", "C9200-24P, C9200-48P, C9200L-24P-4G, C9200L-48P-4X, C9200CX-12P-2X2G", "Access switch", "ios", "RJ45 or USB mini-B", 9600, "iosxe", "Branch and hotel floor switches.", false],
  ["Cisco", "Catalyst 9300 / 9300L / 9300X", "C9300-24P, C9300-48P, C9300-48UXM, C9300L-48P-4X, C9300X-48HX", "Access switch", "ios", "RJ45 or USB mini-B", 9600, "iosxe", "Stackable campus access; the usual hotel IDF switch.", false],
  ["Cisco", "Catalyst 9400", "C9404R, C9407R, C9410R", "Core switch", "ios", "RJ45 or USB", 9600, "iosxe", "Modular chassis, high-density PoE.", false],
  ["Cisco", "Catalyst 9500", "C9500-24Y4C, C9500-48Y4C, C9500-32C", "Core switch", "ios", "RJ45 or USB", 9600, "iosxe", "Fixed core and distribution.", false],
  ["Cisco", "Catalyst 9600", "C9606R", "Core switch", "ios", "RJ45 or USB", 9600, "iosxe", "Modular campus core.", false],
  ["Cisco", "Catalyst 1300", "C1300-8FP-2G, C1300-24P-4X, C1300-48P-4X, C1300-24MGP-4X", "Access switch", "cbs", "USB-C or RJ45", 115200, "cbs", "Small-business managed switch with CLI (replaces CBS350). Older units: 9600.", false],
  ["Cisco", "Catalyst 1200", "C1200-8P-E-2G, C1200-24P-4G, C1200-48P-4G", "Access switch", "web", "none", null, "cbs", "Small-business switch managed from its web page (replaces CBS250).", false],
  ["Cisco", "Catalyst 1000", "C1000-24P-4G-L, C1000-48P-4G-L, C1000-24FP-4X-L", "Access switch", "ios", "RJ45 or USB mini-B", 9600, "iosxe", "Fixed switch running IOS (classic). End-of-sale announced; still widely installed.", false],
  ["Cisco", "Catalyst 2960-X / 2960-L / 2960-Plus", "WS-C2960X-24PS-L, WS-C2960X-48FPD-L, WS-C2960L-24PS", "Access switch", "ios", "RJ45 or USB mini-B", 9600, "iosxe", "End of sale: replace with Catalyst 9200 or 1000. Same IOS commands.", false],
  ["Cisco", "Catalyst 3650 / 3850", "WS-C3650-48PD, WS-C3850-24P", "Access switch", "ios", "RJ45 or USB mini-B", 9600, "iosxe", "End of sale: replace with Catalyst 9300.", false],
  ["Cisco", "Business 350 / 250 / 220 / 110", "CBS350-24P-4G, CBS350-48P-4X, CBS250-24P-4G, CBS220-24P-4G, CBS110-24", "Access switch", "cbs", "USB-C or RJ45", 115200, "cbs", "End of sale (replaced by Catalyst 1200/1300). CBS350 has CLI; 250/220 web; 110 unmanaged.", false],
  ["Cisco", "Meraki MS130 / MS150 / MS390 / MS355", "MS130-24P, MS130-48P, MS150-24P-4X, MS150-48FP-4G, MS390-48UX", "Access switch", "meraki", "none", null, "app", "Managed in the Meraki dashboard (cloud).", false],
  ["Cisco", "Nexus 9300 / 9300 Smart Switch", "Nexus 93180YC-FX3, 9348GC-FXP, N9300 Smart Switch (2025)", "Data centre switch", null, "RJ45", 9600, "label", "NX-OS for data centres: ask Claude for its commands.", false],
  // ---- Cisco (routers, firewalls, wireless) ----
  ["Cisco", "Secure Router 8100 / 8200 / 8300 / 8400 / 8500", "Secure Router 8100, 8200, 8300, 8400, 8500; Catalyst C8200-1N-4T, C8300-1N1S-4T2X", "Router", "ios", "RJ45 or USB-C", 9600, "iosxe", "Cisco's 2025 branch routers with built-in firewall (IOS-XE). Earlier: Catalyst 8200/8300 Edge.", true],
  ["Cisco", "ISR 1000 / ISR 4000", "C1111-8P, C1121-8P, ISR4331, ISR4351", "Router", "ios", "RJ45 or USB mini-B", 9600, "iosxe", "Branch routers (IOS-XE). ISR 4000: end of sale, replaced by Catalyst 8000 / Secure Router.", false],
  ["Cisco", "Secure Firewall 200 / 1200 / 3100 / 4200", "Secure Firewall 200 Series, 1210CE, 1220CX, 3105, 4215", "Firewall", null, "RJ45 or USB-C", 9600, "label", "Firewall Threat Defense, set up in Firewall Manager (FMC/cdFMC): ask Claude for the steps. 200 Series announced 2025.", true],
  ["Cisco", "Meraki MX / Z", "MX67, MX68, MX75, MX85, MX95, MX105, Z4", "Firewall", "meraki", "none", null, "app", "Security appliance managed in the Meraki dashboard.", false],
  ["Cisco", "Catalyst 9800 Wireless Controller", "C9800-L, C9800-40, C9800-CL", "Wi-Fi controller", "ios", "RJ45 or USB", 9600, "iosxe", "IOS-XE wireless controller for Catalyst / Wi-Fi 7 access points.", false],
  // ---- HPE (Aruba Networking, Instant On, legacy ProCurve and Comware, Juniper) ----
  ["HPE", "Aruba CX 6300M (2025 models) / 6300F / 6300M", "6300M 48SR5 CL6 (JL659A), 6300M 48G CL4 (JL661A), 6300F 24G CL4 (JL665A), 6300M compact models (2025)", "Access switch", "aruba", "USB-C or RJ45", 115200, "cx", "Stackable campus access (VSF); four compact 6300M models added in 2025.", true],
  ["HPE", "Aruba CX 6200F / 6200M", "6200F 24G CL4 (JL724A), 6200F 48G CL4 (JL727A), 6200M 24G CL4", "Access switch", "aruba", "USB-C or RJ45", 115200, "cx", "Small and mid-size access, PoE.", false],
  ["HPE", "Aruba CX 6100 / 6000", "6100 24G CL4 (JL678A), 6100 48G CL4 (JL676A), 6000 24G CL4, 6000 48G CL4", "Access switch", "aruba", "USB-C or RJ45", 115200, "cx", "Entry access switches, not stackable.", false],
  ["HPE", "Aruba CX 6400", "6405, 6410", "Core switch", "aruba", "USB-C or RJ45", 115200, "cx", "Modular chassis, access or core.", false],
  ["HPE", "Aruba CX 8100 / 8325 / 8360", "8100 40XF8C, 8325-32C, 8360-32Y4C", "Core switch", "aruba", "USB-C or RJ45", 115200, "cx", "Aggregation, core and data-centre leaf (VSX pairs).", false],
  ["HPE", "Aruba CX 10040 / 10000 / 9300", "CX 10040 (2025), CX 10000-48Y6C, CX 9300-32D", "Data centre switch", "aruba", "USB-C or RJ45", 115200, "cx", "Data-centre switches; the CX 10040 (2025) has a built-in DPU for security services.", true],
  ["HPE", "Aruba Instant On 1960 / 1930 / 1830", "1960 24G 2XGT 2SFP+, 1930 24G CL4 (JL684A), 1830 24G CL4", "Access switch", "instanton", "none", null, "app", "Small-business switches managed in the Instant On app or their web page.", false],
  ["HPE", "Aruba 2930F / 2930M / 2540 / 2530 (AOS-S)", "2930F 24G PoE+ 4SFP+ (JL255A), 2930M 48G PoE+, 2540 24G PoE+ 4SFP+, 2530 48G PoE+ (J9772A)", "Access switch", "aoss", "RJ45 or USB micro-B", 9600, "aoss", "The ProCurve family: still in many hotels. End of sale for most; CX 6100/6200 replace them.", false],
  ["HPE", "Aruba 3810M / 5400R (AOS-S)", "3810M 16SFP+, 5406R zl2, 5412R zl2", "Core switch", "aoss", "RJ45 or USB micro-B", 9600, "aoss", "Older AOS-S core switches; CX 6400 / 8100 replace them.", false],
  ["HPE", "OfficeConnect 1820 / 1920S / 1950", "1820 24G, 1920S 24G PoE+, 1950 24G PoE+", "Access switch", "comware", "RJ45 (1950 only)", 9600, "comware", "1820 and 1920S are web-managed only; the 1950 also has the Comware command line.", false],
  ["HPE", "FlexNetwork 5130 / 5140 / 5510 / 5710 (Comware)", "5130 24G PoE+ 4SFP+ EI, 5140 48G PoE+, 5510 48G PoE+", "Access switch", "comware", "RJ45 or USB mini-B", 9600, "comware", "Comware switches (the same commands as H3C).", false],
  ["HPE", "Juniper EX4100 / EX4400 / EX2300 / EX3400", "EX4100-48MP, EX4100-F-24P, EX4400-48MP, EX2300-24P, EX3400-48P", "Access switch", "junos", "RJ45 or USB", 9600, "junos", "Juniper Networking is part of HPE since July 2025; Junos commands, or Mist cloud.", false],
  ["HPE", "Juniper SRX300 / SRX1500 / SRX2300", "SRX300, SRX320, SRX345, SRX380, SRX1600, SRX2300", "Firewall", "junos", "RJ45 or USB", 9600, "junos", "Branch and campus firewalls (Junos).", false],
  ["HPE", "Aruba EdgeConnect / 9000 gateways", "9004, 9012, 9106, 9240", "Gateway", null, "USB-C", 9600, "label", "SD-WAN and campus gateways, set up in HPE Aruba Networking Central: ask Claude for the steps.", false],
  // ---- Wi-Fi access points ----
  ["Cisco", "Wi-Fi 7 / 6E access points", "CW9172I, CW9172H (wall plate), CW9176I, CW9176D1, CW9178I, CW9162I, CW9164I, CW9166I, CW9166D1", "Wi-Fi access point", null, "RJ45 or USB-C", 9600, "label", "Catalyst or Meraki managed (the same hardware): join a 9800 controller or the Meraki dashboard.", false],
  ["HPE", "Aruba 700 / 600 / 500 series access points", "AP-734, AP-735, AP-754, AP-755, AP-724, AP-725, AP-605, AP-615, AP-635, AP-655, AP-503, AP-505, AP-515, AP-535, AP-555, AP-575, AP-577, AP-565, AP-567, AP-303, AP-305, AP-314, AP-315, AP-325, AP-345, AP-387", "Wi-Fi access point", null, "USB-C or micro-USB", 9600, "label", "Wi-Fi 7 (700 series, 2025) and Wi-Fi 6E; managed in HPE Aruba Networking Central or a gateway.", true],
  ["HPE", "Aruba Instant On access points", "AP11, AP11D, AP12, AP15, AP17, AP21, AP22, AP22D, AP25, AP27 (outdoor), AP32", "Wi-Fi access point", "instanton", "none", null, "app", "Small-business access points in the Instant On app.", false],
  ["Ubiquiti", "UniFi access points", "U7-Pro, U7-Pro-Max, U7-Pro-XG, U7-Pro-Wall, U7-Lite, U7-Outdoor, U6+, U6-Lite, U6-LR, U6-Pro, U6-Enterprise, U6-Enterprise-IW, U6-IW, U6-Mesh, U6-Mesh-Pro, UAP-AC-Lite, UAP-AC-LR, UAP-AC-Pro, UAP-nanoHD, UAP-AC-M, UAP-IW-HD", "Wi-Fi access point", "unifi", "none", null, "app", "Adopted in the UniFi Network application.", false],
  ["TP-Link", "Omada access points", "EAP773, EAP783, EAP772, EAP670, EAP683 UR, EAP650, EAP653, EAP660 HD, EAP620 HD, EAP613, EAP610, EAP245, EAP225, EAP115, EAP615-Wall, EAP655-Wall, EAP235-Wall, EAP230-Wall, EAP610-Outdoor, EAP650-Outdoor, EAP225-Outdoor, EAP110-Outdoor", "Wi-Fi access point", "omada", "none", null, "app", "Adopted in the Omada controller.", false],
  ["Fortinet", "FortiAP", "FAP-231G, FAP-233G, FAP-431G, FAP-433G, FAP-231F, FAP-234F, FAP-23JF, FAP-431F, FAP-432F, FAP-433F, FAP-831F, FAP-441K, FAP-221E, FAP-223E", "Wi-Fi access point", null, "RJ45", 9600, "fortios", "Managed by the FortiGate (WiFi & Switch Controller).", false],
  ["Huawei", "AirEngine access points", "AirEngine 5761-11, AirEngine 5761-21, AirEngine 5762-12, AirEngine 6761-21, AirEngine 6776-57T, AirEngine 5776-26, AirEngine 8760-X1-PRO, AirEngine 5761-11W (wall plate), AirEngine 5761R-11 (outdoor), AirEngine 6760R-51 (outdoor)", "Wi-Fi access point", null, "RJ45", 9600, "huawei", "Fit APs on an AC, or cloud-managed.", false],
  // ---- other popular vendors ----
  ["Fortinet", "FortiGate 40F / 60F / 70G / 90G / 100F / 120G / 200G", "FG-40F, FG-60F, FG-70G, FG-90G, FG-100F, FG-120G, FG-200G", "Firewall", "fortios", "RJ45 or USB-C", 9600, "fortios", "Hotel firewall and router (FortiOS). The G models are the current line.", false],
  // More firewalls (owner, 17 Nov 2026): the small and data-centre FortiGates, FortiWiFi, and the other makers hotels use.
  ["Fortinet", "FortiGate 30G / 50G and data-centre 400F / 600F / 900G / 1000F / 1800F", "FG-30G, FG-50G, FG-400F, FG-600F, FG-900G, FG-1000F, FG-1800F", "Firewall", "fortios", "RJ45 or USB-C", 9600, "fortios", "FortiOS, the same as the other FortiGates: the bigger ones are for a large property or a data centre.", false],
  ["Fortinet", "FortiWiFi 40F / 60F / 80F", "FWF-40F, FWF-60F, FWF-80F-2R", "Firewall", "fortios", "RJ45 or USB-C", 9600, "fortios", "A FortiGate with Wi-Fi built in, for a small site (FortiOS).", false],
  ["Check Point", "Quantum Spark 1500 / 1600 / 1800 / 1900 / 2000", "Quantum Spark 1535, Quantum Spark 1555, Quantum Spark 1575, Quantum Spark 1595, Quantum Spark 1600, Quantum Spark 1800, Quantum Spark 1900, Quantum Spark 2000", "Firewall", null, "RJ45 or USB", 115200, "label", "Gaia Embedded, set up in its web page or Infinity Portal. Ask Claude.", false],
  ["Check Point", "Quantum 3600 / 6000 / 7000 / 16000", "Quantum 3600, Quantum 3800, Quantum 6200, Quantum 6400, Quantum 6600, Quantum 6700, Quantum 6900, Quantum 7000, Quantum 16200", "Firewall", null, "RJ45 or USB", 9600, "label", "Gaia (clish) and SmartConsole for the policy. Ask Claude.", false],
  ["SonicWall", "TZ / NSa firewalls", "TZ270, TZ370, TZ470, TZ570, TZ670, NSa 2700, NSa 3700, NSa 4700", "Firewall", null, "RJ45 or USB-C", 115200, "label", "SonicOS, set up in its web page or Network Security Manager. Ask Claude.", false],
  ["WatchGuard", "Firebox T / M", "Firebox T25, Firebox T45, Firebox T85, Firebox M290, Firebox M390, Firebox M590, Firebox M690", "Firewall", null, "RJ45", 115200, "label", "Fireware, set up in Policy Manager, its web page or WatchGuard Cloud. Ask Claude.", false],
  ["Fortinet", "FortiSwitch 100 / 200 / 400 series", "FS-108F-FPOE, FS-124F-POE, FS-148F-FPOE, FS-224E-POE, FS-448E-FPOE", "Access switch", "fortios", "RJ45", 9600, "fortios", "Usually managed from the FortiGate (FortiLink): WiFi & Switch Controller.", false],
  ["MikroTik", "CRS3xx / CRS5xx switches", "CRS326-24G-2S+, CRS328-24P-4S+, CRS354-48P-4S+2Q+, CRS510-8XS-2XQ, CRS518-16XS-2XQ", "Access switch", "mikrotik", "RJ45 or USB-C", 115200, "mikrotik", "RouterOS 7. Some models boot SwOS instead: choose RouterOS.", false],
  ["MikroTik", "Routers hEX / RB5009 / CCR2004 / CCR2116 / CCR2216", "hEX S, RB5009UPr+S+IN, CCR2004-16G-2S+, CCR2116-12G-4S+, CCR2216-1G-12XS-2XQ", "Router", "mikrotik", "RJ45 or USB-C", 115200, "mikrotik", "RouterOS 7 routers, often the hotel Internet edge.", false],
  ["Ubiquiti", "UniFi switches (Lite, Standard, Pro, Pro Max, Enterprise)", "USW-Lite-16-PoE, USW-24-PoE, USW-Pro-24-PoE, USW-Pro-Max-48-PoE, USW-Enterprise-24-PoE", "Access switch", "unifi", "none", null, "app", "Managed in the UniFi Network application.", false],
  ["Ubiquiti", "UniFi gateways", "UCG-Ultra, UCG-Max, UCG-Fiber, UDM-Pro, UDM-SE, UDM-Pro-Max, UXG-Enterprise", "Gateway", "unifi", "none", null, "app", "Router and firewall for a UniFi site.", false],
  ["TP-Link", "Omada switches", "SG2210MP, SG2428P, SG3428MP, SX3832MPP, SG3452XP", "Access switch", "omada", "RJ45 (SG3xxx)", 38400, "app", "Usually managed from the Omada controller; the SG3xxx also has a command line.", false],
  ["TP-Link", "Omada gateways", "ER605, ER707-M2, ER7206, ER8411", "Gateway", "omada", "none", null, "app", "Router and firewall for an Omada site.", false],
  ["Huawei", "CloudEngine S5735 / S5731 / S6730 / S1730S", "S5735-L24P4S-A, S5735-S48P4X, S5731-S24P4X, S6730-H24X6C, S1730S-L24P-A", "Access switch", "huawei", "RJ45 or USB", 9600, "huawei", "VRP command line.", false],
  ["Huawei", "NetEngine AR / eKit routers, HiSecEngine USG firewalls", "AR6120, AR6140, AR720, USG6510F, USG6525F", "Router", "huawei", "RJ45 or USB", 9600, "huawei", "VRP command line (the firewall rules differ: ask Claude).", false],
  ["H3C", "S5130 / S5560 / S6520 switches", "S5130S-28P-EI, S5130S-52P-PWR-EI, S5560X-30F-EI", "Access switch", "comware", "RJ45", 9600, "comware", "Comware command line (the same as HPE FlexNetwork).", false],
  ["Ruijie", "RG-S2910 / RG-S5310 / Reyee RG-NBS", "RG-S2910-24GT4XS-E, RG-S5310-48GT4XS, RG-NBS3200-24GT4XS-P", "Access switch", null, "RJ45", 9600, "label", "Cisco-like command line (RGOS); Reyee models in the Ruijie Cloud app. Ask Claude.", false],
  ["Juniper", "Mist-managed EX", "EX4100-24MP, EX4400-24MP", "Access switch", "junos", "RJ45 or USB", 9600, "junos", "Listed under HPE as well.", false],
  ["Dell", "PowerSwitch N1100 / N2200 / N3200 (OS6)", "N1124P-ON, N1148P-ON, N2224PX-ON, N3248PXE-ON", "Access switch", null, "RJ45 or USB micro-B", 115200, "dellos6", "Dell OS6, close to Cisco commands: ask Claude.", false],
  ["Netgear", "M4250 / M4300 / M4350 (AV Line)", "GSM4248UX, GSM4328PA, XSM4348S", "Access switch", null, "RJ45 or USB-C", 115200, "label", "Common for IPTV and AV; web page or Cisco-like CLI. Ask Claude.", false],
  ["Extreme", "5320 / 5420 / 5520 (Switch Engine)", "5320-24P-8XE, 5420F-48P-4XE, 5520-48W", "Access switch", null, "RJ45 or USB", 115200, "label", "Switch Engine (EXOS) or Fabric Engine; ExtremeCloud IQ. Ask Claude.", false],
  ["Palo Alto Networks", "PA-400 / PA-1400 / PA-3400 / PA-5400", "PA-410, PA-440, PA-450, PA-460, PA-1410, PA-1420, PA-3410, PA-3420, PA-3430, PA-3440, PA-5410, PA-5420, PA-5430", "Firewall", null, "RJ45 or USB-C", 9600, "label", "PAN-OS; set up in the web page or Panorama. Ask Claude.", false],
  ["Sophos", "XGS firewalls", "XGS 87, XGS 88, XGS 107, XGS 108, XGS 116, XGS 126, XGS 136, XGS 2100, XGS 2300, XGS 3100, XGS 3300, XGS 4300, XGS 4500", "Firewall", null, "RJ45 or USB", 38400, "label", "Sophos Firewall, set up in its web page or Sophos Central. Ask Claude.", false],
  // Switch L1–L7 (owner, 18 Nov 2026). L1: hubs, repeaters and media converters just pass the signal on (no MAC table,
  // no VLANs). L2: unmanaged desktop switches (the managed ones are above). L4–L7: load balancers / application
  // delivery controllers that share traffic across servers. Families as published by each maker; check the label.
  ["TP-Link", "Media converters (L1)", "MC100CM, MC110CS, MC200CM, MC210CS, MC220L", "Hub / repeater", null, "none", null, "No login: it isn't managed.", "Copper to fibre: passes the signal on, two ports.", false],
  ["Netgear", "Ethernet hubs (L1)", "EN104TP, EN108TP", "Hub / repeater", null, "none", null, "No login: it isn't managed.", "Classic shared hubs (end of sale): every port hears every frame.", false],
  ["TP-Link", "Unmanaged switches (L2)", "TL-SG105, TL-SG108, TL-SG1016D, TL-SG1024D, TL-SG1048", "Unmanaged switch", null, "none", null, "No login: it isn't managed.", "Plug-and-play, no VLANs.", false],
  ["Netgear", "Unmanaged switches (L2)", "GS305, GS308, GS316, GS324, GS348", "Unmanaged switch", null, "none", null, "No login: it isn't managed.", "Plug-and-play, no VLANs.", false],
  ["F5", "BIG-IP rSeries (L4–L7)", "r2600, r2800, r4600, r4800, r5600, r5800, r10600, r10800", "Load balancer", null, "RJ45", 19200, "label", "Application delivery: load balancing, SSL offload, WAF (BIG-IP TMOS).", false],
  ["F5", "BIG-IP iSeries (L4–L7)", "i2600, i2800, i4600, i4800, i5600, i5800, i7600, i7800", "Load balancer", null, "RJ45", 19200, "label", "Older BIG-IP appliances; rSeries replaces them.", false],
  ["NetScaler", "MPX (L4–L7)", "MPX 5900, MPX 8900, MPX 9100, MPX 15000, MPX 16000", "Load balancer", null, "RJ45", 9600, "label", "Application delivery controller (formerly Citrix ADC).", false],
  ["Fortinet", "FortiADC (L4–L7)", "FAD-120F, FAD-220F, FAD-420F, FAD-1200F, FAD-2200F", "Load balancer", null, "RJ45", 9600, "label", "Application delivery controller managed like FortiOS.", false],
  // Internet gateways (owner, 18 Nov 2026: "Internet gateway has no model"): the ISP's fibre ONT or the hotel's own edge
  // gateway — a WAN port to the internet and LAN ports to the firewall or router.
  ["Huawei", "EchoLife ONT (fibre)", "HG8145V5, HG8245H, EG8145V5, HG8546M", "Internet gateway", null, "none", null, "label", "Fibre ONT from the ISP: the login is on the label.", false],
  ["ZTE", "ONT (fibre)", "F670L, F660, F680", "Internet gateway", null, "none", null, "label", "Fibre ONT from the ISP: the login is on the label.", false],
  ["Ubiquiti", "UniFi gateways", "UCG-Ultra, UCG-Max, UDM-Pro, UDM-SE, UXG-Pro", "Internet gateway", null, "none", null, "label", "UniFi gateway: set up in the UniFi app or controller.", false],
  ["TP-Link", "Omada gateways", "ER605, ER7206, ER8411", "Internet gateway", null, "RJ45", 115200, "label", "Omada VPN gateway, several WAN ports for failover.", false],
  ["Peplink", "Balance (dual WAN)", "Balance 20X, Balance 310X, Balance 380", "Internet gateway", null, "RJ45", 115200, "label", "Joins two or more internet lines.", false],
  // Ruckus (owner, 18 Nov 2026: "Ruckus switch is missing"): ICX switches and the access points hotels use (H-series sit
  // in the room wall plate). Families as Ruckus publishes them; check the label for the exact model.
  ["Ruckus", "ICX 8200 (access)", "ICX8200-C08PF, ICX8200-24P, ICX8200-48P, ICX8200-48PF, ICX8200-24ZP, ICX8200-48ZP2", "Access switch", null, "RJ45 or USB", 9600, "label", "Stackable access switches, PoE (FastIron).", false],
  ["Ruckus", "ICX 7150 (access)", "ICX7150-C08P, ICX7150-C12P, ICX7150-24P, ICX7150-48P, ICX7150-48ZP", "Access switch", null, "RJ45 or USB", 9600, "label", "Compact and campus access, PoE (FastIron).", false],
  ["Ruckus", "ICX 7550 / 7650 (aggregation)", "ICX7550-24P, ICX7550-48P, ICX7550-24F, ICX7650-48P, ICX7650-48F", "Core switch", null, "RJ45 or USB", 9600, "label", "Aggregation and small core, routing (FastIron).", false],
  ["Ruckus", "ICX 7850 (core)", "ICX7850-32Q, ICX7850-48F, ICX7850-48FS", "Core switch", null, "RJ45 or USB", 9600, "label", "Core and data centre switches, 100G uplinks.", false],
  ["Ruckus", "Access points", "R320, R350, R550, R560, R650, R670, R750, R760, R770, R850, H320, H350, H510, H550, T350c, T350d, T670, T750", "Wi-Fi access point", null, "none", null, "label", "Wi-Fi 6 / 6E; H350 and H550 fit a room wall plate and have their own LAN ports.", false],
  // Access points of every brand (owner, 18 Nov 2026: "Aruba AP-503H and AP-505 are missing, add all AP models from all
  // brands"): families as each maker publishes them; the wall-plate (hospitality) ones have room LAN ports.
  ["HPE", "Aruba hospitality (wall plate) access points", "AP-303H, AP-503H, AP-505H", "Wi-Fi access point", null, "micro-USB", 9600, "label", "Fit in the room's wall box; LAN ports for the TV, phone and minibar.", false],
  ["Cisco", "Catalyst 9100 access points", "C9105AXI, C9105AXW (wall plate), C9115AXI, C9117AXI, C9120AXI, C9130AXI, C9136I, C9124AXI (outdoor)", "Wi-Fi access point", null, "RJ45", 9600, "label", "Wi-Fi 6 / 6E, joined to a Catalyst 9800 controller or Embedded Wireless.", false],
  ["Cisco", "Aironet access points (older)", "AIR-AP1815W (wall plate), AIR-AP1832I, AIR-AP1852I, AIR-AP2802I, AIR-AP3802I", "Wi-Fi access point", null, "RJ45", 9600, "label", "Wi-Fi 5, end of sale; still in many hotels.", false],
  ["Cisco", "Meraki MR access points", "MR28, MR36, MR36H (wall plate), MR44, MR46, MR56, MR57, MR78 (outdoor), MR86 (outdoor)", "Wi-Fi access point", null, "none", null, "app", "Cloud-managed in the Meraki dashboard.", false],
  ["Juniper", "Mist access points", "AP12 (wall plate), AP24, AP32, AP34, AP43, AP45, AP47, AP63 (outdoor), AP64 (outdoor)", "Wi-Fi access point", null, "none", null, "app", "Cloud-managed in Juniper Mist.", false],
  ["Extreme", "Access points", "AP302W (wall plate), AP305C, AP310i, AP410C, AP460C, AP3000, AP4000, AP5010, AP5020", "Wi-Fi access point", null, "none", null, "app", "ExtremeCloud IQ managed.", false],
  ["Sophos", "Access points", "AP6 420, AP6 420E, AP6 840, AP6 840E, APX 120, APX 320, APX 530, APX 740", "Wi-Fi access point", null, "none", null, "app", "Managed from Sophos Central or the Sophos Firewall.", false],
  ["Netgear", "Insight access points", "WAX610, WAX615, WAX618, WAX620, WAX625, WAX630E, WAX638E, WAX220, WAX214, WAX218", "Wi-Fi access point", null, "none", null, "app", "Insight cloud or local web setup.", false],
  ["Grandstream", "GWN access points", "GWN7605, GWN7615, GWN7624 (wall plate), GWN7630, GWN7660, GWN7660E, GWN7662, GWN7664, GWN7665, GWN7605LR, GWN7660LR (outdoor)", "Wi-Fi access point", null, "none", null, "app", "GWN.Cloud or GWN Manager.", false],
  ["EnGenius", "Cloud access points", "ECW115, ECW220, ECW230, ECW260, ECW336, ECW536, ECW120, EWS377AP", "Wi-Fi access point", null, "none", null, "app", "EnGenius Cloud managed.", false],
  ["Ruijie", "Reyee access points", "RG-RAP1200(F), RG-RAP1260(G), RG-RAP2200(E), RG-RAP2260(G), RG-RAP2266, RG-RAP6260(G) (outdoor), RG-RAP1200(P) (wall plate)", "Wi-Fi access point", null, "none", null, "app", "Ruijie Cloud or the Reyee app.", false],
  ["Cambium", "cnPilot / XV access points", "XV2-2, XV2-21X, XV2-2T (outdoor), XV3-8, XE3-4, XE5-8, cnPilot e410, cnPilot e430W (wall plate)", "Wi-Fi access point", null, "none", null, "app", "cnMaestro managed.", false],
  ["MikroTik", "Access points", "cAP ax, cAP ac, wAP ax, hAP ax², hAP ax³, Audience", "Wi-Fi access point", "mikrotik", "none", null, "mikrotik", "RouterOS (CAPsMAN for many access points).", false],
  ["Zyxel", "Nebula access points", "NWA50AX, NWA110AX, NWA210AX, WAX510D, WAX610D, WAX630S, WAX640S-6E, WBE660S", "Wi-Fi access point", null, "none", null, "app", "Nebula cloud or standalone.", false],
  ["D-Link", "Nuclias access points", "DBA-X1230P, DBA-X2830P, DBA-1210P, DAP-X2810, DAP-X2850", "Wi-Fi access point", null, "none", null, "app", "Nuclias cloud managed.", false],
  ["Fortinet", "FortiWeb (L7)", "FWB-100F, FWB-400F, FWB-1000F, FWB-3000F", "Web application firewall", null, "RJ45", 9600, "label", "Web application firewall: looks inside web traffic (L7).", false],
  ["Ivanti", "Connect Secure (L5)", "ISA6000, ISA8000, PSA3000, PSA5000, PSA7000", "SSL VPN", null, "RJ45", 9600, "label", "SSL VPN gateway: keeps each user's session (L5). PSA models are the older line.", false],
  ["Kemp", "LoadMaster (L4–L7)", "LM-X3, LM-X15, LM-X25, LM-X40", "Load balancer", null, "RJ45", 115200, "label", "Load balancer with a web console (now part of Progress).", false],
];
export const MODELS = ROWS.map(([vendor, family, models, type, cli, port, baud, login, note, isNew], i) => ({ id: `m${i}`, vendor, family, models, type, cli, port, baud, login: LOGIN[login] || login, note, isNew, name: `${vendor} ${family}` }));
export const VENDOR_NAMES = [...new Set(MODELS.map(m => m.vendor))];
// The names the AI assistant offers.
export const MODEL_NAMES = MODELS.flatMap(m => [m.name, ...String(m.models).split(/,\s*/).slice(0, 2).map(x => `${m.vendor} ${x.replace(/\s*\(.*\)$/, "")}`)]);

// Words a beginner meets, in plain language.
export const GLOSSARY = [
  ["Console cable", "The blue (RJ45 to USB) or USB cable that plugs into the CONSOLE port. It works even when the switch has no address yet, so it is how a new switch is set up."],
  ["Baud rate", "The speed of the console cable. Both ends must match: most switches use 9600; Aruba CX, MikroTik, Dell and some small-business switches use 115200."],
  ["VLAN", "A separate network on the same switches, by number (10 Staff, 20 Guest, 30 IPTV…). Devices in different VLANs can't see each other unless a router or firewall lets them."],
  ["Access port", "A port for one device (a PC, a phone, a printer, an access point without VLANs). It belongs to one VLAN and the device doesn't know about VLANs."],
  ["Trunk port (uplink)", "A port between switches, or to the router or firewall. It carries many VLANs at once; each frame has a tag with its VLAN number."],
  ["Native VLAN", "The one VLAN a trunk carries without a tag. Both ends of the trunk must use the same one."],
  ["Management IP", "The switch's own address, in a management VLAN, so you can reach it by SSH or the web page instead of the console cable."],
  ["Default gateway", "The router or firewall address the switch sends to for anything outside its own network."],
  ["SVI / VLAN interface", "An address on a VLAN inside a switch that routes: it becomes that VLAN's gateway."],
  ["DHCP", "Hands out addresses to devices automatically. Usually the firewall does it; a core switch can too."],
  ["PoE", "Power over the network cable, for phones, access points and cameras. Check the switch's PoE budget (watts) against what you plug in."],
  ["Spanning tree", "Stops loops when switches are cabled in a circle. Edge (portfast) on device ports, and BPDU guard to shut a port if someone plugs a switch into it."],
  ["Save the config", "Most switches lose changes when they restart unless you save (write memory, copy run start, save). Junos needs commit; RouterOS and FortiOS save as you go."],
];
