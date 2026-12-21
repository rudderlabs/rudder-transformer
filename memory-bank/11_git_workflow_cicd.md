# Git Workflow and CI/CD

This document outlines the Git workflow, branching strategy, and CI/CD pipeline used in the RudderStack Transformer repository.

## Git Workflow

### Branching Strategy

The repository uses a single trunk with release-please (see `docs/RELEASE_PROCESS.md`):

1. **`main`**: The only long-lived branch. Every PR targets it; it is always safe to release (risky work sits behind env flags)
2. **`feature/*`**: Feature branches for new features and enhancements
3. **`fix/*`**: Branches for bug fixes
4. **`release/X.Y.x`**: Rare, short-lived patch branches cut from a release tag by the "Create Release Branch" workflow; only `fix`/`chore` cherry-picks

### Workflow Process

1. **Feature Development**:

   - Create a branch from `main`: `feature/description` or `fix/description`
   - Implement changes and commit with conventional commit messages
   - Create a pull request into `main`; after review and approval, squash-merge it

2. **Release Process** (release-please):

   - Every merge to `main` updates one release PR, `chore(release): X.Y.Z`
   - Approving and merging it tags the release, builds the images once and opens the deploy PRs

3. **Urgent Fix Process** (rare):
   - Merge the fix to `main`, then usually just merge the release PR
   - Only if something on `main` must not ship: run "Create Release Branch", cherry-pick the fix into
     `release/X.Y.x` through a PR, and merge the patch release PR release-please opens there
   - Nothing is merged back to `main`

## Commit Standards

### Conventional Commits

The repository uses the Conventional Commits format for commit messages:

```
<type>(<scope>): <subject>

<body>

<footer>
```

- **Type**: Describes the kind of change (e.g., feat, fix, docs, style, refactor, perf, test, chore)
- **Scope** (optional): Describes what part of the code is affected
- **Subject**: Short description of the change
- **Body** (optional): Detailed description of the change
- **Footer** (optional): Information about breaking changes and issue references

### Commit Types

- **feat**: A new feature
- **fix**: A bug fix
- **docs**: Documentation changes
- **style**: Changes that don't affect code functionality (formatting, etc.)
- **refactor**: Code changes that neither fix a bug nor add a feature
- **perf**: Performance improvements
- **test**: Adding or fixing tests
- **chore**: Changes to the build process or auxiliary tools

### Commit Validation

Commits are validated using:

- **Husky**: Git hooks for pre-commit and commit-msg validation
- **Commitlint**: Ensures commit messages follow the conventional format
- **GitHub Actions**: Additional validation on push

## Pull Request Process

### PR Requirements

1. **Title Format**: Must follow conventional commit format
2. **Linear Task Reference**: Must include a reference to a Linear task (e.g., `Resolves INT-XXX`)
3. **Description**: Must include:
   - Explanation of changes
   - Objectives of changes
   - Any changes to existing behavior
   - New dependencies introduced
   - Technical or performance considerations

### PR Checklist

Developers must ensure:

- Code follows project style guidelines
- No breaking changes are introduced
- All related documentation is updated
- All changes are manually tested
- PR is limited to 10 file changes
- PR is limited to one Linear task
- Relevant test cases are added

### PR Review Process

1. Create a pull request with the required information
2. Automated checks run (linting, tests, etc.)
3. Reviewers check for:
   - Appropriate PR title
   - No exposed credentials or confidential data
   - Code quality and adherence to standards
4. After approval, the PR can be merged

## CI/CD Pipeline

### GitHub Actions Workflows

The repository uses GitHub Actions for CI/CD with the following key workflows:

#### Verification Workflows

1. **Verify** (`verify.yml`):

   - Runs on pull requests
   - Checks for formatting and linting errors
   - Ensures code follows style guidelines

2. **Commitlint** (`commitlint.yml`):

   - Runs on push
   - Validates commit messages follow conventional format

3. **Check PR Title** (`check-pr-title.yml`):

   - Runs on pull request creation and updates
   - Ensures PR titles follow conventional commit format

#### Build and Release Workflows

1. **Build Docker Image** (`build-push-docker-image.yml`):

   - Builds Docker images for both ARM64 and AMD64 architectures
   - Runs tests inside the Docker container
   - Pushes images to DockerHub
   - Creates multi-architecture manifests

2. **Release Please** (`release-please.yml`): keeps the release PR open; merging it tags and
   publishes the release, tags `go/vX.Y.Z`, then calls `release-build.yml`

3. **Release Build** (`release-build.yml`): builds the transformer and UT images once from the release
   commit, then `release-deploy.yml` (staging and prod deploy PRs), the ingestion-service update and Slack

4. **Other release workflows**:
   - `prepare-for-dev-deploy.yml`: `latest` dev images on every merge to `main`
   - `release-pr-reminder.yml`: lists deploy PRs still open on the release PR
   - `create-release-branch.yml`: creates `release/X.Y.x` for an urgent patch
   - `prepare-for-prod-rollback.yml`: rollback PRs

### CI/CD Process Flow

1. **Development**:

   - Developer creates a feature branch and implements changes
   - Pre-commit hooks run tests and linting locally
   - Developer creates a pull request

2. **Continuous Integration**:

   - GitHub Actions run verification workflows
   - Code is checked for style, formatting, and commit message format
   - Tests are run to ensure functionality

3. **Review and Approval**:

   - Code is reviewed by team members
   - Automated checks must pass
   - PR is approved and merged to main

4. **Release Preparation**:

   - release-please updates the release PR (version bump and changelog) on every merge

5. **Continuous Deployment**:
   - Merging the release PR tags and publishes the release
   - Docker images are built once from the release commit and pushed
   - Staging and prod deploy PRs are opened

## Git Hooks

The repository uses Husky for Git hooks:

1. **Pre-commit Hook**:

   - Runs tests: `npm run test:ts:silent && npm run test:js:silent`
   - Runs linting on staged files: `npx lint-staged`

2. **Commit-msg Hook**:
   - Validates commit messages: `commitlint --edit`

## Versioning

The repository uses Semantic Versioning (SemVer) with automated version calculation:

1. **Version Format**: `MAJOR.MINOR.PATCH` (e.g., `1.2.3`)
2. **Version Bumping**:
   - A `feat` since the last release bumps the MINOR version; otherwise the PATCH version is bumped
   - Create a `release/X.Y.x` branch only for a minor older than the one in `main`'s release PR, or both would release the same version
   - Every commit type is releasable, so every merge to `main` updates the release PR
3. **Tools**:
   - `release-please`: version bumping, changelog and GitHub releases (`release-please-config.json`)

## Release Process

See `docs/RELEASE_PROCESS.md` for the full process.

1. **Release**: approve and merge the release PR on `main` (read the pending-deploy comment first)
2. **Build and deploy**: the images are built once, and staging and prod deploy PRs are opened; a person merges them
3. **Urgent fix**: merge the fix to `main`; if `main` cannot ship, run "Create Release Branch", cherry-pick
   the fix into `release/X.Y.x` and merge the patch release PR there. Nothing is merged back to `main`
