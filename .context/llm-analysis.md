# LLM Analysis Pipeline

The analysis pipeline uses LangChain + OpenAI to evaluate story relevance through three stages. All stages use `withStructuredOutput` + Zod schemas for reliable parsing. Schema `.describe()` annotations carry format guidance (including Markdown instructions for longer text fields), so prompts use declarative constraints rather than procedural step-by-step instructions.

## Model Configuration

Configuration is centralized in `server/src/config.ts`. Three model tiers are available:

| Tier | Default Model | Reasoning Effort | Used By |
|------|--------------|-----------------|---------|
| Small | `gpt-6-luna` | `low` | Dedup confirmation, related-stories re-rank, reclassification and emotion-only tagging, story research steps (neighbour confirmation, queries, extraction, earlier coverage, fact check; `.context/story-research.md`; the extraction steps at a setting of their own, `low` too by default, below), story context steps (structure, extraction, figure check, record check, fact check, box check; `CONTEXT_STEP_TIERS`, `.context/story-context.md`) |
| Medium | `gpt-6-luna` | `medium` | Pre-assessment, full assessment, social story pick, social post text, story research write, repair rounds and derived fields, story context cards' questions (until 2026-11-29 the card write) |
| Large | `gpt-6.1-sol` | `medium` | Editorial selection, newsletter selection, podcast story selection and two-speaker dialogue (`config.podcast.selectModelTier` / `scriptModelTier`; `.context/podcast.md`), story context card drafts (since 2026-11-29, ADR-0086) |

These are the owner's GPT-6 choices of 2026-09-24, from the model eval and blind ratings (`DOCS/2026-09-24_gpt6-eval/results.md`, gitignored). Until then the tiers ran gpt-5-nano, gpt-5-mini and gpt-5.2, all at `medium`; gpt-5-mini/nano's dated snapshots shut down on 2026-12-11. Small and medium are the same model now, so the effort is what tells them apart. The large tier ran gpt-6-sol from 2026-09-24 and was switched to gpt-6.1-sol (same price, same effort) on 2026-10-27, pending the owner's large-tier eval and a podcast listening check (`.context/model-eval.md`, "Large tier: gpt-6-sol vs gpt-6.1-sol"); its prompts were tuned on gpt-6-sol and are unchanged.

Environment variables:
- `OPENAI_MODEL_SMALL` / `OPENAI_MODEL_MEDIUM` / `OPENAI_MODEL_LARGE` — defaults as in the table
- `OPENAI_EFFORT_SMALL` / `OPENAI_EFFORT_MEDIUM` / `OPENAI_EFFORT_LARGE` — reasoning effort per tier, defaults as in the table. One of `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`; any other value throws at startup. Each model accepts a subset: GPT-6 rejects `minimal`, gpt-5-mini/nano and gpt-6.1-sol reject `none`, and `createChatModel` throws for those pairs.
- `RESEARCH_EXTRACTION_EFFORT` — the effort of the research meter's extraction steps (research's extraction, a pass's gap-search extraction and structure call; `passStepEffort`), on the small tier's model in place of its effort. Default `low` since 2026-11-25, which is the small tier's own default, so these steps then run on the tier's client (`getLLMAtEffort`); the setting stays for another effort, and it does not follow `OPENAI_EFFORT_SMALL`. It was `none` from 2026-11-18 (a research cost change: these steps copy what a source states into fields) until the eval's tune half showed fewer facts changed against their source at `low` for about a third more per extraction call (`.context/prompting.md`, "A field described loosely takes whatever fits"; the cost: `.context/story-research.md`, "What the extraction records"). Every other step keeps its tier's. Story context's own runs keep the tier's effort.
- `LLM_DELAY_MS` — rate limit delay between calls (default 500ms)

A set variable beats the default, so a stale `OPENAI_MODEL_*` or `OPENAI_EFFORT_*` on the host silently keeps the old model. Leave them unset unless you mean to override.

Every chat client is built by `createChatModel()` in `server/src/services/llm.ts`: the tier getters, the backfill scripts in `scripts/migrations/`, and the eval harness. Do not construct `ChatOpenAI` elsewhere.

