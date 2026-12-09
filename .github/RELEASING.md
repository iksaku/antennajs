# Release from protected branches

`main` publishes stable versions to npm `latest`. `next` publishes prereleases
to `beta` or `rc`, as selected in `.changeset/pre.json`. Every push to either
protected branch builds the packages. With pending release notes, Changesets
opens or updates a PR containing version bumps and changelogs. With no pending
notes, it checks npm and publishes only missing versions for the branch's channel.

## Configure GitHub and npm before merging the workflow

1. In **Settings → Rules → Rulesets**, create an **active branch ruleset** targeting
   the exact branch names `main` and `next`. Require a pull request, require at
   least one approving review, and dismiss stale approvals after new commits.
   Keep force pushes and deletions blocked. Add **Repository admin** to the bypass
   list with **For pull requests only**. This lets an admin merge their own PR
   without a second reviewer while keeping changes in PRs. The role applies to
   all repo admins. Do not grant the release bot or contributors a bypass.
2. In **Settings → Environments**, create `npm`. Under **Deployment branches
   and tags**, choose **Selected branches and tags** and allow exactly the two
   **branch** names `main` and `next`; add no tag patterns. PR review is the
   approval gate, so a second environment reviewer is unnecessary. The workflow
   skips unprotected refs, but only your ruleset enforces the review policy.
3. In [Settings → Actions → General](https://github.com/iksaku/antennajs/settings/actions),
   enable Actions and **Allow GitHub Actions to create and approve pull requests**.
   If using an allowlist, permit `actions/checkout`, `actions/setup-node`,
   `pnpm/action-setup`, and `changesets/action` by locked commit or action-name
   wildcard; tag-only entries do not match locked workflows. Keep GitHub-hosted runners.
   The bot needs to write its `changeset-release/*` branches and release tags,
   not directly to either protected branch. Keep required checks compatible
   with bot-created PRs; don't require the push-only Release workflow on a PR.
4. Once `release.yml` is in the repository, configure trusted publishing on npm
   **for each package**: `@antennajs/core` and `@antennajs/adapter-hono` →
   **Settings → Trusted publishing → GitHub Actions**. Use owner `iksaku`,
   repository `antennajs`, workflow filename `release.yml`, and environment
   **`npm`**. Enable **Allow npm publish**. No npm secret, PAT, or separate
   dist-tag grant is needed. If migrating from an environment-less grant, replace
   it rather than leaving that broader grant in place. Configure each record
   within two days of its first intended publish, per [npm's trust rules](https://docs.npmjs.com/trusted-publishers/).
5. Verify the version and provenance on npm after the first release of each
   package. Then consider **Require two-factor authentication and disallow
   tokens**, and revoke obsolete tokens after checking their other consumers.

## Release, promote, and sync

Pull requests run `pnpm test`. On pushes to `main` or `next`, the Release
workflow runs the same tests for the pushed commit. Changesets can open a
version PR or publish packages only after those tests pass.

Both workflows use major action tags. GitHub runs the commits recorded in
[actions.lock](workflows/actions.lock). With the [GitHub CLI extension](https://github.com/github/gh-actions-lock),
run `gh actions-lock --no-narrow` after changing action references. To update
existing pins within their major versions, add `--relock` and review the diff.

- **Stable:** Include a CLI-generated Changeset (`pnpm exec changeset`) with
  changes to a published package. Review and merge the bot's **Release packages**
  PR into `main` when ready. The workflow builds and publishes missing versions
  and creates package tags and GitHub releases.
- **Beta:** Base `next` on `main`. Open a PR into `next` with the state generated
  by `pnpm exec changeset pre enter beta`. Feature PRs target `next` and include
  normal Changesets. Review the bot's release PR into `next`; merging it can
  publish versions such as `2.1.0-beta.0`. The adapter and core version independently.
- **RC (optional):** On a PR branch based on `next`, run `pnpm exec changeset pre exit`
  and then `pnpm exec changeset pre enter rc` without versioning between them.
  Include a fresh Changeset for the candidates: already-consumed Changesets do
  not by themselves generate a new version. Merge the channel change into `next`,
  then review the RC release PR. Do not pass `--tag` to `changeset publish` in pre mode.
- **Promote:** Create a promotion branch from `next`, run `pnpm exec changeset pre exit`,
  and open its PR **into `main`** with the exit intent and retained Changesets.
  The stable release PR removes the suffix and prerelease state. Only merge it
  when ready to publish stable. Active prerelease state is rejected on `main`.
- **Sync:** Bring `main` back into `next` through a PR, reconciling prerelease
  state. After graduation, include `pre enter beta` to start the next cycle.
  A sync does not create a version bump. If both versions are already on npm,
  Changesets uploads nothing. A later push can retry a missing release for the
  active channel; do not use `--force`.

Before publishing, the workflow checks public workspace versions against npm.
It refuses wrong-channel candidates and aborts if the registry cannot confirm
package history. Already-published versions do not need to match the current
channel. New packages need their stable bootstrap before joining this workflow.
The toolchain is Node 24, pnpm 10.34.9, Changesets CLI v2/action v1 and npm
11.21.3: pnpm packs workspace dependencies, then npm handles the OIDC upload.
