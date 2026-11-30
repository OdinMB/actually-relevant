# Decision log

The repository's architectural decisions, oldest first. Each decision lives in its own file under
`.context/decisions/`; this index lists them by title. Unlike the rest of `.context/`, the log is a
historical record: entries are appended and never rewritten. An accepted entry that no longer holds
is superseded by a later one, and both stay, the older one marked as superseded.

To add one: take the next free id, counting the ids listed here and the stub ids in every plan
under `.plans/` and `.plans/completed/` (which is why an id can be missing from this list); create
its file, `.context/decisions/NNNN-<short-slug>.md`; and add its line at the bottom of this list.

- [ADR-0003 · Produce episodes as a stage machine on the Podcast row, fenced by a DB lease, with TTS chunks in Postgres until upload](decisions/0003-podcast-stage-machine-and-lease.md)
- [ADR-0005 · Assemble, loudness-normalise and tag episode MP3s with a pinned ffmpeg-static binary](decisions/0005-ffmpeg-static-episode-assembly.md)
- [ADR-0007 · Voice episodes with ElevenLabs eleven_v4 Text to Dialogue through a thin axios client](decisions/0007-elevenlabs-text-to-dialogue-client.md)
- [ADR-0008 · Pause interactive episodes for review through a per-row mode, a selected stage and explicit admin rewinds](decisions/0008-podcast-review-modes-and-rewinds.md)
- [ADR-0009 · Track podcast runs from the episode lease in an app-level admin provider that drives a persistent, clickable toast](decisions/0009-podcast-run-progress-from-the-lease.md)
- [ADR-0010 · Self-host podcast audio on Bunny Storage and CDN and serve the podcast feed from Express](decisions/0010-self-host-podcast-audio-and-feed.md)
- [ADR-0011 · Retry the weekly episode at repeated weekend cron slots guarded in podcast code, not in the shared scheduler](decisions/0011-weekend-cron-slots-for-podcast-retries.md) — superseded by ADR-0013
- [ADR-0012 · Keep publication (status) separate from production (stage) and make automatic publishing a job toggle](decisions/0012-podcast-publication-separate-from-production.md) — superseded by ADR-0013
- [ADR-0013 · Generate the weekly episode at guarded Friday slots and auto-publish it Saturday 07:00 Berlin, apart from production](decisions/0013-friday-generation-saturday-berlin-publication.md)
- [ADR-0014 · Accept a just-rotated refresh token for 60 seconds instead of revoking its session, and rotate atomically](decisions/0014-refresh-token-reuse-grace-window.md)
- [ADR-0015 · A person performs the selection stage of a standalone episode; the AI suggestion is advisory and writes nothing](decisions/0015-person-performs-standalone-selection-stage.md)
- [ADR-0016 · Mark an episode's kind in an explicit kind column, weekly or standalone, with standalone rows never carrying a week key](decisions/0016-podcast-kind-column.md)
- [ADR-0017 · Fence every job run with a heartbeat-renewed lease on its job_runs row, claimed atomically on the database clock](decisions/0017-job-run-lease.md) — superseded by ADR-0020
- [ADR-0018 · Route the client through react-router 7's data router, built from a route tree App.tsx exports](decisions/0018-react-router-7-data-router.md)
- [ADR-0019 · Name api.actuallyrelevant.news as the API's public host, keeping the onrender.com host answering](decisions/0019-api-host-api-actuallyrelevant-news.md)
- [ADR-0020 · Hold the job-run lease for 2 minutes and renew it every 30 seconds, both overridable, as ADR-0017 otherwise](decisions/0020-job-lease-two-minutes-renewed-every-30-seconds.md)
- [ADR-0021 · Protect the newsletter signup with Cloudflare Turnstile, verified server-side and failing closed in production](decisions/0021-turnstile-on-newsletter-signup.md) — superseded by ADR-0024
- [ADR-0022 · Derive the per-address and global confirmation-email limits from pending_subscriptions rows](decisions/0022-send-limits-from-pending-subscription-rows.md)
- [ADR-0023 · Store subscriber email addresses trimmed and lowercased, and lowercase existing rows by migration](decisions/0023-store-subscriber-emails-normalized.md)
- [ADR-0024 · Load Cloudflare Turnstile only when the visitor submits the signup form, as ADR-0021 otherwise](decisions/0024-turnstile-loads-only-on-signup-submit.md)
- [ADR-0028 · Record every owner alert as a row in admin_notices, shown in the admin, with WEBHOOK_URL only an optional forward](decisions/0028-admin-notices-store-every-owner-alert.md)
- [ADR-0029 · Learn of Plunk spam complaints and permanent bounces by polling Plunk's activity API hourly, not through a Plunk webhook](decisions/0029-poll-plunk-activity-for-complaints-and-bounces.md)
- [ADR-0030 · Classify a story's access tier at extraction from publisher markup and store it on the story](decisions/0030-classify-access-tier-at-extraction.md)
- [ADR-0031 · Store locked stories as rejected at crawl, before pre-assessment, so no model call or automated stage ever sees them](decisions/0031-reject-locked-stories-at-crawl.md)
- [ADR-0032 · Give each feed a paywall setting, automatic detection on or off plus an optional title marker that forces locked](decisions/0032-per-feed-paywall-setting.md)
- [ADR-0033 · Identify visitors by a configured trusted-proxy hop count that fails closed](decisions/0033-trusted-proxy-hop-count.md)
- [ADR-0034 · Declare both Render services in one committed render.yaml, naming every variable and keeping values in the dashboard](decisions/0034-render-blueprint.md) — superseded by ADR-0036
- [ADR-0035 · Keep the production PostgreSQL instance out of the blueprint](decisions/0035-database-outside-blueprint.md)
- [ADR-0036 · Fix same-on-every-host settings and the Node version as values in render.yaml, held to the code by a test](decisions/0036-fixed-values-and-blueprint-test.md)
- [ADR-0037 · Hash feedback IP addresses with HMAC-SHA256 under a dedicated secret, and refuse feedback without it](decisions/0037-feedback-ip-hmac.md)
- [ADR-0038 · Declare custom domains, plan and subdomain policy in render.yaml exactly as Render exports them](decisions/0038-mirror-render-service-settings.md)
- [ADR-0039 · Delete unkept stories after a year, counting them into an append-only summary table in the same statement](decisions/0039-monthly-story-retention.md) — superseded by ADR-0042
- [ADR-0040 · Serve story pages through the backend, which injects each story's preview tags into the client's own index.html](decisions/0040-story-pages-through-backend.md)
- [ADR-0041 · Make a newsletter issue public on the website exactly while its admin status is published](decisions/0041-newsletter-published-means-public.md)
- [ADR-0042 · Delete unkept stories after 6 months, and repair the clusters the deletion touches](decisions/0042-six-month-story-retention.md)
- [ADR-0043 · Re-rank related stories with a small model on the public request path, cached 72 hours in memory and over HTTP, one call per slug at a time](decisions/0043-related-stories-rerank-on-request-path.md)
- [ADR-0044 · Let tests migrate only a guarded local database named *_test, with migrate deploy once per run and TRUNCATE between tests](decisions/0044-guarded-test-database.md)
- [ADR-0045 · Make one module, storyLifecycle.ts, the only writer of story status, with conditional moves, a transition table and transactional cluster edits](decisions/0045-story-lifecycle-owner.md)
- [ADR-0046 · Record why a story is rejected in a nullable rejection_reason column, backfilled by a guess, and restore only duplicate rejections](decisions/0046-story-rejection-reason.md)
- [ADR-0047 · Deploy both Render services only after the commit's GitHub checks pass, with both builds and a migration check in CI](decisions/0047-deploy-after-ci-checks-pass.md)
- [ADR-0048 · Make one module, newsletterLifecycle.ts, the only writer of newsletter issue state and sends, with live sends claimed under the issue's row lock before Plunk](decisions/0048-newsletter-lifecycle-owner.md)
- [ADR-0049 · Queue signups over the hourly confirmation limit on their pending_subscriptions row, waiting while sent_at is null, and send them from a scheduled job within that limit](decisions/0049-signup-queue-on-pending-row.md)
- [ADR-0050 · Crawl a source only when its publisher has made no general reservation against automated or AI use; treat blocks of named AI crawlers and training-only bans as not applying to us](decisions/0050-source-policy-ai-opt-outs.md)
- [ADR-0051 · Keep story vectors in their own table, story_embeddings, so writes to stories never touch the HNSW index](decisions/0051-story-embeddings-table.md)
- [ADR-0052 · Hold each subscriber's newsletter edition in a Plunk contact field, edition, and send each edition to a Plunk segment the owner creates, with the two segment ids as the one switch that opens the editions](decisions/0052-newsletter-editions-plunk-field-and-segments.md)
- [ADR-0053 · Make the Actually Uplifting podcast a second show in the podcasts table, told apart by edition, with its own feed /podcast-uplifting.xml and channel GUID, opened by PODCAST_UPLIFTING_ENABLED once the owner has confirmed its description and supplied its artwork](decisions/0053-uplifting-podcast-second-show.md)
- [ADR-0054 · Trigger both Render deploys from CI's deploy job through deploy hooks pinned to the checked commit, with Render's own auto-deploy off](decisions/0054-ci-triggers-render-deploys.md)
- [ADR-0055 · Keep each story research run in its own table, story_research_runs, every run kept, story_id SET NULL on delete, its cost reserved at start against a monthly cap](decisions/0055-story-research-runs-table.md) — amended 2026-11-18 by ADR-0067, from the switch to research passes: new work in research_passes, the cap counting passes
- [ADR-0056 · Check each article against its publisher's machine-readable reservations in the crawler, by URL, and use the extraction API only for technical failures, never to get past a publisher's no](decisions/0056-crawler-enforces-publisher-opt-outs.md)
- [ADR-0057 · Researched stories: extracted facts, not source texts, feed the writer; numbers are judged by the fact check, not string-matched in code](decisions/0057-research-facts-feed-writer-numbers-judged.md) — amended 2026-11-24 by ADR-0080: a context fact is checked as its statement with its fields as a record, after a model judges whether its figure is in the source
- [ADR-0058 · Researched stories: repair only the items that failed their checks, in up to two rechecked rounds, and write a still-copying title, summary or blurb again from the kept story, instead of rewriting the whole draft once](decisions/0058-research-targeted-repair.md)
- [ADR-0059 · Run the story pipeline as chains of steps from one start time, with per-job OpenAI flex processing that falls back to standard, and record each run's cost](decisions/0059-job-chains-flex-and-run-costs.md)
- [ADR-0060 · Spending: monthly spend per job with warning levels and notices instead of caps](decisions/0060-spending-overview-warning-levels-no-caps.md)
- [ADR-0061 · Story context: facts and boxes as records, and the step after publishing](decisions/0061-story-context-records-after-publishing.md) — its placement amended 2026-11-17: before publishing; amended again 2026-11-17: no gate in the daily edition, the published stories after publishing; amended 2026-11-18 by ADR-0067, from the switch to research passes: records per story, the step merged into the pass
- [ADR-0062 · Story context runs with no person in the loop; a person steps in only by switching the step off or by hiding and moving a story's cards](decisions/0062-story-context-no-person-in-the-loop.md)
- [ADR-0063 · Story context: one named source is enough for a figure, and disagreeing current sources are shown side by side by a fixed tile rule](decisions/0063-story-context-one-named-source-tile-rule.md) — amended 2026-11-17: no In numbers box, each figure in its slot's card, a card names a source and a date once
- [ADR-0064 · Story context: no images and no direction badges; tiles, bars and lines only, drawn when fixed chart rules hold](decisions/0064-story-context-no-images-fixed-chart-rules.md)
- [ADR-0065 · Story context always looks for what is being done about the problem, searching for it first, and says so plainly when nothing sourced answers it](decisions/0065-story-context-always-a-constructive-element.md)
- [ADR-0066 · Every overview model step has an eval, and a replay of past stories gates each launch: story context goes live only when its bars hold on the judged half of its gap keys](decisions/0066-every-model-step-has-an-eval-replay-gates-launch.md)
- [ADR-0067 · Research passes: one repeatable research step over one evidence pool per story, with one switch, one budget and one spending line; the old run tables kept as read-only history](decisions/0067-research-passes-one-step-one-evidence-pool.md) — amended 2026-11-18: wired, and kept off by its eval gate (`PASS_EVAL_GATE`) until the switch; amended 2026-11-28 by ADR-0083: that gate no longer waits for the cards' bars, which keep a pass's cards from readers instead
- [ADR-0068 · Research passes: articles are versioned; a later pass rewrites only the sections new facts make wrong or substantially different, with a public Update that keeps the old text readable](decisions/0068-research-passes-versioned-articles-and-updates.md)
- [ADR-0069 · Prompt caching is off unless a prompt marks it: explicit cache mode on every call to a model that takes it, one breakpoint after a cached prompt's stable part, and one house order for every prompt](decisions/0069-prompt-caching-off-unless-marked.md)
- [ADR-0070 · Ongoing-story overviews get their own records, written by one lifecycle module; linking is a step after publishing that never stops the chain, one story at a time, oldest first, and switches on only after research passes](decisions/0070-overviews-own-records-linking-after-publishing.md) — amended 2026-11-19: one write model, every write a change set Undo inverts, the lifecycle a folder; amended 2026-11-20 by ADR-0071: charters may be re-centered and may name no end event; amended 2026-11-22 by ADR-0072: no end-event closing, so the one write model has no closing to cancel and its records are dropped; amended 2026-11-24 by ADR-0075, ADR-0077, ADR-0078 and ADR-0079: founding only from two occurrences, a stale answer asked again at once, and a story waiting for a re-center or a later partner; amended 2026-11-28 by ADR-0084: overviews no longer switch on after research passes, and "Where this stands" has a gate of its own
- [ADR-0071 · Overviews may be re-centered, within an anchor and a limit, and a charter may have no end event](decisions/0071-overviews-recentering-anchor-limit-no-end-event.md) — amended 2026-11-20: the Undo's lock in a column of its own, so a chain of re-centers undoes newest first; amended 2026-11-22 by ADR-0072: no closing for an editor's changed END_EVENT to cancel (D-RC10) or a re-center join to start (D-RC12); amended 2026-11-24 by ADR-0078: a story that points past an established open overview waits for its re-center instead of founding
- [ADR-0072 · Overviews close only by fading or an editor's Close, and a story reporting the END_EVENT becomes a turning point](decisions/0072-overviews-close-only-by-fading-or-editor.md) — amended 2026-11-23 by ADR-0077: an end quote not found drops the end instead of refusing the yes
- [ADR-0073 · The judged linking replay carries neighbouring developments as unscored background](decisions/0073-judged-linking-replay-background.md)
- [ADR-0074 · Linking eval runs save their replay, and their bars are scored again from it](decisions/0074-linking-eval-saved-replay.md)
- [ADR-0075 · Found an overview only from two stories that each report something that happened](decisions/0075-found-only-from-occurrences.md)
- [ADR-0076 · The linking evals replay deduplicated inputs from a committed list of duplicate groups](decisions/0076-linking-evals-deduplicated-inputs.md)
- [ADR-0077 · Linking asks a stale answer again at once and no longer founds past a trivially refused join](decisions/0077-linking-stale-at-once-no-founding-past-refused-join.md) — amended 2026-11-24 by ADR-0079: a founding whose partner comes later in the run's order waits for that partner, then is asked again at once
- [ADR-0078 · A story that points past an established open overview waits for its re-center and founds nothing while it waits](decisions/0078-linking-wait-for-established-overview-recenter.md)
- [ADR-0079 · A founding whose partner comes later in the run's order waits for that partner's own result](decisions/0079-linking-founding-waits-for-later-partner.md)
- [ADR-0080 · A research fact is its statement, and its figure stays only when a model finds it in the source](decisions/0080-fact-statement-governs-model-judges-figures.md)
- [ADR-0081 · The whole-step replay replays the linking step's story set, background included, and skips no review](decisions/0081-replay-replays-linking-story-set.md)
- [ADR-0082 · Eval spend is held by a strict per-task cap, enforced at the HTTP layer by worst-case reservation](decisions/0082-strict-per-task-eval-spend-cap.md)
- [ADR-0083 · Research passes no longer wait for their cards' bars; a pass's cards stay hidden from readers behind a card gate of their own until those bars hold](decisions/0083-research-passes-without-card-bars-card-gate.md)
- [ADR-0084 · Overviews ship as a timeline of our stories without waiting for research passes; "Where this stands" waits behind a stands gate of its own](decisions/0084-overviews-ship-as-timeline-stands-gate.md)
- [ADR-0085 · Research never decides a story's emotion tag: a story keeps the tag its single-source analysis gave, and research's tag is recorded in the run only](decisions/0085-research-never-decides-emotion-tag.md)