**Text to speech (podcast).** Not an OpenAI tier: the podcast audio is voiced by ElevenLabs `eleven_v4` through Text to Dialogue, pinned as `config.podcast.ttsModelId` with the voice ids beside it, called only from `server/src/lib/elevenlabs.ts` (`.context/podcast.md`). Track its retirement like an OpenAI model's: a model change re-voices the listening test before the job is enabled again, and changes the record in `.context/ai-transparency.md` (row 11).

Before changing a tier's model or effort, run the model eval harness (`.context/model-eval.md`); it compares candidates against each suite's baseline arm on stored data without writing to the database. The large-tier suite compares gpt-6-sol (the default until 2026-10-27) with gpt-6.1-sol; the small- and medium-tier suites' baselines are still the pre-switch gpt-5 models, so rebase those onto today's defaults first (`.context/model-eval.md`).

A new model, or a new API key, also needs OpenAI's text watermark (the owner's decision of 2026-12-08, `.context/ai-transparency.md`, §5): the "Allow text watermarking" setting is chosen per OpenAI project (or organization) and per model, off by default in the API, and nothing in the app can see it. Before a tier or an `OPENAI_MODEL_*` override moves to another model, check that the model is selected there, in the project production's key belongs to; check again whenever production's key changes to one from another project or account. Record the models and the date in the transparency record (§4).

### Prompts and models change together

Prompts are shared by whichever model runs them, and the current ones are tuned for the GPT-6 defaults. Pointing a tier back at a gpt-5 model with an env var keeps these prompts, which shifts that model's output (below). A rollback therefore restores the old code (prompts) and the old models together: redeploy the previous commit with no `OPENAI_MODEL_*` / `OPENAI_EFFORT_*` overrides, since its own defaults are the gpt-5 models. For the GPT-6 migration the rating prompts were recalibrated so gpt-6-luna's 1-10 ratings line up with the stored archive (Luna rated about 0.6 lower than gpt-5-mini on the old wording):
- **Pre-assessment** (`prompts/preassess.ts`): the 5-6 anchor also covers broad change in the important systems of a single country or region; the model rates the development or risk rather than the article's format, counts people exposed to a risk it changes, and, since this rating is only a screen, takes the higher of two adjacent levels. A closing line keeps the issue choice independent of the rating.
- **Full assessment** (`prompts/assess.ts`): the base rating is the best-matching level of the issue's criteria, generic limiting factors apply only where they clearly fit and in proportion, and "final rating" replaces "conservative rating". The marketing blurb asks for 25-30 words, never over 230 characters.
- **Dedup** (`prompts/dedup.ts`): different developments of one ongoing story are not duplicates.

These changes are tuned for Luna and would shift gpt-5-mini and gpt-5-nano: on the new wording gpt-5-mini's full-assessment ratings rose by about 0.3 and 54% instead of 36% of the eval stories reached 5. The ≥5 gate and the per-issue `promptRatings` criteria (the scale readers see) are unchanged. The social-post, full-assessment published-text and selection-date changes shipped in the same switch (below and in `bluesky.md` / `mastodon.md`). Acceptance is checked with `eval:recalibrate` (`.context/model-eval.md`).

### GPT-6 and LangChain

`@langchain/openai` forwards its `reasoning: { effort }` option only for model IDs on its own list of reasoning models (`o*`, `gpt-5*`, and `gpt-6*` since 1.5.14), and silently drops it for any other ID. `createChatModel` therefore sends effort as `modelKwargs: { reasoning_effort }`, which reaches every Chat Completions request whatever the model ID (`llm.test.ts` pins it), so an `OPENAI_MODEL_*` override to a model LangChain does not list yet keeps its effort. `gpt-6-*` stays on Chat Completions (LangChain routes only some gpt-5.x and codex IDs to the Responses API). Never set `temperature`, `topP` or `maxTokens` on these clients: GPT-6 rejects sampling parameters above effort `none`. Never use `method: 'functionCalling'` or bound tools either: GPT-6 Chat Completions function calling works only at effort `none`. The default `withStructuredOutput` method (`response_format` json_schema) is fine.

### Prompt caching

