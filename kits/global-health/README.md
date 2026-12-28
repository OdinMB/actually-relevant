# Global Health & Development

**Who it's for:** global health and development newsletters, effective-giving communities, foundations and NGOs that want a rated digest weighted by scale, cost-effectiveness and evidence, the way GiveWell or Our World in Data would read the news.

**Topics** (slugs in brackets):

- Global Health (`global-health`), with Infectious Disease (`infectious-disease`) and Maternal & Child Health (`maternal-child-health`)
- Poverty & Development (`poverty-development`)
- Humanitarian Crises (`humanitarian-crises`)

**Sources:** 10 feeds, checked on 2026-12-28. Health policy and agencies (Health Policy Watch, UN News Health, WHO Africa, UNFPA), evidence-focused outlets (The GiveWell Blog, Our World in Data, Vox's Future Perfect), development reporting (The Guardian's global development desk) and humanitarian coverage (The New Humanitarian, MSF). UNFPA's feed carries no dates, so each story's date comes from its page. UNAIDS, CIDRAP, the Center for Global Development and Devex refused our checks on that day; try them again before adding them.

**Rating stance:** effective-altruism flavored. Health stories rate by deaths and years of healthy life (DALYs) averted, cost per life saved and the strength of the evidence; poverty stories by the number of people in extreme poverty affected and the quality of evaluations; crises by the number of people in danger and whether the crisis is neglected relative to its scale. Pledges without money, unaffordable interventions, weak study designs and repeated reports without new information are named as limiting factors. Every topic sets its pre-assessment pass mark to 3, below the global 5, so that strong evidence on a single intervention reaches the full assessment.

**Homepage:** the homepage's main topics are the site profile's `topics` (`shared/site-profile.json`, [`.context/site-profile.md`](../../.context/site-profile.md)), each with a name and one of four colors, and the topic pages in `shared/routes.json` and `render.yaml` follow them (tests fail until they do). Set them to `global-health`, `poverty-development` and `humanitarian-crises`.
