# PRD-058 — GitHub checks are fast, and `main` takes only green code

**Status:** IN PROGRESS
**Release:** [v0.2.0](../../releases/v0.2.0.md)
**Priority:** P1 — each lane waits 20 to 55 minutes for its checks, and AC-1 to AC-3 remove most of that wait.
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** [PRD-030](../done/PRD-030-ci.md)

## Context

João, 2027-01-01: "please do, make sure it runs fast. paralelize/batch/whatever", and "allow me to bypass CI with admin powers. Default is squash to main. Check how threenative is configured".

Measured on 2027-01-01, in the last three green runs of `ci`:

| Fact | Result |
|---|---|
| Time of a whole run | 31, 23 and 25 minutes |
| Shortest and longest test job | 260 to 1021 s, 272 to 1248 s, 350 to 1521 s. The parts are in the order of the alphabet, not of their time. |
| Wait for a free runner | Up to 933 s. The free plan gives 20 jobs at once to all of ThreeNativeHQ, and one `ci` run takes 15 of them. |
| Setup of a job | 45 to 91 s, with a warm cache |
| All tests in sequence | About 128 minutes |
| A change of plans only | Takes all 15 jobs |
| Tests on one runner | One after the other. `tools/lower/build` also lets only one compiler run on a machine. |
| Close to the limit of 600 s | `assets` 579.6 s, `cli starter` 587.5 s |
| Protection of `main` before this plan | None |

The repository is public, so GitHub runs its jobs without payment.

## Solution

1. `tools/ci` gives the longest test first to the job with the least work, from a table of measured seconds.
2. `tools/ci scope` finds a pull request that changes only text that no test reads. Its jobs end in seconds and keep their names, so the required checks turn green. Every doubt runs all tests.
3. The setup cache has two hashes in its name. A change of the compiler scripts alone uses the rest of the cache again. A new version of ThreeBlood or of a library starts from nothing. A pull request with a part of the cache does not save another copy of 1 GB.
4. A ruleset on `main`, as in threenative-engine: pull request, squash, green checks, no deletion, no force push. João's account can bypass it.

## Non-Goals

- Paid or self-hosted runners.
- Fewer tests, or longer time limits that hide a slow test.
- `platforms` on each pull request.
- A shorter wait for a free runner. The 20 jobs are a limit of the plan, and only fewer runs help.

## Acceptance Criteria

- [ ] AC-1 [shared]: With a warm cache, the longest job of `ci` takes at most half of the old median of 1248 s. proof: three green `ci` runs. Evidence: Deferred (coordinator, D36, 2027-01-02): the pull request merges without it. The longest warm job was 493 to 961 s over the warm runs: run 53248402168 took 493 to 741 s, run 53253875962 was cancelled after 601 and 619 s, and run 53270128193 took 492 to 961 s, with the test step 440 to 790 s and the setup 47 to 76 s in 12 jobs and 271 s in `tests (12)`. The limit of 624 s is not met. The speed of the GitHub machines changes up to 1.7 times between runs, for example `cli starter` took 327 s and 559 s with the same version. Next step: more parts, and that needs a change of the ruleset; only João can do it.
- [x] AC-2 [shared]: The same tests run as before, each one time. proof: the `pass` lines of run 53244982029 and run 53248402168 against run 53238948565. Result: 73 tests in all three, each one time, and run 53248402168 is green.
- [x] AC-3 [shared]: A pull request that changes only a plan gets all required checks green, and each job takes less than 60 s. proof: a pull request with one changed plan. Evidence: run 53253907337 (pull request 36), 15 jobs green in 4 to 12 s.
- [x] AC-4 [shared]: `main` takes only a squash of a pull request with green checks, and João can bypass the rule. proof: `gh api repos/ThreeNativeHQ/bloodvolt/rulesets/31073424`. Result 2027-01-01: active, 15 checks, squash only, `current_user_can_bypass: always`. The eight open pull requests show `BLOCKED` until their checks are green.