OpenAI caches every request by default (implicit mode: a breakpoint at the end of the last message), which on GPT-5.6 and later bills each uncached prompt as a cache write at 1.25 times the input price and reads none of it back, since every prompt ends in its own data. So caching is off unless a prompt asks for it (ADR-0069, `lib/promptCache.ts`): `createChatModel` sends `prompt_cache_options: { mode: "explicit" }` to a model that takes the controls (`takesCacheControls`: GPT-5.6 and later, GPT-6 with its point releases and snapshots), and an explicit mode with no breakpoint caches and writes nothing. Any other id, older or unknown, gets neither option, since it may reject the request. Every prompt follows the house order (rules first, the call's values last in `<REQUEST>`; `.context/prompting.md`, "House order"), and a prompt whose builder states `Cache: on` (`.context/prompting.md`, "Prompt caching", which lists them) also has a `build…Parts()` that returns `{ stable, data }`, and `promptMessage` sends it as two text blocks with `prompt_cache_breakpoint: { mode: "explicit" }` on the first (30-minute lifetime); to a model without the controls it sends the joined text. The builder's plain string is always `stable + data`. `@langchain/openai` 1.7 forwards both on Chat Completions (`llm.test.ts` pins the request body); OpenAI's guide documents them for the Responses API, so the eval's `--api-check` confirms the server accepts them on each model in use. The answer's `cache_write_tokens` and `cached_tokens` are recorded (`cacheWrite`, `cached` in `LlmTokenUsage`, `tokensOf`) and priced at `modelPrices[...].cacheWrite` and `.cached`.

### Retries

LLM calls are retried by the OpenAI SDK under LangChain, never by `withRetry()`: `createChatModel` sets `maxRetries: 3`, so one `invoke` makes at most 4 attempts, with the SDK's backoff on 408/409/429/5xx and connection errors (honoring `Retry-After`). Wrapping an `invoke` in `withRetry()` as well stacks the two layers (up to 16 attempts, each billed when it reaches the model), so no LLM call site does. `withRetry()` (`server/src/lib/retry.ts`) is for other external HTTP calls (axios: feeds, pages, extraction APIs, Plunk, Bluesky, Mastodon, ElevenLabs, Bunny). Its `isRetryableError()` reads the status from `err.response.status` (axios) or `err.status` (OpenAI SDK), retrying 429 and 5xx. A parse failure (`parsed: null`, a schema mismatch) is not a transport error, and neither layer retries it. The embeddings requests in `services/embedding.ts` follow the same rule: the OpenAI client there is built with `maxRetries: 3` and no `withRetry()` around it, so one request makes at most 4 attempts.

### Flex processing and run costs

Every OpenAI client in the server (`createChatModel`, the embedding client) sends its requests through `openAiFetch` (`services/openaiFetch.ts`). Each attempt it sends, flex attempts and the standard fallback included, goes through the task spend cap when an eval command has installed one (`lib/openaiSpend.ts`; `.context/model-eval.md`, "Spend: the task cap and the folder budget"), which reserves the attempt's worst case before it leaves or answers it with a 402 the SDK does not retry. Production installs no cap, and there that step is the plain `fetch`. Outside a job run `openAiFetch` otherwise only passes requests on. Inside one (the scheduler opens a run scope around each job, `lib/runUsage.ts`; ADR-0059):

- **Flex**: while the job's Flex switch is on (`job_runs.flex`, the Jobs page) and its chain's flex cut-off has not passed, a model request (Chat Completions or Responses, not streamed) goes with `service_tier: "flex"`: half price, slower, and OpenAI may refuse it with 429 when busy (not charged). A refused call is tried at flex `config.llm.flex.attempts` (3) times in all, 5 s then 30 s apart, then sent unchanged at standard price, so a busy period costs more but never fails a run. Embeddings never go at flex. The SDK's own retries sit around this, each attempt coming through again. Every chat call waits up to `config.llm.flex.timeoutMs` (15 min, OpenAI's flex guide), standard calls too.
- **Usage**: each answered request's tokens are read from a copy of the response and recorded in the run at the tier OpenAI says it answered at, priced from `config.llm.modelPrices` (standard USD per 1M tokens, cache reads and writes at their own prices, "Prompt caching" above; flex at `priceFactor` 0.5). A model with no price counts as an unpriced call. Research's web searches add their cost and credits (`lib/tavily.ts`). The run's total is stored in `job_runs.last_run_usage` and shown on the Jobs page (`.context/scheduler.md`, "Cost and flex"), and added to the job's month for the Spending page ("Spending" there).

