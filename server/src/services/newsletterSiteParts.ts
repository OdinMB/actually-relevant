/**
 * The parts of the newsletter email that come from the site profile (`config.site`,
 * `.context/site-profile.md`): the strip in the topics' colors under the masthead, the donation ask,
 * and the footer's social links. A part the profile leaves out (no donation page, no social profile)
 * is left out of the email.
 */
import { config } from '../config.js'
import { TOPIC_COLORS } from '../lib/topicColors.js'
import { escapeHtml } from '../lib/xml.js'

/** One cell per topic, in the profile's order, each an equal share of the width. */
export function colorStripCells(colors: readonly string[] = Object.values(TOPIC_COLORS)): string {
  const width = Number((100 / colors.length).toFixed(2))
  return colors.map(color => `                <td style="width: ${width}%; height: 4px; background-color: ${color};"></td>`).join('\n')
}

/** The donation ask with its button, or nothing when the profile names no donation page. */
export function supportSection(): string {
  if (!config.links.kofi) return ''
  return `          <!-- Support -->
          <tr>
            <td style="padding: 28px 32px; text-align: center; border-top: 1px solid #e5e5e5;">
              <p style="margin: 0 0 14px; font-size: 14px; color: #525252; line-height: 1.5;">${escapeHtml(config.donation.pitch)} If this issue was worth something to you, please chip in.</p>
              <a href="${config.links.kofi}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 10px 24px; font-size: 14px; font-weight: 600; color: #ffffff; background-color: #171717; border-radius: 8px; text-decoration: none;">&#10084; ${escapeHtml(config.donation.cta)}</a>
            </td>
          </tr>
`
}

const socialLink = (href: string, name: string, icon: string, rel = '') =>
  `<a href="${href}"${rel ? ` rel="${rel}"` : ''} style="color: #737373; text-decoration: none; vertical-align: middle;"><img src="${config.siteUrl}/images/social/${icon}" alt="${name}" width="14" height="14" style="display: inline-block; width: 14px; height: 14px; vertical-align: middle; margin-right: 3px;">${name}</a>`

/** The footer's line of social profiles, or nothing when the profile names none. */
export function socialLinksParagraph(): string {
  const links = [
    ...(config.links.blueskyProfile ? [socialLink(config.links.blueskyProfile, 'Bluesky', 'bluesky.png')] : []),
    ...(config.links.mastodonProfile ? [socialLink(config.links.mastodonProfile, 'Mastodon', 'mastodon.png', 'me')] : []),
  ]
  if (links.length === 0) return ''
  return `
              <p style="margin: 0 0 10px; font-size: 12px; color: #a3a3a3;">
                ${links.join('\n                <span style="color: #d4d4d4; margin: 0 6px;">&middot;</span>\n                ')}
              </p>`
}
