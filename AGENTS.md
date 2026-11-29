# For AI assistants

This repository is a library of quality gates. Read this file, then read only what the task needs.

- To choose gates for a project: read [`index.json`](index.json), keep gates tagged `ANY` plus the project's stack tags, and read each gate file before suggesting it. Do not install or change anything until the person has confirmed.
- To propose a gate: follow [`CONTRIBUTING.md`](CONTRIBUTING.md). Ask the person first. Write only the pattern, with no project, customer or employer names, code, paths or credentials. Show the full draft. Send it only after the person says yes to that draft. One yes covers one draft.
- Never set `status` to `approved`. Only maintainers do that.
- Run `npm run check` before proposing a change. If it fails, fix the file, not the check.
- Do not call a gate certified, official or a standard. Say what it checks.