Anything a person starts outside a job (an admin click, a script, the eval) goes at standard price and records nothing. Flex is OpenAI's own service tier: while the chat models go to another host than `api.openai.com` ("Using another provider", below) `config.llm.flex.offered` is false and nothing asks for it, whatever a job's switch says; a base URL naming `api.openai.com` keeps it offered. Starting state (migration `20261116120000_job_chains_and_flex`): Flex on for every job (owner, 2026-11-16; the column defaults to on, so a new job starts on too). The fallback keeps a busy flex queue from failing a run, and the daily edition's flex cut-off (4.5 hours after its start) keeps a slow flex queue from delaying publication for long; the per-run flex and fallback counts on the Jobs page show whether a job is better off at standard price.

### Using another provider

The engine talks to OpenAI unless told otherwise, and any server that speaks OpenAI's API can stand in for it (OpenRouter, Azure OpenAI's v1 endpoint, Ollama, vLLM, LM Studio, LiteLLM) without a code change. Production is assumed to set none of these settings (whether it sets `OPENAI_BASE_URL` is open question q5, `.context/ai-transparency.md`, §11); unset, every client is built exactly as before (`llm.test.ts` pins the chat request's address and body, `embedding.test.ts` the embedding client's options), and one naming `https://api.openai.com/v1`, with or without a trailing slash, behaves the same, flex included. `lib/openaiEndpoints.ts` holds the rules below; config.ts applies them at startup.

| Setting | What it does |
|---|---|
| `OPENAI_BASE_URL` | The server the chat models go to, as an absolute URL up to where `/chat/completions` follows (`http://localhost:11434/v1`, `https://openrouter.ai/api/v1`, `https://<resource>.openai.azure.com/openai/v1`); trailing slashes are dropped. https anywhere; plain http only to this machine or a private network (localhost, `127.x`, `::1`, `10.x`, `172.16`–`31.x`, `192.168.x`, `.local`, `.localhost` and `.internal` names, and single-label Docker names such as `ollama`), since it would carry the key unencrypted. Anything else, or a URL with a user name or password in it, stops the server at startup; the error names the variable and at most the host, never the value. Passed to the clients explicitly, so the libraries' own reading of the variable (the OpenAI SDK reads it, LangChain reads it after `OPENAI_API_BASE`) never decides. |
| `OPENAI_API_BASE` | LangChain's older name for the same setting, which it reads ahead of `OPENAI_BASE_URL`. Read only while `OPENAI_BASE_URL` is unset, under the same rules, so it cannot bypass them. |
| `OPENAI_MODEL_SMALL` / `_MEDIUM` / `_LARGE` | The tier models (above), set to names the server knows (`openai/gpt-6-luna` on OpenRouter, the deployment name on Azure, `llama3.3:70b` on Ollama). The GPT defaults are sent unchanged otherwise. |
| `OPENAI_API_KEY` | The server's key. A local server that needs none still needs a value: any placeholder, such as `local`. The engine does not invent one, because the SDK refuses to build a client without a key, and the eval commands decide whether they can call a model from this variable being set. |
| `OPENAI_EMBEDDINGS_BASE_URL` | Embeddings' own server, up to where `/embeddings` follows, under the same rules; unset, they go where the chat models go. Set it to `https://api.openai.com/v1`, with OpenAI's key in `OPENAI_EMBEDDINGS_API_KEY`, to keep OpenAI's embeddings under another chat provider. |
| `OPENAI_EMBEDDINGS_API_KEY` | That server's key; unset, `OPENAI_API_KEY`. Required once embeddings go to another host than the chat models: the server refuses to start without it, so that the chat server's key is never sent to the embeddings host (`local` for a local server that needs none). |
| `EMBEDDING_MODEL` | Default `text-embedding-3-small`. |

