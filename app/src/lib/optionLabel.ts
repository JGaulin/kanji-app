export const MEANING_SEPARATOR = ' · '

/**
 * Build a single-line option label: the top meaning, plus as many following
 * meanings as still fit within maxWidth at the given font size (measured).
 * The first meaning is always included even if it alone exceeds maxWidth.
 */
export function optionLabel(
  meanings: readonly string[],
  fontPx: number,
  maxWidth: number,
  measure: (text: string, fontPx: number) => number,
): string {
  if (meanings.length === 0) return ''
  let label = meanings[0]
  for (let i = 1; i < meanings.length; i++) {
    const next = label + MEANING_SEPARATOR + meanings[i]
    if (measure(next, fontPx) > maxWidth) break
    label = next
  }
  return label
}
