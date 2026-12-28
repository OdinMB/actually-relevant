/**
 * Tells the IndexNow search engines (Bing, Yandex, Seznam, Naver; DuckDuckGo and others read Bing's
 * index) about pages as they become public, so they are crawled within hours instead of whenever the
 * sitemap is next read (.context/seo.md, "IndexNow"). Nothing here ever throws or blocks: a lost
 * submission only means the page waits for the sitemap, as before.
 */
import { StoryStatus } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import { withRetry } from '../lib/retry.js'

const log = createLogger('indexnow')

/** A failed answer, with its status where `withRetry` looks for it (429 and 5xx are retried). */
class IndexNowRefusedError extends Error {
  constructor(readonly status: number) {
    super(`IndexNow answered ${status}`)
  }
}

async function postBatch(urlList: string[]): Promise<void> {
  const response = await fetch(config.indexNow.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: new URL(config.siteUrl).hostname,
      key: config.indexNow.key,
      keyLocation: `${config.siteUrl}/${config.indexNow.key}.txt`,
      urlList,
    }),
    signal: AbortSignal.timeout(config.indexNow.timeoutMs),
  })
  await response.body?.cancel()
  // 200: received; 202: received, key check pending. Anything else is a refusal or a failure
  if (!response.ok) throw new IndexNowRefusedError(response.status)
}

/** Submit public page URLs, one request per `maxUrlsPerRequest`. Does nothing while switched off; never throws. */
export async function submitToIndexNow(urls: string[]): Promise<void> {
  if (!config.indexNow.enabled) return
  const unique = [...new Set(urls)]
  for (let i = 0; i < unique.length; i += config.indexNow.maxUrlsPerRequest) {
    const batch = unique.slice(i, i + config.indexNow.maxUrlsPerRequest)
    try {
      await withRetry(() => postBatch(batch))
      log.info({ urlCount: batch.length }, 'pages submitted to IndexNow')
    } catch (err) {
      log.warn({ err, urlCount: batch.length }, 'IndexNow submission failed; the pages wait for the sitemap')
    }
  }
}

/** The story pages of the given stories that are published with a slug. Never rejects; callers need not await it. */
export async function announcePublishedStories(storyIds: string[]): Promise<void> {
  if (!config.indexNow.enabled || storyIds.length === 0) return
  try {
    const stories = await prisma.story.findMany({
      where: { id: { in: storyIds }, status: StoryStatus.published, slug: { not: null } },
      select: { slug: true },
    })
    await submitToIndexNow(stories.flatMap(s => (s.slug ? [`${config.siteUrl}/stories/${s.slug}`] : [])))
  } catch (err) {
    log.warn({ err, storyCount: storyIds.length }, 'could not read the published stories for IndexNow')
  }
}

/** One newly public page (a newsletter issue, a podcast episode). Never rejects; callers need not await it. */
export async function announcePage(url: string): Promise<void> {
  await submitToIndexNow([url])
}
