#!/usr/bin/env node
// Validates every gate file. Exit 1 on any error. Warnings do not fail the run.
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { join, relative, dirname, basename, sep } from "path";
import { fileURLToPath } from "url";
import yaml from "js-yaml";
import Ajv from "ajv";
import { metricErrors } from "./metrics.js";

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

// Controlled vocabularies: taxonomies/*.yaml. A gate may only use values listed there.
const TAX = {};
for (const f of readdirSync(join(ROOT, "taxonomies")).filter((x) => x.endsWith(".yaml"))) {
  const t = yaml.load(readFileSync(join(ROOT, "taxonomies", f), "utf8"));
  const seen = new Set();
  for (const v of t.values) {
    if (seen.has(v.id)) { console.error(`error: taxonomies/${f}: duplicate id "${v.id}"`); process.exit(1); }
    seen.add(v.id);
    if (!v.definition) { console.error(`error: taxonomies/${f}: "${v.id}" has no definition`); process.exit(1); }
    if (v.status === "deprecated" && !v.replacedBy && f !== "tag.yaml") { console.error(`error: taxonomies/${f}: deprecated "${v.id}" needs replacedBy`); process.exit(1); }
  }
  TAX[basename(f, ".yaml")] = new Map(t.values.map((v) => [v.id, v]));
}
// Open lists: a new value is a warning, so a team never waits for approval to label its stack.
const OPEN = new Set(["tag", "concern"]);
function checkTax(rel, taxName, value, field) {
  const e = TAX[taxName].get(value);
  if (!e && OPEN.has(taxName)) warnings.push(`${rel}: new ${field} "${value}"; a maintainer will add it to taxonomies/${taxName}.yaml or map it`);
  else if (!e) errors.push(`${rel}: ${field} "${value}" is not in taxonomies/${taxName}.yaml (add it there with a definition, or use an existing value)`);
  else if (e.status === "deprecated") warnings.push(`${rel}: ${field} "${value}" is deprecated${e.replacedBy ? "; use " + e.replacedBy : ""}`);
}

const files = [...walk(join(ROOT, "gates")), ...walk(join(ROOT, "domains"))];
const errors = [], warnings = [], ids = new Map(), relations = new Map();
let unclassified = 0, noWhen = 0;

for (const f of files) {
  const rel = relative(ROOT, f).split(sep).join("/");
  const raw = readFileSync(f, "utf8");
  let g;
  try { g = yaml.load(raw); } catch (e) { errors.push(`${rel}: invalid YAML (${e.message})`); continue; }
  if (!validate(g)) {
    for (const e of validate.errors) errors.push(`${rel}: ${e.instancePath || "(root)"} ${e.message}`);
    continue;
  }
  checkTax(rel, "gs-property", g.gsProperty, "gsProperty");
  if (g.phase) checkTax(rel, "phase", g.phase, "phase");
  for (const h of [g.hook].flat()) checkTax(rel, "hook", h, "hook");
  if (g.concern) checkTax(rel, "concern", g.concern, "concern");
  if (g.relation) relations.set(g.id, { rel, ...g.relation, status: g.status });
  checkTax(rel, "status", g.status, "status");
  checkTax(rel, "topic", g.category, "category");
  if (g.implementation) checkTax(rel, "implementation", g.implementation, "implementation");
  if (g.kind) checkTax(rel, "kind", g.kind, "kind");
  if (g.cost) checkTax(rel, "cost", g.cost, "cost");
  for (const t of g.tags || []) checkTax(rel, "tag", t, "tag");
  // A gate fits every stack or it does not: ANY/UNIVERSAL next to a language, runtime or framework tag makes the stack search show it everywhere.
  const tags = g.tags || [];
  if (tags.some((t) => t === "ANY" || t === "UNIVERSAL") && tags.some((t) => ["language", "runtime", "framework"].includes(TAX.tag.get(t)?.facet)))
    errors.push(`${rel}: tags mix ANY or UNIVERSAL with a language, runtime or framework tag; keep the specific tags, or ANY alone`);
  for (const t of g.projectTypes || []) checkTax(rel, "project-type", t, "projectTypes");
  for (const e of metricErrors(g)) errors.push(`${rel}: ${e}`);
  if (!g.kind && !g.command && !g.implementation) unclassified++;
  if (g.status === "approved" && !g.agentGuidance?.whenToApply) noWhen++;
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

for (const [id, r] of relations) {
  if (!ids.has(r.target)) errors.push(`${r.rel}: relation target "${r.target}" does not exist`);
  if (r.type === "duplicateOf" && r.status === "approved") warnings.push(`${r.rel}: approved but marked as a duplicate; merge it or deprecate it`);
  const seen = new Set([id]);
  for (let t = r.target; t; t = relations.get(t)?.target) {
    if (seen.has(t)) { errors.push(`${r.rel}: relation loops back to "${t}"`); break; }
    seen.add(t);
  }
}
if (noWhen) warnings.push(`${noWhen} approved gates have no agentGuidance.whenToApply ("Use when ..."), so an assistant cannot tell when they fit`);
if (unclassified) warnings.push(`${unclassified} gates do not say whether they run alone or need judgment (no command, implementation or kind)`);
for (const w of warnings) console.warn(`warning: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`\n${errors.length} error(s) in ${files.length} gate file(s).`);
  process.exit(1);
}
console.log(`ok: ${files.length} gates valid (${warnings.length} warning(s)).`);
