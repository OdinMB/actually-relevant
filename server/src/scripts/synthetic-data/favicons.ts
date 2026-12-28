/**
 * The made-up feeds' icons: one plain grey tile, stored for every synthetic feed in `feed_favicons`
 * as the favicon fetcher stores a real one. Their addresses lead nowhere, so without a stored icon
 * each story card asks the API and the static fallback for one and gets two 404s; and the fetcher
 * skips a feed that has one, so a server started against the set never looks one up.
 */
import { createCanvas } from '@napi-rs/canvas'
import { FAVICON_SIZE_PX } from '../../services/faviconImage.js'

/** Where a placeholder says it came from: no image, drawn by the seed. */
export const PLACEHOLDER_FAVICON_SOURCE = 'synthetic-placeholder'

/** A FAVICON_SIZE_PX PNG of a neutral grey rounded square, the same for every feed. */
export async function placeholderFaviconPng(): Promise<Buffer> {
  const canvas = createCanvas(FAVICON_SIZE_PX, FAVICON_SIZE_PX)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#d4d4d4'
  ctx.beginPath()
  ctx.roundRect(2, 2, FAVICON_SIZE_PX - 4, FAVICON_SIZE_PX - 4, 6)
  ctx.fill()
  return await canvas.encode('png')
}
