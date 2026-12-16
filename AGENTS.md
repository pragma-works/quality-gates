# For AI assistants

This repository is a library of quality gates. Read this file, then read only what the task needs.

- To choose gates for a project: read [`index-slim.json`](index-slim.json) (about 10,000 tokens; the full [`index.json`](index.json) is about 49,000, so do not load it). Then:
  1. Keep `status: approved`, unless the person asks for proposed gates.
  2. Keep gates tagged `ANY` or `UNIVERSAL` plus the ones tagged with the project's stack (`TYPESCRIPT`, `PYTHON`, `DOCKER`, and so on). Read the stack from the project, do not guess.
  3. Narrow by `hook` (when it should run) and `property`. `runs: ready` means a command ships with the gate; `needs-tool` means a tool must be wired; `judgment` means a person decides.
  4. Read the gate file at `path` before suggesting it. Numbers in a gate are recommendations: the project sets its own.
  5. Suggest a short list with the reason for each. Do not install or change anything until the person has confirmed.
- To propose a gate: follow [`CONTRIBUTING.md`](CONTRIBUTING.md). Ask the person first. Write only the pattern, with no project, customer or employer names, code, paths or credentials. Show the full draft. Send it only after the person says yes to that draft. One yes covers one draft.
- Never set `status` to `approved`. Only maintainers do that.
- Run `npm run check` before proposing a change. If it fails, fix the file, not the check.
- Do not call a gate certified, official or a standard. Say what it checks.
