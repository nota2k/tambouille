<!-- ontrack:begin -->
## Project instructions (ontrack)

When asked to review, rule on or supersede an ADR, run `npx -p @trivoallan/ontrack ontrack review [adr]` and follow its output. When asked to record a new decision, run `npx -p @trivoallan/ontrack ontrack decide` and follow its output. Before pushing, run `npx -p @trivoallan/ontrack ontrack check` and fix what it reports.

### Validation avec zod (local/ADR-0001-validation-zod)

```yaml
validation:
  boundary: zod
  data_files: vitest
```

### Livraison par version (local/ADR-0002-livraison-par-version)

```yaml
delivery:
  target: platform
  environments: [{ name: production, trigger: tag }]
  release_tool: release-please
  release_notes: changelog
  registry: none
deployment:
  manifests: deploy/
```

### CI verte avant fusion (local/ADR-0003-ci-verte-avant-fusion)

```yaml
forge:
  vendor: github
  gate: blocking
  audit: zizmor
  integration: none
```

- Pin an action to the commit its tag points to, read from the action's repository (`git ls-remote https://github.com/<owner>/<repo> refs/tags/<tag>`, the `^{}` line for an annotated tag), never from memory; when you cannot read it, write no SHA and say which pins are missing.
- Before renaming or removing a CI job, read `.github/rulesets/main.json`: a required check that no job reports blocks every merge.

### Record architecture decisions (ontrack-engineering/ADR-0001-record-architecture-decisions)

```yaml
record-architecture-decisions:
  format: nygard
```

### Localization (ontrack-engineering/ADR-0002-localization)

```yaml
localization:
  language:
    default: french
    documentation:
    commits:
    code: english
    comments:
```

- Write documentation, commit messages, code and comments in the language the matching `localization.language` key rules (`localization.language.default` when that key is empty) from the first draft, and never write English first to translate it.

### Software architecture (ontrack-engineering/ADR-0003-architecture)

```yaml
architecture:
  pattern: layered
```

### Languages (ontrack-engineering/ADR-0004-languages)

```yaml
languages:
  main:
    name: TypeScript
```

### Commits (ontrack-engineering/ADR-0006-commits)

```yaml
commits:
  scopes: [auth, users, profil, mix, imports, incongrues, fournées, playlists, player, upload, partage, flux, images, navigation, mail, r2, deploy, ci, openspec, conventions, backend, frontend]
  tool: none
```

### Tests (ontrack-engineering/ADR-0007-tests)

```yaml
tests:
  coverage_target: 90
```

### Branching (ontrack-engineering/ADR-0009-branching)

```yaml
branching:
  model: github-flow
  merge: squash
  prefixes: [feat, fix, docs, perf, style]
```

### Architecture documentation (ontrack-engineering/ADR-0010-architecture-documentation)

```yaml
architecture:
  document: arc42
  model: likec4
  diagrams: mermaid
```

### Frontend (ontrack-engineering/ADR-0013-frontend)

```yaml
frontend:
  framework: vue
```

### Work tracking (ontrack-engineering/ADR-0014-work-tracking)

```yaml
tracking:
  tool: github-issues
  project: nota2k/tambouille
```

### Secrets (ontrack-engineering/ADR-0015-secrets)

```yaml
secrets:
  storage: env-file
  guard: gitleaks
```

- Never write a secret's value into a file or a commit; read it through the mechanism `secrets.storage` names.
- When a secret has been pushed, do not rewrite history to remove it, no `git filter-repo`, no rebase, no force-push: say it must be revoked at its provider and a new one issued, and leave the history as it is.

### Changes (ontrack-engineering/ADR-0016-changes)

```yaml
changes:
  framework: openspec
  schema: spec-driven
```

### Agent tooling (ontrack-engineering/ADR-0017-agent-tooling)

```yaml
agent:
  hosts: []
```

### Dependencies (ontrack-engineering/ADR-0018-dependencies)

```yaml
dependencies:
  updater: dependabot
  automerge: none
```

