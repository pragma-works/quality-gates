// The three operations behind the MCP tools. No protocol code here, so it can be tested alone.
import { readFileSync, existsSync } from "fs";
import { join, dirname, basename } from "path";
import { fileURLToPath } from "url";
import yaml from "js-yaml";
import { fill, resolveValues } from "../scripts/metrics.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RAW = "https://raw.githubusercontent.com/pragma-works/quality-gates/master/";
export const RUNS = {
  ready: "ships a command that runs as is",
  "needs-tool": "a tool or script must be set up first",
  judgment: "a person decides",
  unclassified: "not stated yet; treat as needs-tool",
};

export function load(root = ROOT) {
  const index = JSON.parse(readFileSync(join(root, "index.json"), "utf8"));
  const tax = (f) => Object.fromEntries(yaml.load(readFileSync(join(root, "taxonomies", f), "utf8")).values.map((v) => [v.id, v]));
  return { index, taxonomies: { hook: tax("hook.yaml"), gsProperty: tax("gs-property.yaml"), kind: tax("kind.yaml"), tag: tax("tag.yaml"), topic: tax("topic.yaml") } };
}

const count = (items) => { const c = {}; for (const v of items.flat().filter(Boolean)) c[v] = (c[v] || 0) + 1; return c; };
const lc = (s) => String(s ?? "").toLowerCase();
const GENERIC = ["ANY", "UNIVERSAL"];
const LABEL = { duplicateOf: "duplicate", variantOf: "variant", partOf: "part" };


// Other gates that cover the same ground: same concern, or linked by relation in either direction.
function relatedTo(index, g) {
  const out = [];
  for (const x of index.gates) {
    if (x.id === g.id) continue;
    const theirs = x.relation?.target === g.id, mine = g.relation?.target === x.id;
    if (!theirs && !mine && !(g.concern && x.concern === g.concern)) continue;
    const how = theirs ? `${x.id} is a ${LABEL[x.relation.type] || x.relation.type} of this gate` : mine ? `this gate is a ${LABEL[g.relation.type] || g.relation.type} of ${x.id}` : "covers the same concern";
    out.push({ id: x.id, how, runs: x.runs, status: x.status, whenToApply: x.agentGuidance?.whenToApply });
  }
  return out;
}

// What can be filtered on, what each value means, and how many gates have it.
export function facets({ index, taxonomies }) {
  const all = index.gates;
  const gates = all.filter((g) => g.status === "approved"); // the gates gates_search returns by default, so counts match

  const withDefs = (counts, defs) => Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([value, n]) => ({ value, gates: n, ...(defs?.[value]?.definition && { meaning: defs[value].definition }) }));
  const tagFacets = {};
  for (const [tag, n] of Object.entries(count(gates.map((g) => g.tags)))) (tagFacets[index.tagFacets[tag] || "other"] ||= []).push({ value: tag, gates: n, ...(taxonomies.tag[tag]?.definition && { meaning: taxonomies.tag[tag].definition }) });
  return {
    note: "Pass these values as filters to gates_search. Counts are for approved gates, the ones searched by default; status lists all. stack takes a tag from tags: gates made for that stack come first, then the ones tagged ANY or UNIVERSAL, which fit every stack.",
    total: gates.length,
    filters: {
      group: withDefs(count(gates.map((g) => g.group))),
      gsProperty: withDefs(count(gates.map((g) => g.gsProperty)), taxonomies.gsProperty),
      hook: withDefs(count(gates.map((g) => g.hook)), taxonomies.hook),
      runs: withDefs(count(gates.map((g) => g.runs)), Object.fromEntries(Object.entries(RUNS).map(([k, v]) => [k, { definition: v }]))),
      kind: withDefs(count(gates.map((g) => g.kind)), taxonomies.kind),
      concern: withDefs(count(gates.map((g) => g.concern))),
      status: withDefs(count(all.map((g) => g.status))),
      stack: tagFacets,
    },
  };
}

