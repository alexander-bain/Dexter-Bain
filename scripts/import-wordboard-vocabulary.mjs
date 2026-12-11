import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [, , inputPath] = process.argv;
if (!inputPath) {
  throw new Error("Usage: node scripts/import-wordboard-vocabulary.mjs PATH_TO_WORDS_TS");
}
const source = await readFile(resolve(inputPath), "utf8");
const startMarker = "const RAW_WORDS = `\n";
const endMarker = "`;\n\nconst WORD_PARTS";
const start = source.indexOf(startMarker);
const end = source.indexOf(endMarker, start + startMarker.length);

if (start < 0 || end < 0) {
  throw new Error("Could not find the Wordboard vocabulary bank.");
}

const vocabularyRows = source.slice(start + startMarker.length, end).trim();
const rows = vocabularyRows.split("\n");
const ids = new Set();

for (const row of rows) {
  const fields = row.split("|");
  if (fields.length !== 4) throw new Error(`Invalid vocabulary row: ${row}`);
  const [word, part, definition, difficulty] = fields;
  const id = word.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (
    !id || ids.has(id) || !word || !definition ||
    !["noun", "verb", "adjective", "adverb"].includes(part) ||
    !["1", "2", "3"].includes(difficulty)
  ) {
    throw new Error(`Invalid vocabulary entry: ${row}`);
  }
  ids.add(id);
}

const hash = createHash("sha256").update(vocabularyRows).digest("hex");
const output = `// Generated from the production Wordboard vocabulary bank.\n// Source SHA-256: ${hash}\n\nconst vocabularyRows = ${JSON.stringify(vocabularyRows)};\n\nexport const WORDBOARD_VOCABULARY = new Map(\n  vocabularyRows.split("\\n").map((row) => {\n    const [word, part, definition] = row.split("|");\n    const id = word.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");\n    return [id, { id, word, part, definition }];\n  }),\n);\n\nexport const WORDBOARD_VOCABULARY_SIZE = WORDBOARD_VOCABULARY.size;\n`;

await writeFile(new URL("../wordboard-vocabulary.js", import.meta.url), output);
console.log(`Wrote ${rows.length} Wordboard words (${hash.slice(0, 12)}).`);
