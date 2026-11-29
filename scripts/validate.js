#!/usr/bin/env node
// Validates every gate file. Exit 1 on any error. Warnings do not fail the run.
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { join, relative, dirname, basename, sep } from "path";
import { fileURLToPath } from "url";
import yaml from "js-yaml";
import Ajv from "ajv";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(readFileSync(join(ROOT, "schema.json"), "utf8"));
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

// Text that must never appear in a gate: absolute paths, e-mail addresses, internal ticket ids,
// and the names of retired tooling. Client and employer names are checked by the maintainers.
const FORBIDDEN = [
  [/[A-Za-z]:\\(Users|workspace)\\/i, "absolute Windows path"],
  [/\/(home|Users)\/[a-z0-9._-]+\//i, "absolute home path"],
  [/\b[a-z0-9._%+-]+@(?!example\.com|test\.com)[a-z0-9.-]+\.[a-z]{2,}\b/i, "e-mail address"],
  [/\bDELTA-\d+/i, "internal ticket id"],
  [/forgecraft/i, "retired tool name"],
];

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

const files = [...walk(join(ROOT, "gates")), ...walk(join(ROOT, "domains"))];
const errors = [], warnings = [], ids = new Map();

for (const f of files) {
  const rel = relative(ROOT, f).split(sep).join("/");
  const raw = readFileSync(f, "utf8");
  let g;
  try { g = yaml.load(raw); } catch (e) { errors.push(`${rel}: invalid YAML (${e.message})`); continue; }
  if (!validate(g)) {
    for (const e of validate.errors) errors.push(`${rel}: ${e.instancePath || "(root)"} ${e.message}`);
    continue;
  }
  if (basename(f, ".yaml") !== g.id) errors.push(`${rel}: file name must equal id "${g.id}"`);
  if (ids.has(g.id)) errors.push(`${rel}: id "${g.id}" is also used in ${ids.get(g.id)}`);
  ids.set(g.id, rel);
  for (const [re, what] of FORBIDDEN) if (re.test(raw)) errors.push(`${rel}: contains ${what}`);
  if (g.status === "approved" && !g.evidence) warnings.push(`${rel}: approved without evidence`);
  if (g.status === "deprecated" && !g.deprecationReason) errors.push(`${rel}: deprecated gates need deprecationReason`);
}
for (const f of files) {
  try {
    const g = yaml.load(readFileSync(f, "utf8"));
    if (g?.supersededBy && !ids.has(g.supersededBy)) errors.push(`${relative(ROOT, f)}: supersededBy "${g.supersededBy}" does not exist`);
  } catch { /* reported above */ }
}

for (const w of warnings) console.warn(`warning: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`\n${errors.length} error(s) in ${files.length} gate file(s).`);
  process.exit(1);
}
console.log(`ok: ${files.length} gates valid (${warnings.length} warning(s)).`);
