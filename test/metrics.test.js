import { test } from "node:test";
import assert from "node:assert/strict";
import { fill, metricErrors, resolveValues } from "../scripts/metrics.js";

const gates = [
  { id: "size", command: "check {{max-lines}}", metrics: [{ name: "max-lines", recommended: 300 }] },
  { id: "audit", metrics: [{ name: "level", recommended: "high", allowed: ["low", "high"] }] },
];
const config = (id, set) => ({ gates: { [id]: set } });

test("without a config the recommended number is used", () => {
  assert.equal(fill(gates[0].command, resolveValues(gates, null, "size").values), "check 300");
});
test("the project's number wins", () => {
  const { values } = resolveValues(gates, config("size", { "max-lines": 450 }), "size");
  assert.equal(fill(gates[0].command, values), "check 450");
});
test("a value that is not a number or a listed word never reaches the shell", () => {
  assert.throws(() => resolveValues(gates, config("size", { "max-lines": "1; rm -rf ." }), "size"), /must be a number/);
  assert.throws(() => resolveValues(gates, config("audit", { level: "$(whoami)" }), "audit"), /must be one of/);
});
test("a typo in the config is an error, not a silent default", () => {
  assert.throws(() => resolveValues(gates, config("sise", {}), "size"), /no gate/);
  assert.throws(() => resolveValues(gates, config("size", { "max-line": 1 }), "size"), /no metric/);
});
test("a placeholder without a metric is rejected", () => {
  assert.equal(metricErrors({ command: "x {{nope}}" }).length, 1);
});
