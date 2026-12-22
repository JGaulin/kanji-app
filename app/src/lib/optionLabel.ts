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

/**
 * Build the secondary line for reverse cards: as many additional meanings as
 * fit on one line, preferring the largest readable font size. We step down
 * from `baseFontPx` to `minFontPx` only to fit more meanings (never below the
 * readable floor, never larger than the base).
 */
export function extraMeaningsLine(
  meanings: readonly string[],
  baseFontPx: number,
  maxWidth: number,
  measure: (text: string, fontPx: number) => number,
  minFontPx = 15,
): { text: string; fontPx: number } {
  const extras = meanings.slice(1).filter((m) => m.trim())
  if (extras.length === 0) return { text: '', fontPx: baseFontPx }
  const fitAt = (fontPx: number): { text: string; count: number } => {
    let label = ''
    let count = 0
    for (const extra of extras) {
      const next = label ? label + MEANING_SEPARATOR + extra : extra
      if (measure(next, fontPx) > maxWidth) break
      label = next
      count++
    }
    return { text: label, count }
  }
  let chosen = { text: '', fontPx: baseFontPx, count: 0 }
  for (let size = baseFontPx; size >= minFontPx; size -= 1) {
    const fit = fitAt(size)
    if (fit.count === 0) continue
    if (fit.count > chosen.count) {
      chosen = { text: fit.text, fontPx: size, count: fit.count }
    }
    if (fit.count === extras.length) break
  }
  return { text: chosen.text, fontPx: chosen.fontPx }
}
