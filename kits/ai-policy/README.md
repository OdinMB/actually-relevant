# AI Policy & Safety

**Who it's for:** an AI governance newsletter, a policy team, a think tank or a safety organization that wants a rated daily digest of the decisions and findings that change how AI is governed and how risky it is, without the product-launch noise.

**Topics** (slugs in brackets):

- AI Governance (`ai-governance`), with Laws & Regulation (`ai-regulation`) and Compute & Geopolitics (`ai-geopolitics`)
- AI Safety & Security (`ai-safety`)
- AI & Society (`ai-society`)

**Sources:** 16 feeds, checked on 2026-12-28. Policy newsletters and research groups (The EU AI Act Newsletter, Transformer, AI Policy Perspectives, CSET, AI Now Institute, Epoch AI), safety-focused sources (the Center for AI Safety's newsletter, Import AI, the Future of Life Institute, the Google DeepMind blog as a primary source on one frontier lab), and general technology desks (MIT Technology Review, The Verge, Ars Technica, WIRED, Rest of World, AI as Normal Technology). The Substack newsletters use `contentSource: rss`, so the crawler takes their text from the feed and never fetches their pages.

**Rating stance:** binding over aspirational, frontier over narrow. Governance stories rate by who a rule binds, how enforceable it is and whether it reaches the most capable systems; safety stories by the severity of the risk and the strength of the evidence; society stories by the number of people affected and the quality of the evidence. Voluntary commitments, bills without a path to law, unreplicated studies and company claims without independent checks are named as limiting factors. Every topic sets its pre-assessment pass mark to 3, below the global 5, so that regulatory and research news reaches the full assessment.

**Homepage:** the homepage's main topics are the site profile's `topics` (`shared/site-profile.json`, [`.context/site-profile.md`](../../.context/site-profile.md)), each with a name and one of four colors, and the topic pages in `shared/routes.json` and `render.yaml` follow them (tests fail until they do). Set them to `ai-governance`, `ai-safety` and `ai-society`.