## Integration Ledger

| Capability | Trigger | Replaces | Evidence |
|---|---|---|---|
| Balanced parts | `.github/workflows/ci.yml`, job `tests` → `tools/ci tests n/13` | The split by position in the list | AC-1, AC-2 |
| Setup cache by two hashes | Each job → `.github/actions/install` | One hash for everything | Phase 2 |
| Fast path for text | Step `Scope` of each job → `tools/ci scope` | — | AC-3 |
| Rules of `main` | Each push and merge to `main` | No rule | AC-4 |

## Decisions

- 2027-01-01 (João): admins can bypass the checks, and the merge is a squash. Agents use João's account, so GitHub does not stop them. `CLAUDE.md` says that only João decides to bypass.
- 2027-01-01: several tests at once on one runner is rejected. In run 53244982029 each test took 1.74 times as long with two at once, and the time check of `language` failed.
- 2027-01-01: a store for finished builds is rejected. In run 53248402168 the builds take 6016 of the 6975 s of the tests, but only 319 s are repeats in one job.
- 2027-01-01: the names of the jobs stay, because open pull requests need them to merge.
- 2027-01-01: a run by hand (`workflow_dispatch`) does not open the merge. Commit 763fe17 of PR 33 had 15 green checks from such a run, and GitHub showed 0 checks and `BLOCKED`. Only the `pull_request` run of the last commit counts, and `[skip ci]` stops that run. So the last push of a pull request has no `[skip ci]`, and nobody starts `ci` by hand for a merge. The ruleset stays as it is.
- 2027-01-02: `cli starter` is slow, not failed. It took 558.7 s with ThreeBlood v1.8.0 and the limit of 600 s stopped it with v1.9.0 (run 53258637305). It has its own limit of 1200 s in `tools/ci`, and every other part keeps the general limit of 900 s.
- 2027-01-02 (review 1): the cached lower helper was named by a hash of the compiler sources only, so a change of `tools/lower/build` alone would reuse an old helper from the restored cache. `tools/lower/build` is part of that hash now, and `test/language.mjs` follows it. The other builders keep their build file in the first part of the cache key, so a change there starts a new cache: checked for `box3d`, `recast`, `codecs`, `meshopt` and `yoga`.

## Execution Phases

#### Phase 1: Even parts, and no tests for a change of plans
**Status:** DONE
**Files:** `tools/ci`, `.github/workflows/ci.yml`
- [x] Each job has about the same work. proof: run 53248402168, green. Result: 440 to 734 s of tests in each job, before 199 to 1448 s.
- [x] A change of plans only skips the tests. proof: run 53253907337 (pull request 36), 15 green jobs in 4 to 12 s. Covers AC-3.

#### Phase 2: Less setup, and the cost of a build
**Status:** DONE
**Files:** `.github/actions/install/action.yml`

Measured on a GitHub runner with 4 cores (runs 53242962316 and 53246165324), a web build of `examples/game`:

| Way | Time |
|---|---|
| As today | 112 to 136 s, with about 2.7 cores in use |
| 2, 3 and 4 equal builds at once | 207, 303 and 421 s in total, so 2 at once are 1.3 times faster than one after the other |
| The same build again with a stored result | 9 s, and the file has the same bytes |
| Another app, with the stored result of the first one | 129 s |
| `--opt 1`, `--opt 2` | 98 s, 104 s. Rejected: a small gain, and the tests would not check the code that ships. |
| `--dev` | 62 s, and no `app.wasm`. Rejected. |

- [x] The measurement decides if tests run at once and if builds are stored. proof: runs 53244982029 and 53248402168. Result: both rejected, see the decisions.
- [x] A change of `tools/lower/build` alone keeps the setup of a job under 2 minutes. Before, it took 8 to 13 minutes. proof: run 53253875962. Result: four jobs, all with a new second hash, took the older cache, and their setup was 57 to 67 s. The run was cancelled after that, to free the line for a release.
