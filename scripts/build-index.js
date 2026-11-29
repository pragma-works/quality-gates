#!/usr/bin/env node
// Generates index.json from every gate file. Deterministic (no timestamp) so CI can check it is current.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "fs";
import { join, relative, dirname, sep } from "path";
import { fileURLToPath } from "url";
import yaml from "js-yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

function walk(d) {
  const out = [];
  if (!existsSync(d)) return out;
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (e.endsWith(".yaml")) out.push(p);
  }
  return out;
}

const gates = [...walk(join(ROOT, "gates")), ...walk(join(ROOT, "domains"))]
  .map((f) => ({ ...yaml.load(readFileSync(f, "utf8")), path: relative(ROOT, f).split(sep).join("/") }))
  .sort((a, b) => a.id.localeCompare(b.id));

const tags = [...new Set(gates.flatMap((g) => g.tags || []))].sort();
const index = { libraryVersion: pkg.version, gateCount: gates.length, tags, gates };
writeFileSync(join(ROOT, "index.json"), JSON.stringify(index, null, 2) + "\n");
console.log(`index.json written: ${gates.length} gates, ${tags.length} tags`);
