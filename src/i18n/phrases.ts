// NetConfig's screen language (owner, 6 Dec 2026: keep Talio's Thai, Lao, French and Chinese, with a language choice
// in Settings). The English text is the key; i18n/dom.ts swaps the text on the screen. The phrase lists are the ones
// NetConfig used inside Talio, written by Claude, to be read by a native speaker of each language.
import { la } from "./la";
import { th } from "./th";
import { fr } from "./fr";
import { zh } from "./zh";
import { EXTRA } from "./extra";
export const PH: Record<string, Record<string, string>> = { la: { ...EXTRA.la, ...la }, th: { ...EXTRA.th, ...th }, fr: { ...EXTRA.fr, ...fr }, zh: { ...EXTRA.zh, ...zh } };
// A phrase written "Text@netconfig" in the lists is NetConfig's own wording of a word used differently elsewhere.
export const pick = (d, s) => d[s + "@netconfig"] || d[s];