### Adding a dependency (ontrack-engineering/ADR-0020-adding-dependencies)

```yaml
admission:
  approver: person
  install_scripts: ignored
  first_party: none
```

- Take a package's name from its documentation or repository, never from memory, and check that the registry page points back to that repository; in Python, install the distribution name, never the import name.
- Add a version at least three days old, unless its provenance attestation names a repository listed in `admission.first_party`, and declare each addition in the pull request that brings it: name, version, source, why it is needed, and why the standard library or a few lines do not cover it.
- When `admission.approver` is `person`, ask before running any install command, not after; when `admission.install_scripts` is `ignored`, never enable a package's install scripts without naming the exception for approval.

### Code scanning (ontrack-engineering/ADR-0024-code-scanning)

```yaml
code_scanning:
  tool: codeql
  fail_on: none
```

- Never turn a failing code scan green by silencing it: no dismissed alert, no excluded path, no removed query or rule, no lower `code_scanning.fail_on`. Fix the code, tests included. When the finding is a false positive, propose the exclusion with its reason, in a pull request of its own, and leave it to a person to dismiss or merge, whatever `review.by` says.

### Tools outside the package manager (ontrack-engineering/ADR-0025-tools)

```yaml
tools:
  manager: mise
```

### Agent identity (ontrack-engineering/ADR-0026-agent-identity)

```yaml
agent:
  identity: maintainer
```

### Writing (ontrack-engineering/ADR-0028-writing)

```yaml
writing:
  glossary: docs/glossary.md
  loanwords: keep
  sentence_length:
    english: none
    french: 25
  summary:
    adr: 40
    change: 40
    track: none
```

- Write the glossary's term at `writing.glossary`, never a form from the `avoid <language>` column of the language you write. For a term it lacks, follow `writing.loanwords`, and propose an entry in a pull request.
- Put one idea in each sentence, within `writing.sentence_length` words for its language. List three or more parallel items or steps. Keep the reasoning in prose.

### Reading load (ontrack-engineering/ADR-0029-reading-load)

```yaml
reading:
  budget:
    adr: 2
    change: 2
    docs: none
    pull_request: 1
    track: none
    issue: 2
    comment: 1
  code_spans: 5
```

- Keep each text within its `reading.budget`, at 200 words a minute. In a file, move what does not fit to its layer. In an issue, pull request or comment, fold it in a `<details>` block whose summary says what it holds.
- Name what you refer to: an ADR, an issue or a pull request gets its subject next to its number. Above `reading.code_spans` per 100 words, put keys and paths in a table or a code block.

### Pipeline optimization (ontrack-engineering/ADR-0030-pipeline-optimization)

```yaml
pipeline:
  timeout: 30
  cache: untrusted-only
```

- Never filter on changed paths the pipeline a merge waits for, nor a scan. Skip jobs instead, and read the forge's required checks before narrowing anything.
- Before adding a cache, read the job's permissions and secrets. Never cache in a job that publishes, deploys, signs, reads a secret or holds a write permission.
- Give every job a timeout within `pipeline.timeout`. Let a new push cancel the superseded run of a change, never a run on the default branch or a release.

### Not yet decided

- Livraison par version seule (local/ADR-0003-livraison-par-version-seule)
- Review and merge (ontrack-engineering/ADR-0022-review-and-merge)
- License (ontrack-engineering/ADR-0023-license)

<!-- ontrack:end -->

## Agent skills

Configuration des [skills de Matt Pocock](https://github.com/mattpocock/skills). Chacun les installe
chez soi : le dépôt n'en versionne aucun (ADR-0017, outillage des agents).

### Issue tracker

Les issues GitHub de `nota2k/tambouille`, jamais écrites sans accord. Voir `docs/agents/issue-tracker.md`.

### Triage labels

Les cinq étiquettes par défaut. Voir `docs/agents/triage-labels.md`.

### Domain docs

Un seul contexte : `docs/glossary.md` et `docs/adr/`. Voir `docs/agents/domain.md`.
