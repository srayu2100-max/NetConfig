// The small pieces the NCCM tabs share.
import { saveDocAsk } from "../../pdf/store";
import { P } from "../shared";
const sevColor = { high: ["#7f1d1d", "#fecaca"], medium: ["#713f12", "#fde68a"], low: ["#1e3a5f", "#bfdbfe"] };
export const Pill = ({ s, children = null }) => { const [bg, fg] = sevColor[s] || ["#262d31", "#cbd3d8"]; return <span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: bg, color: fg }}>{children || s}</span>; };
export const Card = ({ children, className = "", id = undefined }) => <div id={id} className={`rounded-lg p-3 ${className}`} style={{ background: P.panel, border: `1px solid ${P.line}` }}>{children}</div>;
export const Code = ({ children, id = undefined }) => <pre id={id} className="text-[11px] font-mono rounded-md p-2 whitespace-pre-wrap" style={{ background: P.term, border: `1px solid ${P.line}` }}>{children}</pre>;
export const download = async (name: string, text: string, type = "text/csv") => { try { await saveDocAsk(new File([text], name, { type })); } catch (e) {} };
