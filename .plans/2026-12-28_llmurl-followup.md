# Follow-up: OpenAI-compatible base URLs (branch claude/n5tsjs-llmurl, commit 88dfe0f)

## Controversial Decisions
- **.context/ edits made though the handbook skills were missing.** ashoka-engineering not loaded: plan-decisions, adr, project-context, arch-overview. The implementer's guard says to write no `.context/` change then. The caller asked for these edits explicitly, the repo's CLAUDE.md requires a behavior doc and the AI-transparency record to change with the code, and the global CLAUDE.md says to follow the repo's conventions when the skills are missing. So I edited three existing topic files (llm-analysis.md, embeddings.md, ai-transparency.md) in their own format. I wrote no ADR and made no CLAUDE.md change. To undo: revert those three files.
- **(Superseded in the review-fix commit.) The base-URL variables left render.yaml** and went into the blueprint test's `NOT_SET_IN_PRODUCTION` ("for forks", assumed unset, q5), the repo's convention for variables production does not set. A value already set in the Render dashboard stays there either way.
- **Review fixes (second commit):** rules now live in `server/src/lib/openaiEndpoints.ts` (config.ts calls it).
  - A base URL whose host is `api.openai.com` counts as OpenAI: flex stays offered. Trailing slashes are dropped, so `https://api.openai.com/v1/` becomes the SDK's own default.
  - `OPENAI_API_BASE` is read like `OPENAI_BASE_URL` (same parser, same flex rule) only while `OPENAI_BASE_URL` is unset. This order is the reverse of LangChain's, which reads `OPENAI_API_BASE` first. If production had both set to different hosts, chat now goes to `OPENAI_BASE_URL` where LangChain used to pick `OPENAI_API_BASE`. That is very unlikely, and the rule is documented. Embeddings follow `OPENAI_API_BASE` too, where the SDK used to ignore it.
  - Plain http is accepted only for localhost, `127.x`, `[::1]`, `10.x`, `172.16–31.x`, `192.168.x`, single-label names, and `.local` names. I also added `.localhost` and `.internal` (for `host.docker.internal`). IPv6 private ranges other than `::1` are refused.
  - **Residual risk:** `http://api.openai.com/...` now stops startup. Before, the libraries would have sent the key in clear and almost certainly failed. If production set exactly that, a deploy would fail its startup and the previous deploy would keep serving.
  - The embeddings key rule compares hostnames, not ports: `localhost:11434` (chat) and `localhost:8000` (embeddings) share a key without `OPENAI_EMBEDDINGS_API_KEY`.
  - The unit test project in `vitest.config.ts` blanks the four variables, so a developer's shell cannot change test results.
- **OPENAI_EMBEDDINGS_API_KEY added** (not in the brief). A separate embeddings server usually needs its own key. Without one, the chat key would go to the embeddings host.
- **No automatic placeholder for OPENAI_API_KEY.** A keyless local server needs any value set, such as `local`. Without one, the SDK refuses to build a client, and the eval commands decide whether they can call a model from this variable being set.
- **The embedding length check runs everywhere, OpenAI included.** OpenAI always returns 1536 values, so production cannot fail on it. The fixtures in embedding.test.ts became 1536-long vectors.
- **Kept the name OPENAI_BASE_URL.** The OpenAI SDK and LangChain already read it on their own. Before this change, setting it already redirected chat and embeddings, but flex was still asked for and the value was never checked.

## Decisions to Review
- None written as ADRs (adr skill not loaded). If the owner wants one, it would cover "chat and embeddings may go to any OpenAI-compatible server through OPENAI_BASE_URL / OPENAI_EMBEDDINGS_BASE_URL; flex is never asked for there; the embedding size stays 1536". Review may be required: it is a supported-provider promise to forks.

## Records to Refresh
- `.context/ai-transparency.md`: updated in place with one sentence (a fork on another provider updates its own record). Nothing is stale for this instance, which still runs on OpenAI.
- No model cards, data inventory or DPIA-lite found to check. The records skill was not loaded.

## Suggested Follow-Up Work
- Prompt-cache fields (`prompt_cache_options`, `prompt_cache_breakpoint`) are chosen by model id, not by provider. An Azure deployment named `gpt-6-luna` would get them. They could also be gated on `config.llm.flex.offered`-style "talking to OpenAI" if a fork reports rejections. Cost: touches promptMessage's callers.
- `reasoning_effort` is always sent. A server that rejects unknown fields needs LiteLLM with `drop_params` in front (documented). An `OPENAI_EFFORT_*=omit` value would remove that need. Cost: widens the ReasoningEffort type across research and eval code.
- Pricing another provider's model for research's cap and the eval needs a code change (`config.llm.modelPrices`, `lib/apiPrices.ts`). An env-provided price table would let forks run research without code changes. Cost: a parser and the cap's trust in operator-given prices.

## User Input Needed
- Before landing, check whether the API service's Environment page on Render sets `OPENAI_BASE_URL` or `OPENAI_API_BASE` (q5). If one is set to a non-OpenAI host, flex is now off for every job. If one is malformed, uses plain http to a public host, or carries credentials, startup is refused.

## Implementation Issues
- Review-fix commit: the review step (step 5) was skipped because this agent had no Agent tool. The caller should run code review on the commit.
- DB tests and `test:coverage` were not run (no TEST_DATABASE_URL set up for this worktree). The change touches no DB code, and all new lines are covered by unit tests.
- The worktree needed `prisma generate` (run with a placeholder DATABASE_URL, no connection made) before typecheck could pass. That issue was already there and has nothing to do with this change.

## Landing Queue
- repo: actually-relevant (owner's), branch `claude/n5tsjs-llmurl`, base `main`, folder `.claude/worktrees/llmurl`. Push only, after review. Every push to main deploys to production. Production is assumed to set none of these variables (q5, unverified: check the Render dashboard for OPENAI_BASE_URL / OPENAI_API_BASE before landing). Unset, or set to https://api.openai.com/v1, behavior is unchanged. Remote protection: check at landing.

## Mod code and load settings written
- none
