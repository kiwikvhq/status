// Sets or clears the note at the top of the page (note.json in the data
// folder given as the first argument). An empty message clears it.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const [, , dir = "data"] = process.argv;
const en = (process.env.NOTE_EN ?? "").trim().slice(0, 500);
const id = (process.env.NOTE_ID ?? "").trim().slice(0, 500);
const level = ["info", "warning", "outage"].includes(process.env.NOTE_LEVEL) ? process.env.NOTE_LEVEL : "info";
const note = en || id ? { at: new Date().toISOString(), level, message: { en: en || id, id: id || en } } : null;
await writeFile(join(dir, "note.json"), JSON.stringify(note, null, 1) + "\n");
console.log(note ? `Note set (${level}).` : "Note cleared.");
