import type { Request, RequestHandler } from 'express'
import { config } from '../config.js'
import { callingProgram } from '../lib/callingProgram.js'
import { ownSiteHosts, usageEvent, type UsageRequest } from '../lib/usageEvents.js'
import { recordUsage } from '../services/apiUsage.js'

/** The facts counting needs, read when the request arrives: the routers rewrite `req.url`, and so `req.path`, on the way down. */
function arrivalFacts(req: Request): Omit<UsageRequest, 'status'> {
  return {
    method: req.method,
    path: req.path,
    origin: req.get('origin'),
    referer: req.get('referer'),
    fromWidget: req.query.ref === 'widget',
    doNotTrack: req.get('dnt') === '1' || req.get('sec-gpc') === '1',
  }
}

/**
 * Counts widget loads and outside calls of the public API (.context/public-website.md, "Usage
 * counting"), in memory and after the response has finished, so counting cannot delay or fail a request.
 */
export const countUsage: RequestHandler = (req, res, next) => {
  const facts = arrivalFacts(req)
  const ip = req.ip
  res.on('finish', () => {
    const event = usageEvent({ ...facts, status: res.statusCode }, ownSiteHosts([config.frontendUrl, config.siteUrl]))
    if (event) recordUsage(event, { ip, program: callingProgram(req.get('user-agent')) })
  })
  next()
}
