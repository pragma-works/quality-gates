// Runs the shipped commands of a few gates against small throwaway projects.
// Why these tests exist: two fresh assistants and four reviewers found that these commands miss real
// cases and flag harmless ones. Each case below is something a reviewer actually hit.
// Needs bash (Git Bash on Windows) and git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { tmpdir } from "os";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { fill, recommendedValues } from "../scripts/metrics.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const gates = JSON.parse(readFileSync(join(ROOT, "index.json"), "utf8")).gates;
const gitBash = "C:\\Program Files\\Git\\bin\\bash.exe";
const shell = process.env.GATE_SHELL || (process.platform === "win32" && existsSync(gitBash) ? gitBash : "bash");

function project(files, { git = false, commit = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gate-"));
  const put = (set) => {
    for (const [name, text] of Object.entries(set)) {
      mkdirSync(join(dir, dirname(name)), { recursive: true });
      writeFileSync(join(dir, name), text);
    }
  };
  put(files);
  const sh = (cmd) => spawnSync(shell, ["-c", cmd], { cwd: dir, encoding: "utf8" });
  if (git) {
    sh("git init -q && git config user.email t@t && git config user.name t");
    if (commit) sh("git add -A && git commit -q -m base");
  }
  return { dir, put, sh };
}
function run(id, p) {
  const g = gates.find((x) => x.id === id);
  const command = fill(g.commandTemplate || g.command, recommendedValues(g));
  const r = p.sh(command);
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const staged = (files) => { const p = project({}, { git: true }); p.put(files); p.sh("git add -A"); return p; };

// ---------- no-hardcoded-secrets
const SECRET = "no-hardcoded-secrets";
const mustFlag = {
  "a literal key in code": { "src/a.ts": "const apiKey = 'abcdef123456';\n" },
  "a secret fallback in a call (no equals sign)": { "src/auth.ts": "return jwt.sign({ user }, process.env.JWT_SECRET || 'superSecret', { expiresIn: '60d' });\n" },
  "a dotenv line": { ".env": "API_KEY=abcdef123456\n" },
  "an object property": { "src/c.ts": "export const cfg = { password: \"hunter2hunter2\" };\n" },
  "an upper case constant": { "src/d.ts": "export const DB_PASSWORD = 'prod-pass-123';\n" },
};
for (const [name, files] of Object.entries(mustFlag))
  test(`${SECRET} refuses ${name}`, () => assert.equal(run(SECRET, staged(files)).code, 1));

const mustPass = {
  "a password read from an input": { "src/a.ts": "const password = input.password?.trim();\n" },
  "a token read from the environment": { "src/a.ts": "const token = process.env.TOKEN;\n" },
  "a property read from the environment": { "src/a.ts": "const cfg = { password: process.env.DB_PASSWORD };\n" },
  "a constructor argument": { "src/a.ts": "const tokenizer = new Tokenizer('abcdefghij');\n" },
  "an ordinary fallback": { "src/a.ts": "const port = process.env.PORT || '3000';\n" },
  "a line marked as reviewed": { "src/a.ts": "const apiKey = 'abcdef123456'; // gate:allow-secret\n" },
  "the version of a package whose name ends in token": { "package.json": "{\n  \"dependencies\": {\n    \"jsonwebtoken\": \"^9.0.2\",\n    \"csrf-token\": \"1.2.3\"\n  }\n}\n" },
};
for (const [name, files] of Object.entries(mustPass))
  test(`${SECRET} lets ${name} through`, () => assert.equal(run(SECRET, staged(files)).code, 0));

test(`${SECRET} lets a commit that deletes a secret through`, () => {
  const p = project({ "src/a.ts": "const password = 'abcdef123456';\nconst x = 1;\n" }, { git: true, commit: true });
  p.put({ "src/a.ts": "const x = 1;\n" });
  p.sh("git add -A");
  assert.equal(run(SECRET, p).code, 0);
});
test(`${SECRET} does not print the secret it found`, () => {
  const r = run(SECRET, staged({ "src/a.ts": "const apiKey = 'abcdef123456';\n" }));
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.out, /abcdef123456/);
});

// ---------- no-console-log-production
const CONSOLE = "no-console-log-production";
for (const call of ["console.log('x');", "console.info(\"started\");", "console.error(e);"])
  test(`${CONSOLE} refuses ${call}`, () => assert.equal(run(CONSOLE, project({ "src/a.ts": call + "\n" })).code, 1));
const consoleOk = {
  "a logger call": { "src/a.ts": "logger.info('x');\n" },
  "text that only mentions console.log": { "src/a.ts": "const msg = 'console.log is banned here';\n" },
  "a test file": { "src/a.test.ts": "console.log('x');\n" },
  "a call marked as intended": { "src/cli.ts": "console.log('done'); // gate:allow-console\n" },
};
for (const [name, files] of Object.entries(consoleOk))
  test(`${CONSOLE} lets ${name} through`, () => assert.equal(run(CONSOLE, project(files)).code, 0));

// ---------- python-dependencies-pinned
const PY = "python-dependencies-pinned";
test(`${PY} accepts option lines and comments next to pinned packages`, () =>
  assert.equal(run(PY, project({ "requirements.txt": "# base\n-r base.txt\n--index-url https://example.org/simple\n\nrequests==2.31.0\n" })).code, 0));
test(`${PY} refuses an unpinned package`, () =>
  assert.equal(run(PY, project({ "requirements.txt": "requests==2.31.0\nflask\n" })).code, 1));
test(`${PY} refuses a range`, () => assert.equal(run(PY, project({ "requirements.txt": "flask>=2\n" })).code, 1));
test(`${PY} wants a lockfile next to pyproject.toml`, () => {
  assert.equal(run(PY, project({ "pyproject.toml": "[project]\nname='a'\n" })).code, 1);
  assert.equal(run(PY, project({ "pyproject.toml": "[project]\nname='a'\n", "uv.lock": "" })).code, 0);
});
test(`${PY} fails when there is no dependency file`, () => assert.equal(run(PY, project({ "README.md": "x" })).code, 1));

// ---------- db-migrations-reversible
const MIG = "db-migrations-reversible";
const knexUp = "exports.up = async (knex) => {};\n";
test(`${MIG} refuses a Knex migration with no down`, () => assert.equal(run(MIG, project({ "migrations/001_a.js": knexUp })).code, 1));
test(`${MIG} accepts Knex, TypeORM and Sequelize styles of down`, () => assert.equal(run(MIG, project({
  "migrations/001_a.js": knexUp + "exports.down = async (knex) => {};\n",
  "src/migrations/002_b.ts": "export class B { async up(q) {} async down(q) {} }\n",
  "db/migrations/003_c.js": "module.exports = { up: async () => {}, down: async () => {} };\n",
})).code, 0));
test(`${MIG} accepts a migration that says why it cannot go back`, () =>
  assert.equal(run(MIG, project({ "migrations/001_a.js": "// irreversible: drops a column whose data is archived first\n" + knexUp })).code, 0));
test(`${MIG} does not accept an empty reason`, () =>
  assert.equal(run(MIG, project({ "migrations/001_a.js": "// irreversible:\n" + knexUp })).code, 1));
test(`${MIG} checks Alembic for downgrade`, () => {
  assert.equal(run(MIG, project({ "alembic/versions/a1.py": "def upgrade():\n    pass\n" })).code, 1);
  assert.equal(run(MIG, project({ "alembic/versions/a1.py": "def upgrade():\n    pass\ndef downgrade():\n    pass\n" })).code, 0);
});
test(`${MIG} checks Flyway for a paired undo script`, () => {
  assert.equal(run(MIG, project({ "db/migration/V1__init.sql": "create table a(id int);\n" })).code, 1);
  assert.equal(run(MIG, project({ "db/migration/V1__init.sql": "create table a(id int);\n", "db/migration/U1__init.sql": "drop table a;\n" })).code, 0);
});
test(`${MIG} says it does not apply to Prisma instead of failing forever`, () => {
  const r = run(MIG, project({ "prisma/schema.prisma": "model A { id Int @id }\n", "prisma/migrations/20240101_init/migration.sql": "create table a(id int);\n" }));
  assert.equal(r.code, 0);
  assert.match(r.out, /Prisma/);
});
test(`${MIG} says so when there is nothing to check`, () => {
  const r = run(MIG, project({ "README.md": "x" }));
  assert.equal(r.code, 0);
  assert.match(r.out, /nothing to check/i);
});
