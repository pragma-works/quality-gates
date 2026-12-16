import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { load, facets, search, get } from "../gates-core.js";

const data = load();

test("facets lists the filters with counts and meanings", () => {
  const f = facets(data);
  assert.equal(f.total, data.index.gates.length);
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