**The embedding size is fixed at 1536.** The `story_embeddings.embedding` column is `vector(1536)` (`config.embedding.dimensions`, `.context/embeddings.md`), every request asks for `dimensions: 1536`, and `services/embedding.ts` refuses a vector of any other length with an error naming `EMBEDDING_MODEL`, before it reaches the database or a search. So the embedding model must return 1536 values, or shorten to 1536 when asked (Matryoshka-trained models, such as OpenAI's text-embedding-3 family, where the server supports it); a server that rejects the `dimensions` field cannot be used for embeddings. Another size means a migration of the column and its HNSW index; switching to another model of the same size still means re-embedding every story, since vectors of two models are not comparable and the content hash does not change (`npm run migration:backfill-embeddings --prefix server -- --override`, `.context/embeddings.md`).

**What the server must take.** Chat Completions with `response_format` `json_schema` (every structured call: LangChain picks that method for any model id but the `gpt-3` and `gpt-4` ones; there is no function-calling fallback), and a `reasoning_effort` field on every request (`modelKwargs`, above). A model id matching `takesCacheControls` (GPT-5.6 and later, GPT-6) also gets OpenAI's `prompt_cache_options` and `prompt_cache_breakpoint` fields; any other id gets neither. A server that refuses fields it does not know, or a model that ignores `json_schema`, fails those calls: LiteLLM with `drop_params: true` in front of it drops the unknown fields. Every chat call waits up to 15 minutes (`config.llm.flex.timeoutMs`).

**OpenAI-only, and how each degrades elsewhere:**
- **Flex processing**: never asked for at another host (above). Jobs run at the server's normal price and speed; the Jobs page's flex counts stay at 0.
- **Prices and spend**: `config.llm.modelPrices` knows OpenAI's models only. Another model's calls are counted as unpriced calls (`lib/runUsage.ts`): the Jobs and Spending pages show their tokens and $0, never a guess. So a fork with no prices records $0 spend, and the spending warning levels (`.context/scheduler.md`, "Spending") never fire. A priced id served by another provider (an Azure deployment named `gpt-6-luna`) is costed at OpenAI's price.
- **Story research and the research pass refuse to run** while one of research's step models, the small and medium tiers, has no price (`services/researchSwitch.ts`; the admin's refusal and the Jobs page's note name the models), because their monthly cap cannot count unpriced spend. The switch does not check the large tier, which only the research pass's Background step uses (`services/researchPassBackground.ts`): with an unpriced large model the pass starts, and its Background step fails closed before its call is made, since the pass's meter prices each call ahead (`services/researchCalls.ts`) and `callCostUsd` throws for a model without a price. Adding the model's row to `config.llm.modelPrices` is a code change, on purpose.
- **The eval harness** compares fixed OpenAI model ids priced in `lib/apiPrices.ts`, and its spend cap refuses any model without a row there (`.context/model-eval.md`). It measures another provider's model once that model has an arm and a price row there: a code change in a fork, not a setting.
- **OpenAI's text watermark** (`.context/ai-transparency.md`, §5) exists only at OpenAI. A fork on another provider loses it and updates its own transparency record.

**Quality will differ.** Every prompt was written and calibrated on OpenAI's GPT-5 and GPT-6 reasoning models ("Prompts and models change together" above, `.context/prompting.md`): ratings, the ≥5 gate, dedup and selection were tuned to their output. Another model will rate, deduplicate and select differently, smaller local models most of all. Measure before publishing: the eval harness (`eval:models`, `eval:recalibrate`, `.context/model-eval.md`) compares a candidate's output with a baseline on stored stories once the model is added as above.

## Prompts Directory

Prompt templates live in `server/src/prompts/`:

| File | Contents |
|------|----------|
| `shared.ts` | `Guidelines` interface, `buildGuidelinesXml()`, `escapeXml()` (re-exported from `lib/xml.ts`) |
| `preassess.ts` | `buildPreassessPrompt()` — batch screening + issue classification |
| `reclassify.ts` | `buildReclassifyPrompt()` — issue + emotion reclassification (no rating) |
| `assess.ts` | `buildAssessPrompt()` — full analysis |
| `select.ts` | `buildSelectPrompt()` — editorial curation |
| `podcast.ts` | `buildPodcastPrompt()` — the weekly two-speaker dialogue (segue rule, untrusted `<STORIES>`) |
| `podcast-select.ts` | `buildPodcastSelectPrompt()` — the week's 4-5 stories for audio |
| `uplifting-select.ts` | `buildUpliftingSelectPrompt()` — 10 of the week's uplifting stories for the Actually Uplifting newsletter, called only when there are more than 10 (`.context/newsletter-podcast.md`, "Editions") |
| `research.ts` | `buildQueriesPrompt()`, `buildExtractionPrompt()`, `buildEarlierPrompt()`, `buildWritePrompt()`, `buildFactCheckPrompt()` — story research, the admin action, and `eval:research` (`.context/story-research.md`; untrusted fetched text in escaped XML); story context reuses `buildFactCheckPrompt()` unchanged, and its rules carry one rule for a context fact's record ("[Record: …]", ADR-0080), inert in research's own check, whose evidence holds none; `FACT_RECORD` and `RECORD_GOVERNS`, the two sentences every prompt that shows context facts uses for the record |
| `storyContext.ts` | `buildStructurePrompt()`, `buildContextExtractionPrompt()`, `buildFigureCheckPrompt()`, `buildRecordCheckPrompt()` — story context's structure, pass-2 extraction, figure check (whether a recorded number is given by its source's words; small tier, not cached) and record check (`.context/story-context.md`; untrusted fetched text in escaped XML: the extraction's page text and the checks' source sentences) |
| `contextCards.ts` | `buildQuestionPrompt()`, `buildDraftPrompt()` and each card type's blocks — the context cards' question (medium tier) and draft (large tier), one generic prompt each holding a type's `<CARD>` block (`.context/story-context.md`, "The cards") |
| `outputLanguage.ts` | `withOutputLanguage()`, `outputLanguageBlock()`, `READER_LANGUAGE_NAME` — the one `<OUTPUT_LANGUAGE>` block every prompt whose output readers see opens with when the site profile's language is not English; with an English profile the prompt is unchanged (`.context/site-profile.md`, "Language") |
| `index.ts` | Barrel re-exports all builders and types |

