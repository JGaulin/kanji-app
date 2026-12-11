/**
 * Font size for a lesson/detail prompt so items fill a consistent width
 * regardless of length: total width ≈ 56vw, per-character size capped.
 * e.g. a 2-char word on a 375px screen: min(120px, 28vw) = 105px per char.
 */
export function promptFontSize(written: string, maxPx = 120): string {
  const len = Math.max(1, [...written].length)
  return `min(${maxPx}px, ${(56 / len).toFixed(2)}vw)`
}
