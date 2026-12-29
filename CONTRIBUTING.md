# Contributing to THINK

Read the [conduct policy](CODE_OF_CONDUCT.md) and [pending terms](docs/LICENSING.md). Feedback and reproducible issues are welcome now. Wait for confirmed licensing terms before submitting code.

1. Fork the repository, clone your fork and create a focused branch with `git switch -c test/skill-boundary`.
2. Follow the [README setup](README.md). Build before type checking because packages consume generated declarations.
3. Pick a [starter task](docs/FIRST_CONTRIBUTION.md). Use strict TypeScript, explicit exported types, ESM .js import suffixes and the surrounding two-space style. Use temporary directories and synthetic fixtures.
4. Run `pnpm lint --deny-warnings`, `pnpm build:packages`, `pnpm typecheck`, `pnpm test` and `pnpm audit`. Update the lockfile with pnpm when dependencies change.
5. Inspect `git diff --cached` for private data. Make a small descriptive commit. Open a pull request against main describing the behavior, tests, compatibility and privacy impact. Link any issue and explain untested paths.

For an isolated test environment, run `docker build -t think-check .` then `docker run --rm --network none think-check`. This image runs tests and exposes no server.
