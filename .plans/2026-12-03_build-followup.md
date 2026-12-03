# Build follow-up: ongoing stories round 3 (2026-12-03)

Plan: `.plans/completed/2026-12-03_ongoing-redesign.md`. Branch: `claude/project-thread-p1f4tc`.

## Files to Delete

- `/tmp/ar-pgtest/`: the local PostgreSQL cluster the build created for `test:db` and coverage (stopped). Outside the project, so not deleted; it goes with the container anyway.

## Suggested Follow-Up Work

- **"● This story" under the strip** sits centered between "Jun" and "Now", not under the ringed dot; placing it under the ring needs the dot's position in the label row (`client/src/components/overview/ActivityStrip.tsx`).
- **Related stories can come up short** when most cached picks belong to the source's ongoing story and the backups run out; the cache only refills on its own expiry. A recompute on a short read would keep four (`server/src/services/relatedStories.ts`).
