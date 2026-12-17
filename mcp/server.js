#!/usr/bin/env node
// Read-only MCP server over the quality gates index. It runs on the person's machine over stdio and sends nothing anywhere.
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import { load, facets, search, get } from "./gates-core.js";

const data = load();
const READ_ONLY = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };
const reply = (result) => ({
  content: [{ type: "text", text: JSON.stringify(result) }],
  structuredContent: result,
  ...(result.error && { isError: true }),
});

function createServer() {
  const server = new McpServer({ name: "quality-gates", version: "0.1.0" });

  server.registerTool("gates_facets", {
    title: "What gates can be filtered by",
    description: "Call this first. Lists every filter of the quality gates library (area, GS property, moment it runs, who decides, technology tags) with what each value means and how many gates have it. Use the values it returns in gates_search.",
    annotations: READ_ONLY,
  }, async () => reply(facets(data)));

  server.registerTool("gates_search", {
    title: "Search quality gates",
    description: "Find quality gates that fit a project. Each result says when the gate fits (whenToApply). Filters combine with AND. With stack set, gates made for that stack come first (stackMatch: specific), then the ones tagged ANY or UNIVERSAL, which fit every stack (generic); totalSpecific and totalGeneric say how many of each, and the list is cut at limit, so raise it or narrow it. A result with related lists other gates that cover the same ground. Only approved gates unless status is set. Read a gate with gates_get before recommending it.",
    inputSchema: z.object({
      text: z.string().optional().describe("Words to look for in the id, title, whenToApply, description and tags"),
      stack: z.string().optional().describe("A technology tag from gates_facets, for example TYPESCRIPT or PYTHON"),
      group: z.string().optional().describe("Area, from gates_facets"),
      gsProperty: z.string().optional().describe("GS property, from gates_facets"),
      hook: z.string().optional().describe("Moment the check runs, from gates_facets, for example pre-commit"),
      runs: z.enum(["ready", "needs-tool", "judgment", "unclassified"]).optional().describe("ready = ships a command that runs as is"),
      kind: z.enum(["mechanical", "judgment", "hybrid"]).optional().describe("Who decides pass or fail"),
      concern: z.string().optional().describe("What the gate is about, from gates_facets"),
      status: z.enum(["approved", "proposed", "any"]).optional().describe("Defaults to approved"),
      limit: z.number().int().min(1).max(50).optional().describe("Defaults to 20"),
    }),
    annotations: READ_ONLY,
  }, async (q) => reply(search(data, q)));

  server.registerTool("gates_get", {
    title: "Read one quality gate",
    description: "Return one gate in full: what it checks, the pass criterion, and the command with its numbers filled in. related lists the gates that overlap it; if the project uses the tool a variant is built for and that variant ships a command (runs: ready), recommend the variant. Numbers are recommendations; pass the path to the project's gates.config.yaml as configPath to use the project's own. This tool never runs the command.",
    inputSchema: z.object({
      id: z.string().describe("Gate id from gates_search"),
      configPath: z.string().optional().describe("Absolute path to the project's gates.config.yaml"),
    }),
    annotations: READ_ONLY,
  }, async ({ id, configPath }) => reply(get(data, id, configPath)));

  return server;
}

void serveStdio(createServer);
console.error("quality-gates MCP server running on stdio");
