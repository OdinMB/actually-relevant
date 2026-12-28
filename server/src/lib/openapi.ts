import 'zod-openapi/extend'
import { z } from 'zod'
import { createDocument } from 'zod-openapi'
import {
  AI_GENERATED_NEWSLETTER_FIELDS,
  AI_GENERATED_PODCAST_DETAIL_FIELDS,
  AI_GENERATED_PODCAST_FIELDS,
  AI_GENERATED_STORY_DETAIL_FIELDS,
  AI_GENERATED_STORY_MARKER_FIELDS,
  IPTC_TRAINED_ALGORITHMIC_MEDIA,
} from './aiProvenance.js'
import { config } from '../config.js'
import { OPENAPI_AI_FIELD_PREFIX, OPENAPI_REPUBLISHER_NOTE } from './aiLabelCopy.js'
import { minRelevanceParam, publishedBeforeParam, publishedSinceParam } from '../schemas/story.js'
import { publicUpdateSchema } from '../services/publicUpdates.js'
import { researchedStorySchema } from '../services/researchedStory.js'

/** Who the API belongs to, in its title, contact and examples: the site profile (`config.site`). */
const SITE = config.site
const UPLIFTING = SITE.upliftingEditionName

/** The profile's topic at `index`, counting round a shorter list: the docs' example topics are the site's own. */
function exampleTopic(index: number): { slug: string; name: string } {
  const topic = SITE.topics[index % SITE.topics.length]
  if (!topic) throw new Error('the site profile lists no topics')
  return topic
}
const SECTION_EXAMPLE = exampleTopic(0)
const ISSUE_EXAMPLE = exampleTopic(1)
const PARENT_EXAMPLE = exampleTopic(2)

/** Description of a field the aiGenerated marker can name: the "AI-generated." label, then the details. */
function aiField(details: string): string {
  return `${OPENAPI_AI_FIELD_PREFIX}${details}`
}

// --- Reusable schemas ---

const parentIssueRefSchema = z
  .object({
    name: z.string().openapi({ example: PARENT_EXAMPLE.name }),
    slug: z.string().openapi({ example: PARENT_EXAMPLE.slug }),
  })
  .openapi({ ref: 'ParentIssueRef' })

const issueRefSchema = z
  .object({
    name: z.string().openapi({ example: ISSUE_EXAMPLE.name }),
    slug: z.string().openapi({ example: ISSUE_EXAMPLE.slug }),
    parent: parentIssueRefSchema.nullable().openapi({
      description: "The issue's parent: the top-level issue (homepage section) a sub-area belongs to. Null for a top-level issue.",
    }),
  })
  .openapi({ ref: 'IssueRef' })

const feedRefSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().openapi({ example: 'The Guardian Environment' }),
    displayTitle: z.string().nullable().openapi({ example: 'The Guardian' }),
    issue: issueRefSchema.nullable(),
  })
  .openapi({ ref: 'FeedRef' })

const overviewActivitySchema = z
  .object({
    earlier: z.number().int().min(0).openapi({ description: 'How many of its published stories came out before the window.', example: 12 }),
    stories: z
      .array(
        z.object({
          datePublished: z.string().datetime(),
          turningPoint: z.boolean().openapi({
            description: aiField('Whether the story is a turning point of the ongoing story, as an AI model marked it (an editor may change it).'),
          }),
        }),
      )
      .openapi({ description: `Its published stories of the last ${config.overviews.activityDays} days, oldest first.` }),
  })
  .openapi({
    ref: 'OverviewActivity',
    description: `When the stories of an ongoing story came out: those of the last ${config.overviews.activityDays} days, and how many before them.`,
  })

const overviewRefSchema = z
  .object({
    slug: z.string().openapi({ example: 'ebola-in-ituri' }),
    title: z.string().openapi({
      description: aiField(
        'Title of the ongoing story, written by an AI model when the story was first followed; a later AI review or an editor may change it.',
      ),
      example: 'Ebola in Ituri',
    }),
    stories: z.number().int().min(1).openapi({
      description: 'How many published stories the ongoing story holds, this one included (the count its page gives).',
      example: 30,
    }),
    activity: overviewActivitySchema,
  })
  .openapi({ ref: 'OverviewRef' })

