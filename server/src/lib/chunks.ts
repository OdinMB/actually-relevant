/** `list` cut into runs of `size` in order, the last one shorter when `size` does not divide it; none for an empty list. */
export const chunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))
