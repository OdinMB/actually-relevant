import { SITE_NAME } from '../config'

/** An admin page's tab title, "Stories — Admin — <site name>": the site's name from the profile, never a literal. */
export const adminTitle = (page: string): string => `${page} — Admin — ${SITE_NAME}`
