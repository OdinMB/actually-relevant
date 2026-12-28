/** "A", "A and B", "A, B, and C": items as an English list, with the serial comma. */
export function listInWords(items: string[]): string {
  if (items.length <= 2) return items.join(' and ')
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

/** A count to start a sentence with: "Four" for 4; digits past ten. */
export function countInWords(n: number): string {
  return NUMBER_WORDS[n] ?? String(n)
}
