// Saving a file the person asked for (exported sessions, an .rdp file, a Wi-Fi report): the computer's own Save
// dialog in the desktop app (lib/files.ts). Answers { name } once saved, or null when the person cancelled.
import { S } from "../lib/live";
export async function saveDocAsk(file: File, _opts: any = {}) { const name = await S.downloads.save({ filename: file.name, data: file }); return name ? { name } : null; }
export const saveDoc = saveDocAsk;