const storySourcesSchema = z
  .object({
    count: z.number().int().min(2).openapi({
      description: 'How many outside outlets the researched story cites besides the one it was found on, each outlet counted once.',
      example: 4,
    }),
    outlets: z
      .array(
        z.object({
          name: z.string().openapi({
            description:
              "The outlet's name: its feed's name for an article we crawled; for a source found by search, the name an AI model read from its page, else its web address.",
            example: 'DW',
          }),
          host: z.string().nullable().openapi({ description: 'Host name of the source, without `www.`.', example: 'dw.com' }),
          url: z.string().nullable().openapi({ description: 'The cited article, an http(s) address.', example: 'https://www.dw.com/en/article' }),
        }),
      )
      .openapi({
        description:
          'Those outlets, in the order the researched story lists its sources: every one of them (until 2026-12-04 the first three; a summary stored then names those until the server rewrites it at its next start).',
      }),
  })
  .openapi({ ref: 'StorySources' })

const aiGeneratedSchema = z
  .object({
    fields: z.array(z.enum(AI_GENERATED_STORY_MARKER_FIELDS)).openapi({
      description:
        'Names of the fields in this story object whose text was generated by an AI model. Only fields that carry a value are listed (`overview`, whose title an AI model wrote, only while it is set).',
      example: ['title', 'titleLabel', 'summary', 'relevanceReasons', 'antifactors'],
    }),
    model: z.string().openapi({
      description:
        'Id of the OpenAI model configured for story analysis when this response was served. ' +
        'Per-story model ids are not recorded, so stories analyzed before a model change were generated by an earlier model.',
      example: 'gpt-6-luna',
    }),
    digitalSourceType: z.literal(IPTC_TRAINED_ALGORITHMIC_MEDIA).openapi({
      description: 'IPTC Digital Source Type term for content created by a trained algorithmic model.',
    }),
  })
  .openapi({
    ref: 'AiGenerated',
    description:
      'Machine-readable marker of the AI-generated fields in this story. ' +
      'Unsigned metadata in the API response: it is not a watermark, and text copied out of the response does not carry it.',
  })

/**
 * A story as the public routes serve it. publicStoryContract.ts checks it against PUBLIC_STORY_SELECT
 * at type level, and stories.db.test.ts checks real responses against it, strictly.
 */
export const publicStorySchema = z
  .object({
    id: z.string().uuid(),
    slug: z.string().nullable().openapi({ example: 'new-coral-reef-discovered-pacific' }),
    sourceUrl: z.string().url().openapi({ example: 'https://example.com/article' }),
    sourceTitle: z.string().openapi({
      description: 'Original headline of the source article (not AI-generated).',
      example: 'Major climate breakthrough announced',
    }),
    title: z
      .string()
      .nullable()
      .openapi({
        description: aiField('Headline written by an AI model.'),
        example: 'Scientists announce major climate breakthrough',
      }),
    titleLabel: z
      .string()
      .nullable()
      .openapi({ description: aiField('Short topic label written by an AI model.'), example: 'Climate' }),
    dateCrawled: z.string().datetime(),
    datePublished: z.string().datetime().nullable(),
    status: z.enum(['published']),
    relevancePre: z.number().int().min(0).max(10).nullable().openapi({
      description: 'Pre-assessment relevance rating assigned by an AI model.',
    }),
    relevance: z.number().int().min(0).max(10).nullable().openapi({
      description: 'Relevance rating assigned by an AI model.',
      example: 8,
    }),
    emotionTag: z.enum(['uplifting', 'frustrating', 'scary', 'calm']).nullable().openapi({
      description: 'Emotional tone assigned by an AI model.',
    }),
    summary: z
      .string()
      .nullable()
      .openapi({
        description: aiField('Summary written by an AI model.'),
        example: 'Researchers have developed a new carbon capture method...',
      }),
    quote: z
      .string()
      .nullable()
      .openapi({
        description: aiField(
          'Key quote selected from the source article by an AI model, which translates it to English when the source is in another language.',
        ),
      }),
    quoteAttribution: z
      .string()
      .nullable()
      .openapi({ description: aiField('Attribution of the quote, written by an AI model.') }),
    marketingBlurb: z
      .string()
      .nullable()
      .openapi({ description: aiField('Short teaser written by an AI model.') }),
    relevanceReasons: z
      .string()
      .nullable()
      .openapi({
        description: aiField('Reasons the story matters, written by an AI model as Markdown bullet points, one per line.'),
      }),
    relevanceSummary: z
      .string()
      .nullable()
      .openapi({ description: aiField('Short relevance summary written by an AI model.') }),
    antifactors: z
      .string()
      .nullable()
      .openapi({
        description: aiField('Caveats written by an AI model as Markdown bullet points, one per line.'),
      }),
    issue: issueRefSchema.nullable(),
    feed: feedRefSchema,
    sources: storySourcesSchema.nullable().openapi({
      description:
        'The outside sources of a researched story (one an AI model wrote from several sources): how many outlets it cites besides the one in `feed`, and those outlets. ' +
        'Our own earlier stories never count. Null unless at least two such outlets back the story.',
    }),
    overview: overviewRefSchema.nullable().openapi({
      description: aiField(
        `The ongoing story this story is part of, its title written by an AI model: a development our stories follow over time, with its page at \`${SITE.siteUrl}/ongoing/{slug}\`. Null for a story in none, or in one that is not public.`,
      ),
    }),
    aiGenerated: aiGeneratedSchema,
  })
  .openapi({ ref: 'PublicStory' })