A service turns its loaded rows into a builder's input with an exported pure function in `server/src/services/promptInputs.ts` (the Bluesky and Mastodon draft inputs live in those services), and the model-eval harness calls the same functions (`.context/model-eval.md`). Change a call site's input there, never inline in the service; `promptInputs.test.ts` pins the prompts each one sends, so update its snapshot only for an intended change.

## Schema-Driven Format Guidance

The Zod schemas in `server/src/schemas/llm.ts` use `.describe()` to tell the LLM how to format each field. Key format decisions:

- **Markdown output**: `factors`, `limitingFactors`, `relevanceCalculation`, and `relevanceSummary` use Markdown with bold labels (e.g., `**Factor name:** explanation`)
- **Plain text**: `summary`, `quote`, `relevanceTitle`, `marketingBlurb` remain plain text
- **Emotion tags**: The four emotion definitions (`EMOTION_TAG_DEFINITIONS`, `prompts/shared.ts`) are embedded in the schema description; research's write schema reuses them for the tag of the story it writes, recorded in the run only (`schemas/research.ts`). The prompt block (`EMOTION_TAGS_PROMPT_BLOCK`) and the compact definitions say the same and change together. **Uplifting leans glass half full** (owner decision 2026-11-30): it judges the main development, so real progress with remaining obstacles, an unfinished goal or open questions is uplifting, not calm; calm is neutral or mixed news whose main development is not progress, routine product or business updates among them; an election result, a party's or team's win or a new government is never uplifting, whatever it may lead to. Before, a doubt bar on uplifting alone ("When in doubt, use calm") made any caveat calm, and the Actually Uplifting edition, which draws only on uplifting stories, went out with one story in week 48. Measured with `eval:recalibrate --steps preassess --repeat 3` (the tag's proxy, `.context/prompting.md`) on a fresh sample of 300 stories crawled 2026-10-15 to 2026-11-19 (61 published), before and after (`DOCS/2026-11-30_uplifting-tag-eval` in the cloud session's worktree): uplifting went from 18 to 73 stories by majority of runs (published: 3 to 12 of 61) and calm from 138 to 85, 50 of the moves calm to uplifting and 5 from frustrating or scary; ratings and issues held (paired rating change -0.04 ± 0.05, share at ≥5 30.8% to 30.0%, published passing the gate 85.2% to 88.5%, issue agreement 86.1% to 86.0%). Emotion agreement with stored tags fell from 83.6% to 70.0%, the intended change. That first wording only said "not for outcomes whose goodness depends on a political side", which let one-side outcomes through (an election win framed as hope for deforestation, a PAC's congressional wins, a pro-EU government, a football match), and minor product updates (a launcher, a mobile tariff) read as uplifting. The owner then named elections, wins and new governments outright and added routine product or business updates to calm (same sample, 3 runs): uplifting 49 of 300 (published 10 of 61), and all four political cases, the match and most product updates went back to calm, though a few software updates stayed uplifting. It also took individual sporting achievements (a world number one, a youth Olympic gold), uplifting under the old wording too, to calm: "a team's win" reaches them. Ratings against the old wording: paired change +0.03 ± 0.05, share at ≥5 33.4%, issue agreement 85.5%, emotion agreement with stored 73.0%; on the 61 published stories alone the paired change was +0.15 ± 0.09 (+0.08 ± 0.08 on the first wording), with the published share passing the gate at 88.5% against 85.2%: recheck it on a larger published sample before reading it as a shift. Stored tags were not re-tagged

