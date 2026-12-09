---
id: ADR-0090
title: "Owner push says only catalog templates, levels by priority, routine kinds in one weekly digest, good news as early pings and milestones"
status: accepted
date: 2026-12-09
deciders: ["claude-code (AI)", "Odin Mühlenbein"]
context-repo: OdinMB/actually-relevant
themes: [personal-data, vendor]
tags: ["admin", "notices", "push", "ntfy", "feedback", "subscriptions", "scheduler"]
---

# ADR-0090 · Owner push says only catalog templates, levels by priority, routine kinds in one weekly digest, good news as early pings and milestones

**Status: accepted.** The owner approved the plan this records (`.plans/completed/2026-12-09_ntfy-push-skill-alignment.md`) on 2026-12-09 ("Follow the new skill") with one change: "Weekly digests are enough." So routine kinds go in one weekly digest, sent once after the week has ended, instead of the skill's daily bundle republished every hour; that deviation from the skill is his choice. The other decisions below are the planner's and the implementer's (Claude's), approved with the plan.

## Context

ADR-0089 (2026-12-06) pushed owner notices through ntfy.sh with each notice's own title and message, levels by severity (critical on at 5, warning on at 4, info off), the daily cap exempting critical notices, a pause message at 4, a retry on a 429, and a ping for every reader feedback message and newsletter registration. The owner has since revised the `add-ntfy` skill that sets the rules for his projects' owner push, and asked for this project to follow it. The skill's rules that ADR-0089 did not meet:

- A push carries only a fixed catalog template, filled from numbers and code-defined names, never runtime text. Here a push could carry a story's title (reader feedback), job error text or an AI-written overview title.
- Levels by priority, with every kind on: on a side project nothing at 5, most kinds at 1–2, and only what needs the owner soon at 3. Pushes at 3 and above pass the cap; kinds the public can trigger stay at 2 or lower.
- Routine kinds gather in one daily bundle notification, republished hourly as it grows, instead of one push each.
- Signups and feedback ping as good news: each of the first 10, then milestones, then the bundle, counting real users only.
- No retry on a 429: the rate bucket refills one request every 5 s.
- The owner's ntfy account is on the Supporter plan until 2027-12-12; a project's topic stays unreserved and unguessable unless others rely on the project.

## Decision

This amends ADR-0089; its file is unchanged. Where they differ, this holds.

- **Content by template.** Each kind in the code catalog (`lib/noticeKinds.ts`) has a push template, a function from a typed fill to a title and a message. A fill holds only numbers and members of code-defined unions: job names (`jobs/jobNames.ts`), newsletter and podcast editions, feedback categories, spend scopes, and the good-news `who`. A fill type that admits a `string` fails the typecheck, and a notice names its kind together with that kind's fill, so a caller cannot pass text by mistake. The notice's own title and message are still stored, listed and forwarded to the webhook, but never pushed. A kind outside the catalog pushes nothing.
- **Click links may keep record ids.** A push's click link is the notice's admin link, such as `/admin/stories/<id>`, an episode's or an overview's. It is not shown as text and carries no person's data, so it stays (settled by the coordinating session on 2026-12-09, approved with the plan).
- **Defaults by priority, every kind on.** Priority 3, pushed now and past the cap: a process crash, a scheduler that cannot start, a Plunk spam complaint. Priority 2, now: job failures and interruptions, failing steps, spend warnings, chain reviews, a frozen overview, newsletter and podcast problems and readiness, and the subscription problems. Priority 2, in the weekly digest: research update failures and permanent bounces, keyed per story or per bounce, so the noise rule does not bound them. Priority 1, in the weekly digest: routine results (sent issues, published episodes, cleanups, re-centered overviews, the scheduler's recovery, the skipped uplifting weeks) and the two good-news kinds. Nothing defaults to 4 or 5.
- **The cap exempts priority 3 and above**, by the kind's setting, in place of severity `critical`; an exempt push still counts. The pause message goes at priority 2.
- **The public set, held at 2.** Kinds a public request can raise: the four signup kinds a signup or a confirmation can raise, the broken edition switch link, newsletter registrations and reader feedback. The settings API refuses a priority above 2 for them, and refuses the weekly digest for any kind above 2.
- **The clamps.** Overrides the owner set before this change are kept and read clamped: any priority capped at 4, a public kind's at 2, then anything above 2 pushed now. The alternative, deleting them in the migration, would throw away his choices.
- **The old page's unchosen priorities reset.** The old settings page saved the priority it showed with every on/off toggle, so the migration treats a row still at its kind's ADR-0089 default as unchosen and gives it the kind's new default, keeping its on/off; any other stored priority stays as chosen, a 5 made 4.
- **The weekly digest, not the skill's daily bundle (the owner's choice).** A kind set to the digest never pushes on its own, on any path, the crash fallback included. Its notices, and good-news events past the early pings and milestones, are counted on a week ledger (`notice_push_weeks`, one row per ISO week in UTC, Monday to Sunday) by kind and by the fill's name, at the highest priority added. A job, `publish_push_digest` (seeded enabled), runs Monday at 08:00 Berlin time and publishes each ended week's digest once, under the ntfy sequence id `actually-relevant-week-<ISO year>-W<week>`; an empty week sends nothing, and after a missed Monday the next run sends every ended week not yet sent (the ledger keeps 8 weeks). Each digest takes a slot under that day's cap; one the cap turns away is released and tried at the next run, and a failed publish keeps its claim (the skill's rule) and shows on the settings page.
- **Good news.** Newsletter registrations and reader feedback ping each of their first 10 events, then each milestone (25, 50, 100, 250, 500, 1,000, …), at priority 2, whatever the kind's setting says, and otherwise go by their setting (the weekly digest by default). Totals come from the data, never a counter, and leave out every address with an account here (owner, editors, viewers): the only test identities the app can recognize. Feedback the owner sends anonymously, or a signup from an address without an account, still counts. Each threshold is claimed once under a unique key (`notice_push_milestones`), so two processes crossing it together fire it once. On a kind's first event after the deploy, the thresholds below its current total are recorded as reached, so no milestone crossed long ago fires. A threshold is claimed also while its kind is switched off, so switching it back on fires no stale one. Pings take their kind's own daily cap; one the cap turns away joins the weekly digest.
- **ntfy client.** One retry only on a timeout, a dropped connection or a 5xx, never on a 429 or another 4xx. Titles are cut at ntfy's 1,024 bytes. The tags follow the priority, with `tada` for good news.
- **Supporter account, unreserved topic.** The owner's ntfy.sh account is on the Supporter plan until 2027-12-12. The topic stays unreserved and unguessable: a reserved slot is for a project others rely on, and an unguessable topic is enough while a push carries only a template.
- **The outage ceiling.** While the database cannot answer, each server process counts the cap in memory by the same rules, so an outage can bring up to 50 non-exempt pushes per process, plus exempt ones. Notices bound for the weekly digest are lost then.

