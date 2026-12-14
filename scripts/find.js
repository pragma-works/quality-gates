#!/usr/bin/env node
// Search the library from the command line. Reads index.json (run `npm run build` first if you changed a gate).
// Usage: npm run find -- [--text word] [--stack TAG] [--property name] [--group name] [--hook name]
//                        [--runs ready|needs-tool|judgment|unclassified] [--concern name]
//                        [--kind mechanical|judgment|hybrid] [--cost low|medium|high] [--status approved]
//                        [--model small-local|mid|frontier] [--json]
// Gates tagged ANY always match a --stack filter. --model hides gates marked as possibly redundant for that class.
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const index = JSON.parse(readFileSync(join(ROOT, "index.json"), "utf8"));

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--json") opt.json = true;
  else if (args[i].startsWith("--")) opt[args[i].slice(2)] = args[++i];
}

const lc = (s) => String(s ?? "").toLowerCase();
const hits = index.gates.filter((g) => {
  if (opt.text) {
    const hay = lc([g.id, g.title, g.description, ...(g.tags || []), ...(g.keywords || [])].join(" "));
    if (!opt.text.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  if (opt.stack) {
    const t = (g.tags || []).map((x) => x.toUpperCase());
    if (!(t.includes(opt.stack.toUpperCase()) || t.includes("ANY") || t.includes("UNIVERSAL"))) return false;
  }
  if (opt.property && g.gsProperty !== opt.property) return false;
  if (opt.group && g.group !== opt.group) return false;
  if (opt.runs && g.runs !== opt.runs) return false;
  if (opt.concern && g.concern !== opt.concern) return false;
  if (opt.hook && ![g.hook].flat().includes(opt.hook)) return false;
  if (opt.kind && g.kind !== opt.kind) return false;
  if (opt.cost && g.cost !== opt.cost) return false;
  if (opt.status && g.status !== opt.status) return false;
  if (opt.model && (g.modelApplicability?.mayBeRedundantFor || []).includes(opt.model)) return false;
  return true;
});

if (opt.json) console.log(JSON.stringify(hits.map((g) => g.id)));
else {
  for (const g of hits) console.log(`${g.id}  [${g.gsProperty}, ${[g.hook].flat().join("+")}, ${g.runs}${g.kind ? ", " + g.kind : ""}${g.cost ? ", cost " + g.cost : ""}]  ${g.title}`);
  console.log(`\n${hits.length} of ${index.gateCount} gates`);
}
