// NetConfig's one look (clean-up, 20 Dec 2026): every screen and tool takes its colours and its button and box styles
// from here, instead of each file keeping its own copy (13 files had one, in two different sets of greys).
export const P = {
  bg: "#121417",      // the page
  panel: "#16191c",   // a panel or section on the page
  card: "#1a1d21",    // a card in a list (Tools, Home)
  line: "#2c3036",    // borders
  text: "#E6E8EB", muted: "#A4ABB5",
  inp: "#0f1113",     // inside a text box
  term: "#0b0d0f",    // a terminal or command output
  accent: "#2fb36d", sel: "#1d4ed8",
};
const box = "nc2-in h-8 rounded px-2.5 text-xs";
export const btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium";
export const btnSm = "nc2-btn inline-flex items-center gap-1.5 h-7 px-2.5 rounded text-[11px] font-medium";
export const pri = "nc2-btn nc2-pri inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium";
export const go = "h-8 px-4 rounded text-white text-xs font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5 disabled:opacity-50";
export const inp = `${box} mono`;            // a box for an address or a command
export const inpWide = `${box} w-full mono`; // the same, as wide as its column
export const inpText = box;                  // a box for words
