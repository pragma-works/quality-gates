import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { load, facets, search, get } from "../gates-core.js";

const data = load();

test("facets lists the filters with counts and meanings", () => {
  const f = facets(data);
  assert.equal(f.total, data.index.gates.filter((g) => g.status === "approved").length);
  assert.ok(f.filters.hook.find((h) => h.value === "pre-commit")?.meaning);
  assert.ok(f.filters.stack.language?.length);
});
test("search combines filters with AND and defaults to approved", () => {
  const r = search(data, { stack: "typescript", hook: "pre-commit", runs: "ready" });
  assert.ok(r.total > 0);
  for (const g of r.gates) { assert.equal(g.runs, "ready"); assert.ok([g.hook].flat().includes("pre-commit")); }
  assert.ok(search(data, {}).total < search(data, { status: "any" }).total);
});
test("a stack filter keeps gates tagged ANY", () => {
  assert.ok(search(data, { stack: "RUST", status: "any" }).gates.some((g) => g.tags.includes("ANY") || g.tags.includes("UNIVERSAL")));
});
test("search says how to narrow a long result", () => {
  const r = search(data, { limit: 5 });
  assert.ok(r.note && r.narrowBy.group && r.narrowBy.runs);
});
test("every result says when the gate fits", () => {
  for (const g of search(data, { status: "any", limit: 50 }).gates) assert.ok(g.whenToApply, g.id);
});
test("get fills in the project's number and says where it came from", () => {
  const dir = mkdtempSync(join(tmpdir(), "gates-"));
  const cfg = join(dir, "gates.config.yaml");
  writeFileSync(cfg, "gates:\n  file-length-max-300:\n    max-lines: 450\n");
  const g = get(data, "file-length-max-300", cfg);
  assert.match(g.command, /limit 450/);
  assert.equal(g.metrics[0].source, "project");
  assert.equal(get(data, "file-length-max-300").metrics[0].source, "recommended");
});
test("get refuses any file that is not a gates.config.yaml", () => {
  assert.match(get(data, "file-length-max-300", join(tmpdir(), "secrets.yaml")).error, /gates\.config\.yaml/);
});
test("an unknown id is an error the assistant can read", () => {
  assert.match(get(data, "nope").error, /gates_search/);
});

// Added after the second assistant experiment (2026-12-16), which showed three defects the tests above did not catch.
test("facet counts are what a search with that filter returns", () => {
  const f = facets(data);
  assert.equal(f.total, search(data, {}).total);
  for (const name of ["hook", "group", "gsProperty", "runs", "kind", "concern"]) {
    for (const { value, gates } of f.filters[name]) assert.equal(search(data, { [name]: value }).total, gates, `${name}=${value}`);
  }
});
test("a stack search lists the gates made for that stack before the generic ones", () => {
  const r = search(data, { stack: "TYPESCRIPT", limit: 50 });
  assert.ok(r.totalSpecific > 0 && r.totalGeneric > 0);
  assert.equal(r.totalSpecific + r.totalGeneric, r.total);
  const kinds = r.gates.map((g) => g.stackMatch);
  assert.ok(kinds.every((k) => k === "specific" || k === "generic"));
  assert.deepEqual(kinds, [...kinds].sort((a, b) => (a === b ? 0 : a === "specific" ? -1 : 1)));
  const first = search(data, { stack: "TYPESCRIPT" }); // default page of 20
  assert.ok(r.totalSpecific <= 20, "the check below assumes the specific gates fit in one default page");
  assert.equal(first.gates.filter((g) => g.stackMatch === "specific").length, r.totalSpecific);
});
test("a gate lists the other gates that cover the same concern", () => {
  const linked = data.index.gates.filter((g) => g.relation?.target);
  assert.ok(linked.length > 0);
  for (const g of linked) {
    assert.ok(get(data, g.relation.target).related.some((x) => x.id === g.id), `${g.relation.target} should list ${g.id}`);
    assert.ok(get(data, g.id).related.some((x) => x.id === g.relation.target));
  }
  const hit = search(data, { text: "audit" }).gates.find((x) => x.id === "dependency-audit");
  assert.ok(hit.related.includes("npm-audit-no-high-cve"));
});
