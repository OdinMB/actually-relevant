# Actually Relevant

The topics and rating guidelines of [actuallyrelevant.news](https://actuallyrelevant.news): news that matters to humanity and its long-term future. `npm run db:seed` reads this kit; `npm run db:seed:kit --prefix server -- actually-relevant` seeds the same issues with every job row.

**Who it's for:** a site with the same scope as this one, in another language or for another audience, or anyone who wants to start from the original and change it.

**Topics:** Existential Threats (with Artificial Intelligence, (Nuclear) War, Pandemics, Bioterrorism and Bioweapons, Natural Catastrophes, Global Governance Failure), Planet & Climate, Human Development, Science & Technology, and General News for everything else.

**Sources:** none. The live site's roughly 90 feeds live in its database, not in this repository. Add your own on the admin's Feeds page, or as a `feeds.json` in this folder (see [the kit format](../README.md#feedsjson)).

**Rating stance:** humanity-wide. Ratings are mostly about how many people a development affects and how much it changes the systems and risks that shape humanity's future; a story about a single country rarely rates above 6. No topic sets its own pre-assessment pass mark, so all use the global default (5).

The issues keep fixed ids, so this site's databases agree on them. A unit test (`server/src/scripts/kits/kits.test.ts`) holds the rows `db:seed` writes to those it wrote before the issues moved into this file; update its digest when you change them on purpose.
