# Changelog

Releases of the engine for people running their own site. The live site at actuallyrelevant.news deploys from every commit on `main`; a release marks a version that is documented and tested for forks. Releases are tagged by the owner.

## v0.1.0 — first release for forks

The engine that has run actuallyrelevant.news since early 2026, made ready for other sites.

**Run your own**
- One file for who the site is: name, operator, crawler identity, support and social links, podcast identity and homepage topics in `shared/site-profile.json` (`.context/site-profile.md`). Leak tests fail if a fork's build still carries this site's identity.
- Starter kits: topics, rating guidelines and checked feeds for climate solutions, AI policy, animal advocacy, biosecurity and global health, seeded with `npm run db:seed:kit --prefix server -- <kit>` (`kits/`, `.context/starter-kits.md`).
- A demo with made-up content and no API keys: `docker compose -f docker-compose.demo.yml up --build`, `npm run demo`, or a GitHub Codespace (`.devcontainer/demo/`).
- Any OpenAI-compatible model server (OpenRouter, Azure, Ollama, vLLM and others) through `OPENAI_BASE_URL` and the embeddings settings (`.context/llm-analysis.md`, "Using another provider").
- Stories in another language: set `language` in the site profile ("es", "es-CL") and every text the models write for readers comes out in it, with the page, feeds and structured data declaring it and dates formatted for it (`.context/site-profile.md`, "Language").
- The guide: `docs/run-your-own.md`.

**What the engine does**
- Crawls RSS feeds with a publisher opt-out check (robots.txt, Content-Signal, TDMRep).
- Rates every story in two stages against written criteria per topic, merges duplicates with pgvector embeddings, selects and publishes on a schedule.
- Optional research against further sources, with citations per paragraph and a fact check.
- Website with topic pages, search, archive, ongoing-story timelines and a glossary; weekly newsletter; weekly two-voice podcast; RSS; keyless public API with an OpenAPI description; widgets; Bluesky and Mastodon posts.
- Visible AI labels and machine-readable AI markers (EU AI Act, Art. 50); a spending overview with warning levels and a monthly research cap.

**Known limits**
- The interface text, AI labels, fixed email and feed copy, Update notes and podcast voices stay English; a site in another language translates those by hand (`.context/site-profile.md`, "What stays English"). Prompts were tuned in English, so check output in another language with the eval harness before trusting it.
- Prompts were tuned on OpenAI's GPT models; other models work but rate differently. The eval harness (`.context/model-eval.md`) measures the difference.
- Deployment is documented for Render; Docker Compose covers the demo, not production.
- The legal notice and privacy page are written for an operator in Germany (German law, the GDPR, this site's services); a fork rewrites them for its own jurisdiction and services.
