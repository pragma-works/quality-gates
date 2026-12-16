# Quality gates

A gate is a rule that runs as a check. This library collects gates for projects built with [Generative Specification](https://genspec.dev) (GS), so that people and AI assistants can pick the ones that fit a project and add the ones that are missing.

```bash
git clone https://github.com/pragma-works/quality-gates
cd quality-gates
node -e "const i=require('./index.json');console.log(i.gates.filter(g=>g.tags.includes('ANY')).map(g=>g.id).join('\n'))"
```

Each gate is one YAML file: what it checks, how it runs, what passing means, and what happens when it fails. Read the gate, run its check, and adopt it only if you understand what it does. This is an open library kept by a small team. It is young, and its gates come from our own projects and from contributors.

## How to find a gate

- By topic: the folders under [`gates/`](gates/) (`security`, `api-contracts`, `test-quality`, `deployment`, and others).
- By domain: [`domains/`](domains/) holds gates that only make sense in one field. Today that is `finance` (simulation and trading systems).
- By stack: [`index.json`](index.json) lists every gate with its tags. Keep the gates tagged `ANY` plus the tags for your stack (`TYPESCRIPT`, `PYTHON`, `DOCKER`, `API`, and so on).
- By property: each gate supports one of the seven GS properties (`gsProperty`).

## What a gate file looks like

See [`template.yaml`](template.yaml) for an annotated empty gate and [`schema.json`](schema.json) for the full list of fields. A short one:

```yaml
id: runtime-version-pinned
title: Runtime version is written down
description: >
  The language runtime version is pinned in the repository so every machine and the CI use the same one.
category: environment-hygiene
gsProperty: self-describing
phase: development
hook: pre-commit
check: Run the command below.
command: test -f .nvmrc || test -f .python-version || test -f .tool-versions
passCriterion: The command exits with code 0.
tags: [ANY]
status: approved
```

## Status of a gate

| Status | Meaning |
|---|---|
| `proposed` | Sent by someone and not yet adopted by the maintainers. Use your own judgment. |
| `approved` | A maintainer read it, ran its check and accepted it. It is a decision by the maintainers, not an external certification. |
| `deprecated` | Kept for reference. See [`DEPRECATED.md`](DEPRECATED.md). |

Many `approved` gates do not yet record the failure that motivated them (`evidence`). The validator prints a warning for each one. Adding the evidence is a good first contribution.

## Contribute

Short version: open an issue with the [gate form](.github/ISSUE_TEMPLATE/propose-a-gate.yml), or copy `template.yaml` to `gates/<topic>/<id>.yaml` and open a pull request. [`CONTRIBUTING.md`](CONTRIBUTING.md) has the details. If an AI assistant drafted the gate, the person must have read it and said yes before it is sent.

## Use it from a project

The page [genspec.dev/setup](https://genspec.dev/setup/) explains how to set up GS on a project and how to choose gates. A starting repository for new projects is [`gs-project-template`](https://github.com/pragma-works/gs-project-template).

## Checks on this repository

Every pull request runs `npm run check`: the schema, one id per file name, no absolute paths, e-mail addresses or internal ticket ids, and an `index.json` that is up to date. The repository follows its own rules.

## Versions

The library has a version number (see [`CHANGELOG.md`](CHANGELOG.md) and the git tags). Pin the version you use, as you would with any dependency. The numbering is a proposal and may change.

## License

Gate texts: [CC BY 4.0](LICENSE). Scripts: [MIT](LICENSE-CODE).

## For AI assistants: the MCP server

`mcp/` holds a read-only [MCP](https://modelcontextprotocol.io) server with three tools: `gates_facets` (what you can filter by), `gates_search` (find gates that fit a project, each with when it fits) and `gates_get` (one gate in full, with the command filled in using the project's `gates.config.yaml`). It runs on your machine over stdio, sends nothing anywhere, and never runs a gate.

```
npm install --prefix mcp
claude mcp add quality-gates -- node /absolute/path/to/quality-gates/mcp/server.js
```