## Shared Batch Classification

Both pre-assessment and reclassification use `runBatchClassification()` in `analysis.ts` — a generic helper that handles DB fetching, issue slug resolution, batching, semaphore-gated concurrent LLM calls, progress reporting, and DB transaction writes. Callers provide the LLM instance, schema, prompt builder, and an update function that determines which fields to write per story. The `fallbackToFeedIssue` option controls whether stories omitted from the LLM response get their `issueId` overwritten to the feed default (enabled for pre-assessment, disabled for reclassification to preserve existing assignments).

## Analysis Stages

### 0. Reclassification (Batch, Non-destructive)

Re-runs issue classification and emotion tagging without changing ratings or status. Uses the small model. Triggered manually via the admin bulk "Reclassify" action. Does not overwrite any fields for stories the LLM omits from its response.

**A researched story's tag is its own, and these write it** (owner decision 2026-11-30, ADR-0085; `runBatchClassification`, for pre-assessment, reclassification and the emotion-only tagging alike): they judge the original article and write their tag to the `emotion_tag` column whether or not the story has a researched version, since research never writes the tag (it records its own in the run only, `.context/story-research.md`, "Applying a run"). No apply or revert touches the column, so their rows carry no fence on the research snapshot. From 2026-11-14 to 2026-11-30 they wrote a researched story's tag into its snapshot instead and left the column to research's tag.

**Zod schema**: `reclassifyResultSchema` — array of `{ articleId, issueSlug, emotionTag }`

**Use case**: Fix misclassified issues or update emotion tags after issue definitions change, without re-running the full pipeline.

### 1. Pre-assessment (Batch)

Screens multiple stories per LLM call (`config.preassess.batchSize`, 10 per batch). The caller cuts batches by count; `formatArticlesBlock()` renders every story it receives, so nothing is dropped between batching and the prompt. In a single call, the LLM classifies each story into the most relevant issue, assigns a relevance rating (1-10) on the generic impact scale, and assigns an emotion tag. Uses the medium model with medium reasoning effort. All stories are batched together regardless of issue — pre-assessment uses only the generic rating scale (1-10 impact criteria), not issue-specific guidelines. Falls back to `story.feed.issueId` if the LLM returns an invalid issue slug.

**Zod schema**: `preAssessResultSchema` — array of `{ articleId, issueSlug, rating, emotionTag }`

**Threshold**: Only stories rated >= `config.assess.fullAssessmentThreshold` (5) proceed to full assessment; an issue's `minPreRating` overrides it for that issue.

**Precedence**: Downstream code (assessStory, podcast, RSS feeds) uses `story.issue ?? story.feed.issue`.

### 2. Full Assessment (Individual)

