# Release Process

rudder-transformer releases with [release-please](https://github.com/googleapis/release-please), the same
setup as rudder-server and rudder-config-backend.

## Day to day

- `main` is the only long-lived branch. Every PR targets `main`, with a conventional-commit title.
- New or risky behaviour ships behind an env flag, so `main` is always safe to release.
- `main` allows squash merges only. With merge commits, release-please reads every commit inside a PR, so a
  `feat: wip` commit in a `fix` PR would release a minor.
- Every merge to `main` updates one release PR, `chore(release): X.Y.Z`. Every commit type counts,
  Dependabot bumps included.
- The commits merged since the last release set the version:

  | Merged since the last release    | Next version               |
  | -------------------------------- | -------------------------- |
  | one or more `feat`               | next minor, e.g. `1.178.0` |
  | no `feat`                        | next patch, e.g. `1.177.1` |
  | a breaking change (e.g. `feat!`) | next major, e.g. `2.0.0`   |

## Releasing

1. Open the release PR. Read the bot comment listing transformer deploy PRs still open from earlier
   releases. If one is pending, check with its author before releasing again.
2. Approve and merge the release PR (squash). Lint, secret paths and `Code Coverage` must pass.
3. The `Release Please` workflow then:
   - tags the merge commit `vX.Y.Z` and publishes the GitHub release,
   - tags the same commit `go/vX.Y.Z` for the Go module,
   - builds `rudderstack/rudder-transformer:X.Y.Z` and `:ut-X.Y.Z` **once**, from that commit,
   - opens the deploy PRs: staging, shared / hosted / dedicated transformer and user-transformer,
   - opens the rudder-ingestion-svc update PR and posts the release to Slack.
4. Merge the staging PR, check staging, then merge the prod PRs. Prod PRs are always merged by a person.

Staging and prod run the same image. `latest` and `ut-latest` move only for the highest released version.

## When a release run fails

- Use **Re-run failed jobs** on the `Release Please` run. Every deploy job reuses its branch and PR, so a
  re-run only redoes what failed. If a newer release has gone out since, the re-run does not move `latest`
  or replace the newer user-transformer PRs.
- **Re-run all jobs** does nothing: release-please has already tagged the release.
- If that run is gone, run **Release Build** from `main` with the tag (newest release of its minor line only).
  It creates `go/vX.Y.Z` if it is missing, and never rebuilds a finished image: it recreates the `X.Y.Z` tags
  in ECR and Docker Hub from the images already pushed. It does not post the release to Slack.
- If Docker Hub cannot be checked, the run stops instead of guessing. Re-run it later.
- A failed run posts to the release Slack channel.

## Urgent fixes (rare)

1. Merge the fix to `main` first.
2. Read the version in the title of the open release PR.
3. If it is a patch (`X.Y.Z` with `Z` greater than 0), merge the release PR. Stop here.
4. If it is a minor (`X.Y.0`), check its "Features". If all of them can ship now, merge the release PR.
   Stop here.
5. Only if one of them must not ship yet, use a release branch.

### Release branches

Two rules keep a release branch from claiming a version that `main` releases too. **Create Release Branch**
refuses to break either:

- **The minor must be older than the one `main` releases next.** If the release PR is `1.178.0`, a release
  branch can patch `1.177`. If the release PR is `1.177.1`, it cannot: both would release `1.177.1`. Merge
  the release PR instead.
- **The branch starts from the latest tag of that minor.** If prod runs `1.177.0` but `v1.177.1` is already
  released, the branch starts from `v1.177.1`, so the patch also ships what is in `1.177.1`.

A release branch only ever releases the next patch, whatever its commits say: `release/*` uses
`release-please-config.patch.json` (`always-bump-patch`).

Steps:

1. Run **Create Release Branch** from `main`. Leave `tag` empty to use the minor shared prod runs, or set it to
   the latest tag of a minor (e.g. `v1.177.0`). It creates `release/1.177.x`.
2. Open a PR into `release/1.177.x` that cherry-picks the fix. Only `fix` or `chore` titles are allowed.
3. release-please opens `chore(release): 1.177.1` on that branch. Merge it: it is released, built and
   deployed exactly like a release from `main`.

Do not merge the release branch back to `main`: the fix is already there, the patch notes live on its GitHub
release, and the next release from `main` lists the fix too. A patch of an older line does not move `latest`
and does not update the ingestion service.

Release branches work only from a release made by release-please. Until the first one is in prod, an urgent
fix ships from `main`: merge the fix, then merge the release PR. If something on `main` must not ship yet,
revert it first.

PRs into a release branch cannot carry `Release-As`, because it could produce a version that belongs to `main`.

## Rollback

Run **Prepare for Rollback in Production Environment** from `main`. Leave `tag` empty to roll back to the
last lower version shared prod ran (a release that never reached prod is skipped), or set it to a release.
It opens rollback PRs for shared, hosted and dedicated transformers and user-transformers. A file already at
or below that version, such as a user-transformer that was never upgraded, is left alone.

## Files

| File                                              | Purpose                                                    |
| ------------------------------------------------- | ---------------------------------------------------------- |
| `release-please-config.json`                      | release-please config: PR title, changelog sections        |
| `release-please-config.patch.json`                | the same, patch-only, for `release/*`                      |
| `.release-please-manifest.json`                   | current version; release-please updates it                 |
| `.github/workflows/release-please.yml`            | release PR, `vX.Y.Z` tag, then `release-build.yml`         |
| `.github/workflows/release-build.yml`             | `go/` tag, both images once, deploy PRs, ingestion, Slack  |
| `.github/workflows/release-deploy.yml`            | one job per deploy PR                                      |
| `.github/actions/open-devops-pr`                  | re-run-safe branch, signed commit and PR in a deploy repo  |
| `.github/actions/is-highest-release`              | re-check before moving `latest` or a rolling UT PR         |
| `.github/scripts/release/image-state.sh`          | whether an image still has to be built                     |
| `.github/scripts/devops/set-image-tags.sh`        | which deploy-repo files each target edits, never backwards |
| `.github/workflows/release-pr-reminder.yml`       | the pending-deploy comment on the release PR               |
| `.github/workflows/create-release-branch.yml`     | creates `release/X.Y.x`                                    |
| `.github/workflows/prepare-for-prod-rollback.yml` | rollback PRs                                               |
