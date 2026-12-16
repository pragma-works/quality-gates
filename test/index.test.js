import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

const full = JSON.parse(readFileSync(new URL("../index.json", import.meta.url), "utf8"));
const slim = JSON.parse(readFileSync(new URL("../index-slim.json", import.meta.url), "utf8"));

test("the slim index lists every gate once", () => {
  assert.deepEqual(slim.gates.map((g) => g.id), full.gates.map((g) => g.id));
});
test("the slim index stays small enough for an assistant to read whole", () => {
  assert.ok(JSON.stringify(slim).length < 60000, "index-slim.json grew past 60 KB; drop a field");
});
test("every slim entry says when it fits or what it checks", () => {
  for (const g of slim.gates) assert.ok(g.whenToApply || g.summary, g.id);
});
test("every slim entry points at an existing gate file", () => {
  for (const g of slim.gates) assert.ok(g.path.endsWith(`${g.id}.yaml`), g.id);
});
