# Contributing to Actually Relevant

Thanks for your interest in contributing to Actually Relevant! This is a non-commercial, AI-curated news platform built to surface stories that matter to humanity. The project is open source under AGPL v3 and is actively seeking a long-term institutional steward. Whether you're fixing a bug, suggesting a feature, or improving documentation, your help is welcome.

## Getting Started

See [README.md](README.md) for local development setup (prerequisites, database, environment variables, dev servers).

Once you're up and running, check the `.context/` directory — it has detailed documentation for every subsystem (content extraction, LLM analysis, newsletter pipeline, authentication, and more). The "Context Files" table in [CLAUDE.md](CLAUDE.md) lists all available files and what they cover.

## How to Contribute

### Bug Reports

Open a [GitHub Issue](../../issues) with:

- A clear description of the problem
- Steps to reproduce
- Expected vs. actual behavior
- Browser/OS/Node version if relevant

### Feature Suggestions

Open a [GitHub Issue](../../issues) to discuss the idea before writing code. This helps avoid duplicate effort and ensures the feature fits the project's direction. Describe the problem you're solving, not just the solution you have in mind.

### Pull Requests

1. Fork the repository and create a branch from `main`.
2. Make your changes in focused, well-scoped commits.
3. Include tests for new features or bug fixes (Vitest for both client and server — run `npm run test --prefix client -- --run` and `npm run test --prefix server`).
4. Follow the existing code conventions documented in `CLAUDE.md` (logging, retry logic, config patterns, American English in UI text, etc.).
5. Before opening the pull request, run the checks CI runs on it, in both packages (replace `<pkg>` with `client` and then `server`). What each check does and why is in [`.context/ci.md`](.context/ci.md):
   ```bash
   npm run lint --prefix <pkg>            # ESLint; warnings fail too
   npm run format --prefix <pkg>          # Prettier; CI runs format:check
   npm run typecheck --prefix <pkg>
   npm run test:coverage --prefix <pkg>   # tests plus the coverage floor; the server's needs TEST_DATABASE_URL, a local *_test database
   npm run build --prefix <pkg>
   ```
   If you added or changed a migration, also run `npm run check:migrations --prefix server`.
6. Open a pull request against `main` with a clear description of what changed and why.

### Code Style

Follow the conventions already established in the codebase. Key points:

- TypeScript throughout (client and server)
- Use `createLogger('module')` for logging — no `console.log` in application code
- Wrap external HTTP calls with `withRetry()`; LLM calls rely on the OpenAI SDK's own retries (`maxRetries` in `createChatModel()`), so don't wrap them too
- Server config lives in `server/src/config.ts`
- American English in all user-facing text

### Commits

Write clear, descriptive commit messages. Keep changes focused — one logical change per commit. If a PR touches multiple subsystems, explain why in the PR description.

## Contributor License Agreement

Actually Relevant is licensed under [AGPL v3](LICENSE). The project is exploring transfer to a long-term institutional steward (like a nonprofit, news, or civic tech organization) — see [actuallyrelevant.news/stewardship](https://actuallyrelevant.news/stewardship) for background on this model.

To preserve the ability to offer a future steward flexible licensing terms as part of that transfer, we use a lightweight contributor agreement:

**By submitting a pull request, you agree that:**

1. Your contribution is your original work (or you have the right to submit it).
2. You license your contribution under the AGPL v3, consistent with the project's existing license.
3. You grant the project maintainer the right to relicense your contribution under different terms as part of a stewardship transfer.

This is similar to a Developer Certificate of Origin (DCO). No separate form or CLA signing process is required.

**Note for potential stewards:** Organizations interested in running actuallyrelevant.news long-term can receive more accommodating license terms directly from the copyright holder. See [actuallyrelevant.news/stewardship](https://actuallyrelevant.news/stewardship).

## Code of Conduct

Be respectful and constructive. This is a small, non-commercial project built in good faith. We expect contributors to:

- Be welcoming to newcomers
- Give and receive feedback gracefully
- Focus on what's best for the project and its users
- Assume good intentions

Harassment, personal attacks, and bad-faith behavior won't be tolerated.

## Questions?

Open a [GitHub Issue](../../issues) or email [contact@actuallyrelevant.news](mailto:contact@actuallyrelevant.news).
