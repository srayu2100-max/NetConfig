// The language NetConfig's screens are shown in, kept on this computer (Settings › Select System Language).
export const LANGS: [string, string][] = [["en", "English"], ["la", "ພາສາລາວ (Lao)"], ["th", "ไทย (Thai)"], ["fr", "Français (French)"], ["zh", "中文 (Chinese)"]];
const KEY = "netconfig.lang";
export const getLang = (): string => { try { const l = localStorage.getItem(KEY) || "en"; return LANGS.some(x => x[0] === l) ? l : "en"; } catch (e) { return "en"; } };
export const setLang = (l: string) => { try { localStorage.setItem(KEY, l); } catch (e) {} try { window.dispatchEvent(new Event("netconfig:lang")); } catch (e) {} };