/**
 * The single story (`GET /api/stories/{slug}`): the list's story plus the researched version, its
 * flag and its Updates. publicStoryContract.ts checks it against what the route serves, and stories.db.test.ts
 * checks real responses against it, strictly.
 */
export const publicStoryDetailSchema = publicStorySchema
  .extend({
    research: researchedStorySchema.nullable().openapi({
      description: aiField(
        'The researched version: the story an AI model wrote from several sources, with one citation group after each paragraph and bullet ' +
          '(versions applied before 2026-11-13 cite after each sentence), and the sources it cites. While it is set, the text fields above carry the researched text. ' +
          'Null for a story that was not researched, or whose researched version could not be served.',
      ),
    }),
    researched: z.boolean().openapi({
      description:
        'Whether the text fields carry a researched version (written by an AI model from several sources) rather than the analysis of the one article the story was found in. Can be true while `research` is null.',
    }),
    updates: z.array(publicUpdateSchema).openapi({
      description: aiField(
        'The Updates of the story, newest first: each time research found newer facts that made a section wrong or substantially different, an AI model rewrote that section, ' +
          'and the Update says what changed and why and keeps the earlier text readable. A story published before it was researched gets one when it is first researched. ' +
          'While it lists any, the text fields above and `research` carry the newest text. Empty for a story with none.',
      ),
    }),
    aiGenerated: aiGeneratedSchema.extend({
      fields: z.array(z.enum(AI_GENERATED_STORY_DETAIL_FIELDS)).openapi({
        description:
          'Names of the fields in this story object whose content was generated by an AI model. Only fields that carry a value are listed (`updates` only while it lists any).',
        example: ['title', 'titleLabel', 'summary', 'relevanceReasons', 'antifactors', 'research'],
      }),
    }),
  })
  .openapi({ ref: 'PublicStoryDetail' })

const paginationMeta = {
  total: z.number().int().openapi({ example: 142 }),
  page: z.number().int().openapi({ example: 1 }),
  pageSize: z.number().int().openapi({ example: 25 }),
  totalPages: z.number().int().openapi({ example: 6 }),
}

export const storyListResponseSchema = z
  .object({
    data: z.array(publicStorySchema),
    ...paginationMeta,
  })
  .openapi({ ref: 'StoryListResponse' })

