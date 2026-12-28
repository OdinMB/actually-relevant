/** `text` as a regular expression that matches it literally, for names read from the site profile. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** A pattern that finds `text` literally anywhere in a string. */
export function literally(text: string, flags?: string): RegExp {
  return new RegExp(escapeRegExp(text), flags)
}
