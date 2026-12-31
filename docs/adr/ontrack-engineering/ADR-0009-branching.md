---
adr: ADR-0009
slug: branching
title: Branching
summary: >-
  Rule how branches are named and how they merge. Recommended: GitHub
  flow, squash merges, and the prefixes feat, fix and docs.
status: accepted
revision: 2
date: 2026-12-31
authors: [Tristan Rivoallan]
supersedes: []
check: npx --no-install ontrack-engineering-check ADR-0009
traits:
  branching:
    model: github-flow
    merge: squash
    prefixes: [feat, fix, docs, perf, style]
---

# Branching

## Status

Accepted

## Context

While these keys are empty, an agent starting a piece of work does not know
**how to name its branch**. Nor whether it may **push to the default
branch**, or whether its eight commits will land **as eight or as one**. All three
get guessed, badly, and differently each time. Once the three values are
written, it has nothing left to guess.

The three models below work the same on any forge. What a pipeline runs on
a branch is a separate convention, proposed by
[ADR-0011](ADR-0011-forge-and-ci.md) (forge and CI).

## Decision

**What ontrack-engineering recommends, and why.**

| Key | Recommended value | Reason |
| --- | --- | --- |
| `branching.model` | `github-flow` | it is what the rest of ontrack-engineering already assumes: **one change, one branch, one pull request, one review**. The other two models would mean rewriting that cycle |
| `branching.merge` | `squash` | a change becomes **one** commit on the default branch, whose history then reads as the list of changes shipped |
| `branching.prefixes` | `[feat, fix, docs]` | these are already commit types: nothing new to remember, and a branch name says what it carries |

**`squash` moves the message that matters, and it surprises once.** The
commits of a squashed branch disappear from the history; what remains is
the merge message. **That** message must carry the Conventional Commits
type and any breaking-change marker, since it is the one versions are
derived from. Tidy intermediate commits still help review, but they are not
enough.

**Branch prefixes are a subset, not a second list.** ontrack-engineering allows
eleven commit types (see ADR-0006), listed here in full so you have nothing
to look up: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
`build`, `ci`, `chore`, `revert`. `branching.prefixes` keeps only those that
usefully name a branch. If you add one, **take it from the eleven**:
inventing a twelfth prefix here would create a standard that competes with
the commit one.

- **`branching.model: github-flow`** et **`branching.merge: squash`** suivent la recommandation.
- **`branching.prefixes`** ajoute `perf` et `style` à la liste recommandée : le dépôt a déjà fusionné
  des branches qui les portent, et ce sont deux types de commit d'[ADR-0006](ADR-0006-commits.md).

**Écart :** les fournées se publient toujours par commit direct sur `main`, sans branche. Le
contrôle ne lit pas ces commits.

**Pas encore suivi au 2026-12-31 :** GitHub autorise les trois méthodes de fusion et garde les
branches fusionnées. Seule nota2k peut changer ces réglages. Le contrôle `conventions` reste rouge
d'ici là. Il n'empêche ni de fusionner ni de déployer.

## Consequences

### Positive

- Le nom d'une branche dit ce qu'elle apporte.
- Une proposition fusionnée donne un seul commit sur `main`.

### Negative

- Une branche sans préfixe fait échouer le contrôle, et il faut la renommer.
- Le détail des commits d'une branche ne se lit plus que dans sa proposition de fusion.

### Neutral

- Le message de fusion porte le type Conventional Commits.

## Alternatives Considered

### `github-flow`

A short branch per change, a pull request, a review, and the default branch
stays shippable at all times. The name comes from GitHub; nothing in the
model is specific to it.

### `trunk-based`

Push to the default branch, and hide what is not ready behind a flag. Very
fast, and expensive: it needs the flags, and a pipeline you trust.

### `gitflow`

Extra `develop`, `release` and `hotfix` branches. Made for software shipped
as versions installed by third parties; costly for a service deployed
continuously.

## References

- Suggested skills: `worktree` and `pull-request` from `source-control@melodic-software`; `finishing-a-development-branch` from `superpowers@superpowers-marketplace`.
- [ADR-0001](ADR-0001-record-architecture-decisions.md): how ontrack-engineering ADRs are ruled on.
- [ADR-0006](ADR-0006-commits.md): the commit format and its eleven types.

**The keys.**

| Key | What it holds | Allowed values |
| --- | --- | --- |
| `branching.model` | how work reaches the default branch | `github-flow`, `trunk-based`, `gitflow` |
| `branching.merge` | what a branch becomes once merged | `squash` (one commit), `merge-commit` (history kept under a merge commit), `rebase` (commits replayed as they are) |
| `branching.prefixes` | the prefixes allowed in a branch name | a list taken from the eleven commit types, for example `[feat, fix, docs]` |

**A prefix is not a branch name.** The form is
`prefix/description-in-kebab-case`, with a slash, in lower case, for example
`feat/schema-port` or `fix/dead-glossary-link`. This form is not a trait: it
follows from the prefixes, and a key for a separator would be noise.

**The name of the default branch is not a trait, on purpose.** It can be
read from the repository (`git symbolic-ref refs/remotes/origin/HEAD`), and
a key that copies a checkable fact only goes stale.

**Two of the three keys are checked, the third is not.** `branching.model`
and `branching.merge` have a closed set. `branching.prefixes` is a free
list: the schema checks that you wrote one, never what it contains.
Consistency with the eleven types is kept by review.

**All three keys are required**: an empty key is not a value. The value is
written in this file and nowhere else; whoever needs it links here. See
ADR-0001 for the check command.

**Revisions.** What changed in the convention at each revision, and what
a repository that already ruled must rule on again.

- Revision 2: in CI, the check reads the forge's merge settings. On GitHub, only the method of `branching.merge` is allowed. On GitLab, `squash_option` and `merge_method` follow `branching.merge`. With `github-flow`, merged branches are deleted. The keys are unchanged: nothing to rule on again. On GitHub, give the ADR-0009 step `GH_TOKEN`; on GitLab, a `GITLAB_TOKEN` variable if you want the settings read. Align the settings if the check fails.