Detailed analysis of a single story. Produces structured fields covering relevance factors, limiting factors, ratings, summary, title, and marketing blurb. Uses the medium tier (`config.assess.modelTier`).

Every field except the key quote and its attribution is published as written, so the prompt forbids text about the input ("the article says…", "the supplied excerpt does not quantify…") and gives Bad/Good pairs. gpt-6-luna did this in 29 of 50 eval outputs on a bare "do not refer to the article" (relevance summary only); the general rule with examples brought it to 2 of 50 (2026-09-24, `eval:recalibrate` meta-commentary criterion).

**Uplifting headlines.** The emotion tag comes from the pre-assessment, which reads only the source headline and the start of the text; the full assessment writes our headline afterwards. A story tagged `uplifting` gets a `<TONE>` block asking the title to lead with the progress and the marketing blurb to open with it, leaving obstacles to the summary and limiting factors, without overstating. Before it, the two steps could disagree: a story on polio's near-eradication went into Actually Uplifting as "Polio vaccines still cannot reach every child" (2026-11-07). Every other tag, and no tag, gets the prompt unchanged, so ratings for those stories cannot shift. The eval fixtures carry no tag, so `eval:models` and `eval:recalibrate` measure the untagged prompt. Stories already published keep their headline until they are re-assessed. **A researched story's tag is its own too** (owner decision 2026-11-30, ADR-0085, reversing the 2026-11-14 swap): research's write step tags the story it writes, but that tag is recorded in the run only and never applied (`.context/story-research.md`, "What a run does"). A re-assess of a researched story writes the single-source analysis back and reads the story's own tag for its `<TONE>` block, as on any story, writing no tag. Its write is fenced on the research snapshot it read as well as on the status: an apply or a revert during its model call skips it, since it would otherwise clear a snapshot it never read and undo an editor's choice of version.

**Zod schema**: `assessResultSchema` — the largest schema, with detailed `.describe()` annotations guiding Markdown format for analytical fields.

### 3. Selection (Batch)

Takes all recently analyzed stories, formats them as XML with their AI metadata, and asks the LLM to select the top 50% by comparing articles directly. Uses the large model (important final curation step) with medium reasoning effort.

Each candidate shows its source's publication day (`story.sourceDatePublished`, from the feed or page; `unknown` when neither gave one) and the prompt gives today's date, so a stale item (a years-old report re-crawled today) can be recognised. The model is told to prefer recent developments and that recency never changes how many it selects. `buildSelectPrompt(stories, toSelect, today)` takes today explicitly so tests and the eval can fix it.

**Zod schema**: `selectResultSchema` — `{ selectedIds: string[] }`

## Issue-Specific Guidelines

Each Issue (topic category) has three prompt sections stored in the database:
- `promptFactors` — relevance factors specific to this topic
- `promptAntifactors` — topic-specific limiting factors
- `promptRatings` — rating criteria (1-10 scale definitions)

These are injected into prompt templates as `<FACTORS>`, `<TOPIC-SPECIFIC LIMITING FACTORS>`, and `<CRITERIA>` XML sections. They are used only in full assessment (stage 2), not in pre-assessment.

## Modifying Prompts or Output Format

To change prompts: edit the relevant file in `server/src/prompts/`. To change output format: update both the prompt AND the Zod schema in `server/src/schemas/llm.ts`. The schema `.describe()` annotations directly affect LLM output format.

See `.context/prompting.md` for the GPT-5/GPT-6 reasoning-model prompt design principles that must be followed when modifying prompts.

## Key Files

| File | Role |
|------|------|
| `server/src/config.ts` | Centralized config: model names, reasoning effort (`parseEffort`), another provider's base URLs (`parseBaseUrl`), rate limits, batch sizes |
| `server/src/services/llm.ts` | LLM client: `createChatModel()`, `getSmallLLM()`, `getMediumLLM()`, `getLargeLLM()`, rate limiting |
| `server/src/prompts/` | Prompt builders (shared, preassess, assess, select, podcast) |
| `server/src/services/analysis.ts` | Orchestration: runBatchClassification, preAssessStories, reclassifyStories, assessStory, selectStories |
| `server/src/schemas/llm.ts` | Zod schemas with `.describe()` format guidance for all LLM output |
