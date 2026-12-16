import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { fileURLToPath } from "url";

const server = fileURLToPath(new URL("../server.js", import.meta.url));

test("the server lists three read-only tools and answers calls", async () => {
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server] }));
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["gates_facets", "gates_get", "gates_search"]);
    for (const t of tools) assert.equal(t.annotations?.readOnlyHint, true, t.name);

    const facets = await client.callTool({ name: "gates_facets", arguments: {} });
    assert.ok(facets.structuredContent.filters.hook.length > 5);

    const found = await client.callTool({ name: "gates_search", arguments: { stack: "TYPESCRIPT", runs: "ready", hook: "pre-commit" } });
    assert.ok(found.structuredContent.total > 0);

    const one = await client.callTool({ name: "gates_get", arguments: { id: found.structuredContent.gates[0].id } });
    assert.ok(one.structuredContent.passCriterion);

    const bad = await client.callTool({ name: "gates_get", arguments: { id: "nope" } });
    assert.equal(bad.isError, true);

    const invalid = await client.callTool({ name: "gates_search", arguments: { runs: "sometimes" } });
    assert.equal(invalid.isError, true);
  } finally {
    await client.close();
  }
});