const makeADifferenceSchema = z.object({
  label: z.string().openapi({ example: 'Donate to reforestation' }),
  url: z.string().url().openapi({ example: 'https://example.org/donate' }),
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- recursive schema (children), which z.lazy needs annotated
const publicIssueSchema: z.ZodType<any> = z
  .object({
    id: z.string().uuid(),
    name: z.string().openapi({ example: ISSUE_EXAMPLE.name }),
    slug: z.string().openapi({ example: ISSUE_EXAMPLE.slug }),
    description: z.string(),
    intro: z.string(),
    evaluationIntro: z.string(),
    evaluationCriteria: z.array(z.string()),
    makeADifference: z.array(makeADifferenceSchema),
    parentId: z.string().uuid().nullable(),
    sourceNames: z.array(z.string()),
    children: z.array(z.lazy(() => publicIssueSchema)).optional(),
  })
  .openapi({ ref: 'PublicIssue' })

const emotionBucketSchema = z.object({
  uplifting: z.array(publicStorySchema),
  calm: z.array(publicStorySchema),
  negative: z.array(publicStorySchema),
})

const homepageOngoingSchema = z
  .object({
    slug: z.string().openapi({ description: 'Its page: `/ongoing/<slug>`.', example: 'ebola-in-ituri' }),
    title: z.string().openapi({
      description: aiField('Title of the ongoing story, written by an AI model; a later AI review or an editor may change it.'),
      example: 'Ebola in Ituri',
    }),
    section: z.string().openapi({ description: 'The homepage section (top-level issue slug) it belongs to.', example: SECTION_EXAMPLE.slug }),
    stories: z.number().int().min(1).openapi({ description: 'How many published stories it holds.', example: 30 }),
    lastEntryAt: z.string().datetime().nullable().openapi({ description: 'When its newest story was published.' }),
    latestTone: z.enum(['uplifting', 'calm', 'negative']).nullable().openapi({
      description:
        "Its newest story's tone: `negative` is frustrating or scary. The homepage's mood dial shows it at the balanced mix, and at any other position only when this tone is one the position shows stories of; a null tone only at the balanced mix.",
    }),
    activity: overviewActivitySchema,
    latest: z
      .object({
        slug: z.string().openapi({ description: 'Its page: `/stories/<slug>`.', example: 'ebola-vaccine-trial-starts' }),
        title: z.string().openapi({ description: aiField('Headline of the story, written by an AI model.'), example: 'Ebola vaccine trial starts in Ituri' }),
        datePublished: z.string().datetime(),
      })
      .openapi({ description: 'Its newest published story.' }),
  })
  .openapi({ ref: 'HomepageOngoing' })

const homepageResponseSchema = z
  .object({
    issues: z.array(publicIssueSchema),
    storiesByIssue: z.record(z.string(), emotionBucketSchema),
    ongoing: z.array(homepageOngoingSchema).openapi({
      description:
        'Every open ongoing story (a development followed across our stories) of each homepage section, the most recently changed first; empty while ongoing stories are switched off.',
    }),
  })
  .openapi({ ref: 'HomepageResponse' })

const podcastEditionDocSchema = z.enum(['full', 'uplifting']).openapi({
  description: `The show the episode belongs to: \`full\` (${SITE.name}, every kind of story) or \`uplifting\` (${UPLIFTING}, uplifting stories only).`,
  example: 'full',
})

const personNoteSchema = z
  .object({
    signedBy: z.string().openapi({ description: 'The sign-off: who wrote the note.' }),
    paragraphs: z
      .array(
        z.array(
          z.object({
            text: z.string(),
            href: z.string().url().optional().openapi({ description: 'Present when the run is a web address the note links to; `text` is the address.' }),
          }),
        ),
      )
      .openapi({ description: "The note's paragraphs, each a list of runs of plain text or links, in order." }),
  })
  .openapi({ ref: 'PersonNote' })

/** A note a person wrote, where an issue or episode can carry one; never AI-generated. */
const personNoteField = (where: string) =>
  personNoteSchema.nullable().openapi({
    description: `A one-off note a person wrote for this ${where}, in their own words: not AI-generated, shown apart from the AI-written content. Null when there is none.`,
  })

const podcastEpisodeSchema = z
  .object({
    id: z.string().uuid().openapi({ description: 'Stable episode id; also the feed item GUID.' }),
    title: z
      .string()
      .openapi({ description: aiField('Episode title written by an AI model (a person may have edited it).'), example: 'W41: Clean air and new vaccines' }),
    edition: podcastEditionDocSchema,
    aiLine: z.string().openapi({
      description:
        'Disclosure line that starts the episode description in the feed. Says the episode was written and voiced by AI, and whether a person edited it.',
    }),
    summary: z.string().openapi({ description: aiField('Episode summary written by an AI model (a person may have edited it).') }),
    note: personNoteField('episode (in its show notes, never spoken)'),
    publishedAt: z.string().datetime(),
    durationSec: z.number().int().nullable(),
    audioUrl: z
      .string()
      .url()
      .openapi({
        description: aiField('MP3 of the episode: a dialogue written by an AI model and spoken by two synthetic AI voices.'),
        example: `${SITE.podcast.audioBaseUrl}/episodes/2026-W41-1a2b3c4d.mp3`,
      }),
    audioBytes: z.number().int(),
    transcriptUrl: z
      .string()
      .url()
      .nullable()
      .openapi({ description: aiField('WebVTT transcript of the AI-written dialogue, with approximate timings.') }),
    stories: z.array(
      z.object({
        title: z.string().openapi({ description: aiField('Headline written by an AI model for the story page.') }),
        publisher: z.string(),
        sourceUrl: z.string().url(),
        slug: z.string().nullable(),
      }),
    ),
    aiGenerated: z
      .object({
        fields: z.array(z.enum(AI_GENERATED_PODCAST_FIELDS)),
        digitalSourceType: z.literal(IPTC_TRAINED_ALGORITHMIC_MEDIA),
      })
      .openapi({ description: 'Machine-readable marker of the AI-generated fields of this episode. Unsigned metadata, not a watermark.' }),
  })
  .openapi({ ref: 'PodcastEpisode' })

const podcastEpisodeDetailSchema = podcastEpisodeSchema
  .extend({
    transcript: z
      .array(
        z.object({
          story: z
            .object({
              title: z.string().openapi({ description: aiField('Headline written by an AI model for the story page.') }),
              publisher: z.string(),
              sourceUrl: z.string().url(),
              slug: z.string().nullable(),
            })
            .nullable()
            .openapi({ description: 'The story this part of the conversation is about; null for the opening, intro, outro and sign-off.' }),
          turns: z.array(
            z.object({
              speaker: z.enum(['Host A', 'Host B']).openapi({ description: 'One of the two generic AI hosts.' }),
              text: z.string(),
            }),
          ),
        }),
      )
      .openapi({
        description: aiField(
          'The episode as spoken, in order: the fixed opening and sign-off and the dialogue written by an AI model (a person may have edited it), ' +
            'one entry per part of the conversation, audio tags left out.',
        ),
      }),
    aiGenerated: z
      .object({
        fields: z.array(z.enum(AI_GENERATED_PODCAST_DETAIL_FIELDS)),
        digitalSourceType: z.literal(IPTC_TRAINED_ALGORITHMIC_MEDIA),
      })
      .openapi({ description: 'Machine-readable marker of the AI-generated fields of this episode. Unsigned metadata, not a watermark.' }),
  })
  .openapi({ ref: 'PodcastEpisodeDetail' })

const podcastResponseSchema = z
  .object({
    show: z.object({
      title: z.string().openapi({ example: SITE.podcast.showTitle }),
      description: z.string().openapi({ description: 'Standing show description, including that the show is written and voiced by AI.' }),
      feedUrl: z
        .string()
        .url()
        .openapi({ example: `${SITE.siteUrl}/podcast.xml` }),
      artworkUrl: z.string().url().openapi({ description: 'Square show artwork (3000 px JPEG), made from the brand logo, not AI-generated.' }),
      listenLinks: z.array(z.object({ name: z.string(), url: z.string().url() })),
    }),
    episodes: z.array(podcastEpisodeSchema),
    upliftingShowOpen: z.boolean().openapi({ description: `Whether the ${UPLIFTING} show is public (\`?edition=uplifting\` answers 404 until it is).` }),
  })
  .openapi({ ref: 'PodcastResponse' })

// Incremental-sync query parameters, documented from the same Zod schemas the routes validate with.
const minRelevanceQuery = minRelevanceParam.optional().openapi({
  description:
    'Only stories whose relevance rating is at least this value (1-10). ' +
    'Combine with publishedSince to fetch only high-signal stories since your last poll.',
  example: 7,
})

const storySyncQuerySchema = z.object({
  publishedSince: publishedSinceParam.optional().openapi({
    description:
      'Only stories published at or after this ISO 8601 date-time (inclusive, compared with `datePublished`). ' +
      'Pass the `datePublished` of the newest story you already have, or the time of your last poll.',
    example: '2026-10-01T00:00:00Z',
  }),
  publishedBefore: publishedBeforeParam.optional().openapi({
    description: 'Only stories published before this ISO 8601 date-time (exclusive). Must be later than publishedSince.',
    example: '2026-10-08T00:00:00Z',
  }),
  minRelevance: minRelevanceQuery,
})

const feedQueryDocSchema = z.object({
  minRelevance: minRelevanceQuery,
  mix: z
    .string()
    .optional()
    .openapi({
      description:
        "The website's Mood Dial: `heavy`, `mostly-heavy`, `balanced`, `mostly-uplifting` or `uplifting`, or a number from 0 to 100 (snapped to the nearest of 0, 25, 50, 75, 100). " +
        `\`uplifting\` is the ${UPLIFTING} edition: only stories tagged uplifting. The other positions mix positive (uplifting, calm) and negative (frustrating, scary) stories in that proportion, as the homepage does. ` +
        'Without it, the feed has every story.',
      example: 'uplifting',
    }),
})

const newsletterEditionSchema = z.enum(['full', 'uplifting']).openapi({
  description: `The newsletter edition the issue belongs to: \`full\` (every kind of story) or \`uplifting\` (${UPLIFTING}, uplifting stories only).`,
  example: 'full',
})

const newsletterIssueSummarySchema = z
  .object({
    slug: z.string().openapi({ description: 'URL segment of the issue; never changes once assigned.', example: 'week-42-2026' }),
    title: z.string().openapi({ example: 'Week 42, 2026' }),
    edition: newsletterEditionSchema,
    publishedAt: z.string().datetime().openapi({ description: 'When the issue was first published.' }),
    storyCount: z.number().int(),
    topHeadlines: z.array(z.string()).openapi({
      description: aiField(
        "Headlines of the issue's three most relevant stories, most relevant first, written by an AI model, as the issue shows them. " +
          'Fewer for an issue with fewer stories; empty for an issue without story headings.',
      ),
      example: ['Cities cut smog by a third', 'Malaria vaccine reaches a million children', 'Coral reefs recover off Fiji'],
    }),
  })
  .openapi({ ref: 'NewsletterIssueSummary' })

const newsletterArchiveResponseSchema = z
  .object({
    data: z.array(newsletterIssueSummarySchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
    totalPages: z.number().int(),
  })
  .openapi({ ref: 'NewsletterArchiveResponse' })

const newsletterIssueSchema = z
  .object({
    slug: z.string().openapi({ example: 'week-42-2026' }),
    title: z.string().openapi({ example: 'Week 42, 2026' }),
    edition: newsletterEditionSchema,
    publishedAt: z.string().datetime(),
    leadLine: z
      .string()
      .nullable()
      .openapi({
        example: 'Week 42: Cities cut smog in record time',
        description: aiField(
          "The issue's title with the headline an AI model wrote for its most relevant story that is still published, " +
            `as the email subject gives it (an ${UPLIFTING} issue's led by "${UPLIFTING} · "). ` +
            'The web edition is titled by it. Null when none of its stories is still published.',
        ),
      }),
    aiLabel: z.object({ lead: z.string(), text: z.string() }).openapi({
      description:
        'The AI label shown at the top of the issue, in the email and on the web: `lead` ("AI", shown as a badge) is the subject of the sentence `text` completes. Join them with a space for plain text.',
    }),
    note: personNoteField('issue (shown after the AI label, before the stories)'),
    content: z.string().openapi({
      description: aiField(
        'The issue as Markdown: one section per issue area with the AI-selected stories, ' +
          'each with its AI headline, publisher, links and an AI summary or a quote selected by AI. ' +
          'Issues generated before 2026-10-26 open with an intro written by an AI model.',
      ),
    }),
    stories: z
      .array(
        z.object({
          headline: z.string().openapi({ description: 'The heading the story has in `content`.' }),
          title: z.string().nullable(),
          titleLabel: z.string().nullable(),
          sourceTitle: z.string(),
          sourceUrl: z.string().url(),
          publisher: z.string(),
          slug: z.string().nullable().openapi({ description: 'Story page slug; null if the story is no longer published.' }),
        }),
      )
      .openapi({ description: aiField('The stories AI selected for the issue, with the headlines and title labels an AI model wrote.') }),
    aiGenerated: z
      .object({
        fields: z.array(z.enum(AI_GENERATED_NEWSLETTER_FIELDS)),
        digitalSourceType: z.literal(IPTC_TRAINED_ALGORITHMIC_MEDIA),
      })
      .openapi({ description: 'Machine-readable marker of the AI-generated fields of this issue. Unsigned metadata, not a watermark.' }),
  })
  .openapi({ ref: 'NewsletterIssue' })

const errorResponseSchema = z
  .object({
    error: z.string().openapi({ example: 'Not found' }),
  })
  .openapi({ ref: 'ErrorResponse' })

// --- Document ---
// Only include public endpoints advertised on the /free-api landing page.
// Internal endpoints (subscribe, sitemap, etc.) should not appear here.

export function getOpenAPIDocument(): ReturnType<typeof createDocument> {
  return createDocument({
    openapi: '3.1.0',
    info: {
      title: `${SITE.name} API`,
      version: '0.1.0',
      description:
        `Public API for ${SITE.name} — an AI-curated news platform that evaluates article relevance to humanity. ` +
        'Access published stories, issues, homepage data, and RSS feeds. No authentication required.\n\n' +
        `Rate limit: ${config.rateLimit.publicMax} requests per ${config.rateLimit.publicWindowMs / 60_000} minutes per client IP ` +
        '(`RateLimit-*` response headers; 429 when exceeded). Partners given an API key send it as ' +
        '`Authorization: Bearer <key>` and get a larger limit; the key is optional and grants no other access.\n\n' +
        OPENAPI_REPUBLISHER_NOTE,
      contact: {
        name: SITE.name,
        url: SITE.siteUrl,
      },
    },
    servers: [{ url: config.apiUrl, description: 'Production' }],
    paths: {
      '/api/homepage': {
        get: {
          operationId: 'getHomepage',
          summary: 'Get homepage data',
          description:
            'Returns all issues and their stories grouped by emotion tag (uplifting, calm, negative). ' +
            'Used by the client to power the positivity slider without additional API calls.',
          tags: ['Homepage'],
          responses: {
            '200': {
              description: 'Homepage data with issues and emotion-bucketed stories',
              content: {
                'application/json': { schema: homepageResponseSchema },
              },
            },
          },
        },
      },
      '/api/stories': {
        get: {
          operationId: 'listStories',
          summary: 'List published stories',
          description:
            'Returns a paginated list of published stories, newest first. Supports filtering by issue, emotion tag, ' +
            'publish date and minimum relevance, and semantic search.\n\n' +
            'For incremental sync, poll with `publishedSince` (and optionally `minRelevance`) instead of re-reading the newest pages. ' +
            'The date and relevance filters cannot be combined with `search` (400). Responses are cached for 60 seconds.',
          tags: ['Stories'],
          requestParams: { query: storySyncQuerySchema },
          parameters: [
            {
              name: 'page',
              in: 'query',
              schema: { type: 'integer', default: 1, minimum: 1 },
              description: 'Page number',
            },
            {
              name: 'pageSize',
              in: 'query',
              schema: { type: 'integer', default: 25, minimum: 1, maximum: 100 },
              description: 'Number of stories per page',
            },
            {
              name: 'issueSlug',
              in: 'query',
              schema: { type: 'string' },
              description: `Filter by issue slug (e.g., "${ISSUE_EXAMPLE.slug}")`,
            },
            {
              name: 'search',
              in: 'query',
              schema: { type: 'string', minLength: 2, maxLength: 200 },
              description: 'Semantic search query — searches by meaning, not just keywords. Subject to a stricter rate limit (20 requests per 15 minutes).',
            },
            {
              name: 'emotionTags',
              in: 'query',
              schema: { type: 'string' },
              description: 'Comma-separated emotion tags to filter by (e.g., "uplifting" or "uplifting,calm")',
            },
          ],
          responses: {
            '200': {
              description: 'Paginated list of published stories',
              content: {
                'application/json': { schema: storyListResponseSchema },
              },
            },
            '400': {
              description: 'Invalid query parameters (e.g. a malformed date-time, minRelevance outside 1-10, or a date filter combined with search)',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
          },
        },
      },
      '/api/stories/{slug}': {
        get: {
          operationId: 'getStory',
          summary: 'Get a single story',
          description: 'Returns a single published story by its URL slug.',
          tags: ['Stories'],
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              schema: { type: 'string' },
              description: 'Story URL slug',
            },
          ],
          responses: {
            '200': {
              description: 'Story details',
              content: {
                'application/json': { schema: publicStoryDetailSchema },
              },
            },
            '404': {
              description: 'Story not found',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
          },
        },
      },
      '/api/issues': {
        get: {
          operationId: 'listIssues',
          summary: 'List all issues',
          description: 'Returns all issues with their hierarchy (parents contain children). ' + 'Cached for 5 minutes.',
          tags: ['Issues'],
          responses: {
            '200': {
              description: 'List of issues with hierarchy',
              content: {
                'application/json': {
                  schema: z.array(publicIssueSchema),
                },
              },
            },
          },
        },
      },
      '/api/issues/{slug}': {
        get: {
          operationId: 'getIssue',
          summary: 'Get a single issue',
          description: 'Returns a single issue by its URL slug, including children and source names.',
          tags: ['Issues'],
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              schema: { type: 'string' },
              description: `Issue URL slug (e.g., "${ISSUE_EXAMPLE.slug}")`,
            },
          ],
          responses: {
            '200': {
              description: 'Issue details',
              content: {
                'application/json': { schema: publicIssueSchema },
              },
            },
            '404': {
              description: 'Issue not found',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
          },
        },
      },
      '/api/feed': {
        get: {
          operationId: 'getRssFeed',
          summary: 'RSS feed (all stories)',
          description: 'Returns an RSS 2.0 feed of the most recent published stories. Add `?minRelevance=7` for a high-signal feed. Cached for 15 minutes.',
          tags: ['Feed'],
          requestParams: { query: feedQueryDocSchema },
          responses: {
            '200': {
              description: 'RSS 2.0 XML feed',
              content: {
                'application/rss+xml': {
                  schema: { type: 'string' },
                },
              },
            },
            '400': {
              description: 'Invalid minRelevance',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
          },
        },
      },
      '/api/feed/{issueSlug}': {
        get: {
          operationId: 'getRssFeedByIssue',
          summary: 'RSS feed (per issue)',
          description: 'Returns an RSS 2.0 feed filtered to a specific issue. Accepts `minRelevance` like the global feed. Cached for 15 minutes.',
          tags: ['Feed'],
          requestParams: { query: feedQueryDocSchema },
          parameters: [
            {
              name: 'issueSlug',
              in: 'path',
              required: true,
              schema: { type: 'string' },
              description: 'Issue slug to filter by',
            },
          ],
          responses: {
            '200': {
              description: 'RSS 2.0 XML feed for the specified issue',
              content: {
                'application/rss+xml': {
                  schema: { type: 'string' },
                },
              },
            },
            '400': {
              description: 'Invalid minRelevance',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
            '404': {
              description: 'Issue not found',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
          },
        },
      },
      '/api/podcast': {
        get: {
          operationId: 'getPodcast',
          summary: 'Podcast show and episodes',
          description:
            'Returns the weekly podcast: show information (with the RSS feed URL for podcast apps) and every published episode, newest first. ' +
            `Episodes are written and voiced by AI. The RSS feed itself is served at ${SITE.siteUrl}/podcast.xml.`,
          tags: ['Podcast'],
          parameters: [
            {
              name: 'edition',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: ['full', 'uplifting'] },
              description: `The show: \`full\` (${SITE.name}, the default) or \`uplifting\` (${UPLIFTING})`,
            },
          ],
          responses: {
            '200': {
              description: 'Show information and published episodes',
              content: {
                'application/json': { schema: podcastResponseSchema },
              },
            },
            '400': {
              description: 'Unknown edition',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
            '404': {
              description: 'The show is not public',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
          },
        },
      },
      '/api/podcast/episodes/{id}': {
        get: {
          operationId: 'getPodcastEpisode',
          summary: 'Podcast episode with transcript',
          description:
            'Returns one published episode with its readable transcript: the conversation as spoken, by the two AI hosts, ' +
            'grouped by the story each part is about. Episodes are written and voiced by AI.',
          tags: ['Podcast'],
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'string' },
              description: 'Episode id (also the feed item GUID); never changes once the episode is published',
            },
          ],
          responses: {
            '200': {
              description: 'The episode and its transcript',
              content: {
                'application/json': { schema: podcastEpisodeDetailSchema },
              },
            },
            '404': {
              description: 'No published episode with this id',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
          },
        },
      },
      '/api/newsletters': {
        get: {
          operationId: 'listNewsletterIssues',
          summary: 'Newsletter archive',
          description: 'Returns the published issues of the weekly newsletter, newest first. Each issue is AI-written from AI-selected stories.',
          tags: ['Newsletter'],
          parameters: [
            { name: 'page', in: 'query', required: false, schema: { type: 'integer', minimum: 1 }, description: 'Page number (default 1)' },
            {
              name: 'pageSize',
              in: 'query',
              required: false,
              schema: { type: 'integer', minimum: 1, maximum: 50 },
              description: 'Issues per page (default 20)',
            },
            {
              name: 'edition',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: ['full', 'uplifting'] },
              description: 'Only the issues of this edition (default: both)',
            },
          ],
          responses: {
            '200': {
              description: 'Published issues',
              content: {
                'application/json': { schema: newsletterArchiveResponseSchema },
              },
            },
          },
        },
      },
      '/api/newsletters/feed.xml': {
        get: {
          operationId: 'getNewsletterRssFeed',
          summary: 'Newsletter RSS feed',
          description:
            'Returns an RSS 2.0 feed of the published newsletter issues, newest first, each linking its web edition. Every item description is the issue’s AI label. Cached for 15 minutes.',
          tags: ['Newsletter'],
          responses: {
            '200': {
              description: 'RSS 2.0 XML feed',
              content: {
                'application/rss+xml': {
                  schema: { type: 'string' },
                },
              },
            },
          },
        },
      },
      '/api/newsletters/{slug}': {
        get: {
          operationId: 'getNewsletterIssue',
          summary: 'Newsletter issue',
          description: 'Returns one published issue of the weekly newsletter: its AI label, its Markdown text and its stories.',
          tags: ['Newsletter'],
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' }, description: 'Issue slug, e.g. week-42-2026' }],
          responses: {
            '200': {
              description: 'The issue',
              content: {
                'application/json': { schema: newsletterIssueSchema },
              },
            },
            '404': {
              description: 'No published issue with this slug',
              content: {
                'application/json': { schema: errorResponseSchema },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {},
      securitySchemes: {
        publicApiKey: {
          type: 'http',
          scheme: 'bearer',
          description:
            `Optional. A partner API key raises the rate limit from ${config.rateLimit.publicMax} requests per client IP ` +
            `to ${config.rateLimit.publicApiKeyMax} requests for the key, per ${config.rateLimit.publicWindowMs / 60_000} minutes. ` +
            'A missing or wrong key is not an error: the request gets the ordinary limit.',
        },
      },
    },
    // Optional: the empty requirement allows every request without a key
    security: [{}, { publicApiKey: [] }],
    tags: [
      { name: 'Homepage', description: 'Homepage data with emotion-bucketed stories' },
      { name: 'Stories', description: 'Published story listing and detail' },
      { name: 'Issues', description: 'Issue categories and hierarchy' },
      { name: 'Feed', description: 'RSS 2.0 feeds' },
      { name: 'Podcast', description: 'The weekly AI-written and AI-voiced podcast' },
      { name: 'Newsletter', description: 'Published issues of the weekly AI-written newsletter' },
    ],
  })
}
