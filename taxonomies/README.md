# Taxonomies

Every field of a gate that takes a value from a list takes it from a table in this folder. The tables are curated by the maintainers: the library stays searchable because the same thing always has the same name.

| File | Field | Curated (grows by pull request) |
|---|---|---|
| `gs-property.yaml` | `gsProperty` | no, fixed by the method |
| `phase.yaml` | `phase` | no |
| `hook.yaml` | `hook` | no |
| `implementation.yaml` | `implementation` | no |
| `kind.yaml` | `kind` | no |
| `cost.yaml` | `cost` | no |
| `status.yaml` | `status` | no |
| `evidence-level.yaml` | `modelApplicability.evidence` | no |
| `model-class.yaml` | `modelApplicability.recommendedFor`, `mayBeRedundantFor` | yes |
| `project-type.yaml` | `projectTypes` | yes |
| `topic.yaml` | `category` | yes |
| `tag.yaml` | `tags` (each with a `facet`) | yes |

## Entry format

```yaml
- id: python            # the value gates write; permanent
  definition: One sentence a stranger can apply.
  status: active        # active | proposed | deprecated
  facet: language       # tag.yaml only: language, framework, tool, runtime, domain, project-type, concept, scope
  replacedBy: other-id  # required when deprecated (tag.yaml: optional)
```

## Adding a value

1. Check the table first: is there a value that already means this? Use it.
2. If not, add an entry with a one-sentence `definition` (and a `facet` for tags) in the same pull request as the gate that needs it, or in its own.
3. `npm run check` fails if a gate uses a value that is not in its table, or if two entries share an id.
4. A maintainer reviews the entry as part of the pull request. New entries enter as `active` once merged.

## Retiring or merging a value

Never delete a value that gates use. Set `status: deprecated` and `replacedBy`. The check prints a warning for every gate still using it; those gates are migrated in a separate change. (Example: `UNIVERSAL` is deprecated in favour of `ANY`.)