export function search({ index }, q = {}) {
  const words = lc(q.text).split(/\s+/).filter(Boolean);
  const status = q.status || "approved";
  const stack = q.stack?.toUpperCase();
  const hits = [];
  for (const g of index.gates) {
    if (status !== "any" && g.status !== status) continue;
    if (q.group && g.group !== q.group) continue;
    if (q.gsProperty && g.gsProperty !== q.gsProperty) continue;
    if (q.runs && g.runs !== q.runs) continue;
    if (q.kind && g.kind !== q.kind) continue;
    if (q.concern && g.concern !== q.concern) continue;
    if (q.hook && ![g.hook].flat().includes(q.hook)) continue;
    let stackMatch;
    if (stack) {
      const t = g.tags.map((x) => x.toUpperCase());
      if (GENERIC.includes(stack) || t.includes(stack)) stackMatch = "specific";
      else if (t.some((x) => GENERIC.includes(x))) stackMatch = "generic";
      else continue;
    }
    let score = 0;
    if (words.length) {
      const head = lc([g.id, g.title].join(" ")), body = lc([g.agentGuidance?.whenToApply, g.description, ...(g.tags || []), ...(g.keywords || [])].join(" "));
      if (!words.every((w) => head.includes(w) || body.includes(w))) continue;
      score = words.reduce((s, w) => s + (head.includes(w) ? 2 : 1), 0);
    }
    hits.push({ g, score, stackMatch });
  }
  const rank = (h) => (h.stackMatch === "generic" ? 1 : 0);
  hits.sort((a, b) => rank(a) - rank(b) || b.score - a.score || a.g.id.localeCompare(b.g.id));
  const limit = Math.min(Math.max(q.limit || 20, 1), 50);
  const used = new Set(Object.keys(q).filter((k) => q[k] !== undefined));
  const narrowBy = {};
  for (const f of ["group", "gsProperty", "hook", "runs", "kind"]) if (!used.has(f)) narrowBy[f] = count(hits.map(({ g }) => g[f]));
  const totalSpecific = hits.filter((h) => h.stackMatch === "specific").length;
  return {
    total: hits.length,
    returned: Math.min(limit, hits.length),
    ...(stack && { totalSpecific, totalGeneric: hits.length - totalSpecific }),
    ...(hits.length > limit && { note: `Showing ${limit} of ${hits.length}.${stack ? ` ${totalSpecific} are made for ${stack}; they come first, then the generic ones (stackMatch).` : ""} Add a filter from narrowBy, or raise limit (max 50).` }),
    gates: hits.slice(0, limit).map(({ g, stackMatch }) => {
      const related = relatedTo(index, g).map((r) => r.id);
      return {
        id: g.id, whenToApply: g.agentGuidance?.whenToApply || (g.description || "").replace(/\s+/g, " ").trim().split(/(?<=\.)\s/)[0],
        group: g.group, gsProperty: g.gsProperty, hook: g.hook, runs: g.runs, ...(g.kind && { kind: g.kind }), tags: g.tags,
        ...(stackMatch && { stackMatch }), ...(related.length && { related }),
      };
    }),
    narrowBy,
  };
}

// One gate in full, with the command filled in. configPath, if given, must be a project's gates.config.yaml.
export function get({ index }, id, configPath) {
  const g = index.gates.find((x) => x.id === id);
  if (!g) return { error: `No gate with id "${id}". Use gates_search to find ids.` };
  let config = null;
  if (configPath) {
    if (basename(configPath) !== "gates.config.yaml") return { error: "configPath must point to a file named gates.config.yaml." };
    if (!existsSync(configPath)) return { error: `No such file: ${configPath}` };
    try { config = yaml.load(readFileSync(configPath, "utf8")); } catch { return { error: "gates.config.yaml is not valid YAML." }; }
  }
  let resolved;
  try { resolved = resolveValues(index.gates, config, id); } catch (e) { return { error: e.message }; }
  const template = g.commandTemplate || g.command;
  return {
    id: g.id, title: g.title, status: g.status, whenToApply: g.agentGuidance?.whenToApply, description: g.description?.replace(/\s+/g, " ").trim(),
    group: g.group, gsProperty: g.gsProperty, hook: g.hook, runs: g.runs, kind: g.kind, tags: g.tags,
    check: g.check, passCriterion: g.passCriterion, failureMessage: g.failureMessage, fixHint: g.fixHint,
    command: template ? fill(template, resolved.values) : undefined,
    metrics: g.metrics?.map((m) => ({ name: m.name, value: resolved.values[m.name], unit: m.unit, source: m.name in resolved.overrides ? "project" : "recommended", recommended: m.recommended })),
    tools: g.tools, relation: g.relation, concern: g.concern, evidence: g.evidence?.replace(/\s+/g, " ").trim(),
    related: relatedTo(index, g),
    path: g.path, url: RAW + g.path,
  };
}
