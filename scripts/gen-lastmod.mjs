// Writes lib/lastmod.json: { "<repo path>": "<ISO date of last commit touching it>" }
// for every app/**/page.tsx. Run after changing a page, then commit the JSON:
//   node scripts/gen-lastmod.mjs
// Needs full git history (run locally, not on Vercel's shallow clone).
import { execSync } from "child_process";
import fs from "fs";

const files = execSync("git ls-files 'app/**/page.tsx' 'app/page.tsx'", { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);

const out = {};
for (const f of files) {
  const iso = execSync(`git log -1 --format=%cI -- "${f}"`, { encoding: "utf8" }).trim();
  if (iso) out[f] = new Date(iso).toISOString();
}
fs.writeFileSync("lib/lastmod.json", JSON.stringify(out, null, 2) + "\n");
console.log(`lib/lastmod.json: ${Object.keys(out).length} entries`);
