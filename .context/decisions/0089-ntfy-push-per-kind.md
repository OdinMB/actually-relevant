---
id: ADR-0089
title: "Push owner notices through ntfy.sh, configured per kind in the admin"
status: accepted
date: 2026-12-06
deciders: ["claude-code (AI)", "Odin Mühlenbein"]
context-repo: OdinMB/actually-relevant
themes: [personal-data, vendor]
tags: ["admin", "notices", "push", "ntfy", "feedback"]
---

# ADR-0089 · Push owner notices through ntfy.sh, configured per kind in the admin

## Context

Every owner alert is a row in `admin_notices` (ADR-0028) and is seen only when someone opens the admin; the optional `WEBHOOK_URL` forward is not set in production. ADR-0028 named the gap and when to revisit it: a critical notice (a crash, a Plunk spam complaint one step from a disabled Plunk project) can sit unseen for days, to be revisited "with email or push delivery". The owner wants these alerts on his phone and desktop, and a ping when a reader sends feedback or reports an error. Alerts come in bursts: a crash loop, or a job failing every run, can raise the same notice many times an hour.

The owner approved the behavior brief on 2026-12-06: push through ntfy, a free ntfy account with an unguessable topic, per-kind on/off and priority in an admin-only page, a noise rule, a daily cap, and a reader feedback ping that carries only the category and the story's title. No daily heartbeat, since Checkly already covers "nothing ran".

## Decision

This extends ADR-0028; its file is unchanged.

- **Channel.** Hosted ntfy.sh, on the owner's free account. The topic is unguessable, because on the free plan anyone who knows a topic can read it. `NTFY_TOPIC` and `NTFY_TOKEN` live only on the Render API service, never in the database and never in an API answer; the topic goes in the request body, never the URL, so no error log writes it.
- **A third step of `notify()`.** Push runs after recording and beside the webhook forward, and keeps `notify()`'s contract: it never throws, and its wait is bounded (one retry, 5 s each). A notice whose recording failed still pushes, as does one whose claim fails, so an alert raised while the database is down still reaches the owner. A crash takes the same path, but its recording and push decision get 500 ms together: the process has 3 seconds before it exits, and a hanging database must not use them up before the publish starts. Past that deadline the crash publishes at once by the setting this process last read, unclaimed.
- **Per kind, catalog with overrides.** Every notice names a kind from a code catalog (one kind per meaning, not per caller). Defaults follow severity: critical on at priority 5, warning on at 4, info off at 3. `reader_feedback` defaults on at priority 3, against the info rule, because the owner asked for that ping. The owner overrides on/off and priority per kind on an admin-only page (`/admin/notices/push`); a missing override means the default, so a new kind needs no migration.
- **Noise rule.** A marker on the notice row, claimed in one SQL statement: a new notice pushes; a repeat after someone marked it seen pushes; a repeat while it is still unseen pushes only 24 hours after the last push; an insert-only notice pushes once. A claim the daily cap turns away is given back, so a notice that never pushed is not held silent for 24 hours.
- **Daily cap.** At most 50 pushes per UTC day, counted in the database so it survives the restarts a crash loop causes. Critical notices are exempt: they count toward the 50 but are never turned away. Reader feedback, the one kind the public can raise, gets at most 10 of the 50, so the feedback form cannot use the cap up. Once the 50 are used, the first other notice turned away says "Push paused until tomorrow (UTC)" instead, and later ones are skipped. Memory counts only while the database is down.
- **No personal data.** A push carries a notice's title and message, which carry no person's data (ADR-0028); the reader feedback ping carries the category and the story's title, never the reader's words, address or IP hash.

## Consequences

- Critical and warning notices reach the owner within seconds of being raised, also while the database is down.
- Notice text leaves our systems: ntfy keeps a message for 12 hours and routes Android delivery through Firebase. That is acceptable only while notices stay free of personal data, which makes the existing rule load-bearing for a third party too.
- A burst is bounded twice: per notice by the 24-hour marker, per day by the cap. A claim is not released when its publish fails, so a failed push waits for the next repeat after 24 hours or after the notice is seen; the settings page shows the failure.
- Critical notices are bounded only by the 24-hour marker, so the day's count can pass 50. A crash loop (Render restarts about every 30 s) pushes once in 24 hours while the database answers within the deadline; only while it does not does each crash push.
- Kinds that share a dedupe key share the marker: the scheduler's recovery notice right after an unseen start failure does not ping.
- Every `notify()` caller must name a catalogued kind (the typecheck fails otherwise), and a test fails when a kind has no caller left.
- Switching channel or self-hosting later is cheap: `NTFY_URL` points elsewhere, and only `lib/ntfy.ts` speaks ntfy.

## Alternatives considered

- **Email through Plunk** — cannot report that Plunk itself is disabled, and the emails count toward the sending reputation they would guard (as in ADR-0028).
- **The paid ntfy plan with reserved topics** — the owner chose the free account first; an unguessable topic gives the same protection in practice.
- **Settings in environment variables** — every change would need a deploy, and the owner tunes kinds himself in the admin.
- **One switch per caller or dedupe-key family** — about 40 rows on the page for distinctions the owner would set the same way.
- **Cap and marker in process memory** — lost on every restart, which is exactly when a crash loop would make pushes storm.
- **One shared cap for every kind** — the public feedback form, whose bot gate is scriptable, could use it up and silence a critical alert for the rest of the day.
- **The crash push through the claim and the cap, unbounded** — a hanging database would hold the publish past the 3 seconds before the process exits.
- **The crash push without the database at all** — a crash loop would ping at every restart, about every 30 seconds, while the database is healthy.
- **`reader_feedback` off like the other info kinds** — the owner asked for the ping; making him switch it on after the deploy would defeat that.
