#!/usr/bin/env node
// Generates index.json from every gate file. Deterministic (no timestamp) so CI can check it is current.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "fs";
import { join, relative, dirname, sep } from "path";
import { fileURLToPath } from "url";
import yaml from "js-yaml";
import { fill, recommendedValues } from "./metrics.js";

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

const tagTable = yaml.load(readFileSync(join(ROOT, "taxonomies", "tag.yaml"), "utf8")).values;
const tagFacets = Object.fromEntries(tagTable.map((t) => [t.id, t.facet]));
const tags = [...new Set(gates.flatMap((g) => g.tags || []))].sort();
// Each gate also gets its tags grouped by facet, so a search can ask for "language" or "framework" separately.
for (const g of gates) {
  const facets = {};
  for (const t of g.tags || []) (facets[tagFacets[t] || "other"] ||= []).push(t);
  g.facets = facets;
}
const topics = yaml.load(readFileSync(join(ROOT, "taxonomies", "topic.yaml"), "utf8")).values;
const groupOf = Object.fromEntries(topics.map((t) => [t.id, t.group]));
// runs says who decides: a shipped command, a tool to wire, a person, or not stated yet.
// A command that calls ./scripts/... needs a script the project must write, so it is not ready.
for (const g of gates) {
  g.group = groupOf[g.category] || "other";
  g.runs = g.kind === "judgment" || (!g.kind && g.implementation === "process") ? "judgment"
    : g.command && !/\.\/scripts\//.test(g.command) ? "ready" : g.implementation || g.kind ? "needs-tool" : "unclassified";
}
// command is runnable as published (recommended numbers); commandTemplate keeps the placeholders.
for (const g of gates) {
  if (!g.command?.includes("{{")) continue;
  g.commandTemplate = g.command;
  g.command = fill(g.command, recommendedValues(g));
}
const runs = {};
for (const g of gates) runs[g.runs] = (runs[g.runs] || 0) + 1;
const index = { libraryVersion: pkg.version, gateCount: gates.length, runs, tags, tagFacets, gates };
writeFileSync(join(ROOT, "index.json"), JSON.stringify(index, null, 2) + "\n");

// index-slim.json: what an assistant needs to choose gates (about 13k tokens). It then reads the one gate file at "path".
const firstSentence = (t = "") => {
  const s = t.replace(/\s+/g, " ").trim().split(/(?<=\.)\s/)[0];
  return s.length > 160 ? s.slice(0, 157).trimEnd() + "..." : s;
};
const hookTable = yaml.load(readFileSync(join(ROOT, "taxonomies", "hook.yaml"), "utf8")).values;
const slim = {
  libraryVersion: pkg.version,
  gateCount: gates.length,
  note: "Choose from here, then read the gate file at path before recommending it. Keep status approved unless the person asks for proposed. A gate tagged ANY or UNIVERSAL fits every stack. runs: ready = ships a command that runs as is; needs-tool = a tool or script must be set up; judgment = a person decides; unclassified = not stated yet, treat as needs-tool. A gate with relation is a variant or part of another; prefer the broader one unless the project uses the variant's tool.",
  hooks: Object.fromEntries(hookTable.map((h) => [h.id, h.definition])),
  tags,
  gates: gates.map((g) => ({
    id: g.id, ...(g.agentGuidance?.whenToApply ? { whenToApply: g.agentGuidance.whenToApply } : { summary: firstSentence(g.description) }), path: g.path, status: g.status,
    gsProperty: g.gsProperty, group: g.group, tags: g.tags, hook: g.hook, runs: g.runs,
    ...(g.kind && { kind: g.kind }), ...(g.concern && { concern: g.concern }),
    ...(g.relation && { relation: `${g.relation.type}:${g.relation.target}` }),
    ...(g.metrics && { metrics: Object.fromEntries(g.metrics.map((m) => [m.name, m.recommended])) }),
  })),
};
writeFileSync(join(ROOT, "index-slim.json"), JSON.stringify(slim) + "\n");
console.log(`index.json written: ${gates.length} gates, ${tags.length} tags`);
