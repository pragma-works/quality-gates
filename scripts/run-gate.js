#!/usr/bin/env node
// Run one gate with the numbers this project chose. Call it from the project root:
//   node <library>/scripts/run-gate.js <gate-id> [--config gates.config.yaml] [--print]
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";
import yaml from "js-yaml";
import { fill, resolveValues } from "./metrics.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const print = args.includes("--print");
const at = args.indexOf("--config");
const configPath = at >= 0 ? args[at + 1] : "gates.config.yaml";
const id = args.find((a, i) => !a.startsWith("--") && !(at >= 0 && i === at + 1));

function stop(message) {
  console.error(message);
  process.exit(2);
}
if (!id) stop("usage: run-gate.js <gate-id> [--config file] [--print]");
if (at >= 0 && !existsSync(configPath)) stop(`no such file: ${configPath}`);

const { gates } = JSON.parse(readFileSync(join(ROOT, "index.json"), "utf8"));
let resolved;
try {
  resolved = resolveValues(gates, existsSync(configPath) ? yaml.load(readFileSync(configPath, "utf8")) : null, id);
} catch (e) {
  stop(e.message);
}
const { gate, values, overrides } = resolved;
const template = gate.commandTemplate || gate.command;

for (const m of gate.metrics || []) {
  const source = m.name in overrides ? `yours; recommended ${m.recommended}` : "recommended";
  console.log(`${m.name} = ${values[m.name]}${m.unit ? " " + m.unit : ""} (${source})`);
  if (template && !template.includes(`{{${m.name}}}`))
    console.log(`  not passed to the command: set it in the tool's own configuration`);
}
if (!template) {
  console.log(`\n${id} has no command. Check it with:\n${gate.check}`);
  process.exit(print ? 0 : 2);
}
const command = fill(template, values);
console.log(`\n$ ${command}`);
if (print) process.exit(0);

// The commands are written for a POSIX shell; on Windows that is Git Bash, not the WSL launcher.
const gitBash = "C:\\Program Files\\Git\\bin\\bash.exe";
const shell = process.env.GATE_SHELL || (process.platform === "win32" && existsSync(gitBash) ? gitBash : "bash");
const run = spawnSync(shell, ["-c", command], { stdio: "inherit" });
if (run.error) stop(`could not start ${shell}: ${run.error.message}`);
process.exit(run.status ?? 2);