## Consequences

- No person's data, reader's words, story or overview title, error text or model output can reach ntfy, whatever a notice's stored text holds, so the "no personal data" rule for pushes no longer rests on each caller. A push says less: for the details the owner opens the admin, which keeps the full text.
- Only a crash, a scheduler that cannot start and a spam complaint make a sound. Everything else is silent, and the routine kinds arrive as one notification a week, on Monday morning. A notice in the digest can wait up to 8 days, so a kind the owner wants sooner must be set to "Now".
- Reader feedback and newsletter registrations no longer ping every event (the request behind ADR-0089's feedback ping). The first 10 and the milestones ping; the rest are counted in the weekly digest.
- A 429 is not retried, so a push refused by ntfy's rate limit is lost and recorded as the day's last failure.
- The owner's overrides survive, read clamped: a public kind he had set above 2 pushes at 2, and a kind in the digest above 2 pushes now.
- A new weekly job runs from the deploy, on Berlin's clock. It is overdue at boot after 14 days without a finished run, and a run cut off by a deploy raises `job_interrupted` (its claimed weeks stay claimed, so they are not sent twice and may be lost). Each digest counts toward that day's 50 and toward the account's daily message limit.
- A milestone whose push fails, or whose event comes while the database is down, is lost. The skill accepts that.
- A new notice kind needs a template and a default priority and delivery; a caller cannot name it without the fill its template takes. Pushing new runtime text would need a type change that the typecheck and review see.
- The Supporter plan's end (2027-12-12) needs a check of which plan then applies before relying on its limits.

## Alternatives considered

- **Keep pushing the notice's own text and trust each caller** (ADR-0089). This is the rule the skill drops: one careless caller would send a story title, an error or an address to a third party.
- **Push click links to list pages only** (no record ids). This would cost a tap for no gain: the link is not shown, and an id names a record, not a person.
- **The skill's daily bundle, republished hourly under one sequence id.** It is what the skill asks for, and a routine notice would wait at most an hour. The owner chose the weekly digest: weekly is enough for him, and it means one silent notification a week instead of one that updates all day.
- **Keep the digest on the day ledger, summed over the week.** The day rows would need a per-week claim mark on one of seven rows; a row per week keeps the once-only claim one conditional update.
- **Count the digest from `admin_notices` rows.** The rows do not store the kind, and repeats fold into one row, so the counts would be wrong.
- **Publish the digest from a bare timer or from `poll_plunk_activity`.** A timer runs once per process with no lease, and riding on the Plunk poll would couple two concerns. The scheduler's job gives one run at a time and a row on the Jobs page.
- **Delete the owner's existing overrides in the migration.** That would be simpler, but it would discard settings he made.
- **A counter per good-news kind.** It would drift from the data, and it could not leave out our own accounts after the fact.
- **A reserved topic.** The project is the owner's alone, and an unguessable topic is enough while a push carries only a template; the three reserved slots are kept for projects others rely on.
- **Keep retrying a 429.** An immediate retry only spends more of a bucket that refills one request every 5 s.
