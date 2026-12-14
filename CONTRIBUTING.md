# Contributing

Anyone can propose a gate or improve one. Maintainers decide what is approved, and the same question applies to every change:

**Does this make it easier to check, with a check that runs, that the code an assistant derived is correct?**

## What is welcome

| Welcome | Not accepted |
|---|---|
| A new gate that covers a rule not in the library | A gate that says "write good code" or "review carefully" |
| Evidence for an existing gate (a real failure it would have caught, described as a pattern) | Project names, customer names, employer names, code, paths or credentials |
| A gate for a stack with few gates today (Python, Java, Go, Rust, C#, mobile) | A change that makes a check pass by relaxing it |
| A fix to wording, a broken command, or a wrong tag | Several unrelated changes in one pull request |

## Propose a gate in 15 minutes

1. Copy [`template.yaml`](template.yaml) to `gates/<topic>/<id>.yaml`. The `id` is lowercase words joined by hyphens and equals the file name.
2. Fill the required fields. The check must be something a person or a tool can follow without interpretation. The pass criterion must be a yes or a no.
3. Add `evidence`: one real failure this gate would have caught, written as a pattern. "It seems useful" is not evidence.
4. Run `npm install` and then `npm run check`. It validates the file and rebuilds `index.json`.
5. See whether a gate already covers it: `npm run overlap -- gates/<topic>/<id>.yaml`. If yours repeats, varies or is part of another, say so with `relation` (or add `--mark`) and send it anyway. The tool only proposes; a maintainer decides.
6. Open a pull request titled `gate: <id>`. The checks tell you what is missing.

No git? Open an [issue with the gate form](.github/ISSUE_TEMPLATE/propose-a-gate.yml) and a maintainer will turn it into a file.

A new gate enters as `status: proposed`. A maintainer sets `approved` after reading it and running its check.

## Numbers are recommendations

A gate defines what is measured. Any limit in it is a suggestion: declare it under `metrics` with a `recommended` value and use `{{name}}` in `command`, never a fixed number.

Each project picks its own numbers in `gates.config.yaml` at its root (see [`gates.config.example.yaml`](gates.config.example.yaml)). From the project root, `node <library>/scripts/run-gate.js <id>` runs the gate with them; add `--print` to see the command without running it.

## Large changes

For a change that touches many gates, the schema or the structure, open an issue first and wait for an answer. Small changes can go straight to a pull request.

## If an AI assistant drafted it

That is fine and expected. Two conditions: the person read the full text and said yes to sending it, and the text contains only the pattern. The pull request must include the check that backs the gate, so a reviewer can run it. Nothing is accepted because an assistant wrote it.

## Retiring a gate

Do not delete it. Set `status: deprecated`, add `deprecatedAt`, `deprecationReason` and, if there is one, `supersededBy`, and list it in [`DEPRECATED.md`](DEPRECATED.md).

## Conduct

Be direct and kind. Disagree with the gate, not the person. Report conduct problems to the maintainers through a private security advisory on this repository.
