/**
 * Font size for a lesson/detail prompt so items fill a consistent width
 * (≈56vw total, capped) without exceeding a height budget, so fixed-viewport
 * screens never need to scroll:
 * e.g. a 2-char word on a 375×667 screen: min(120px, 28vw, 18vh) = 105px.
 */
export function promptFontSize(written: string, maxPx = 120, maxVh = 18): string {
  const len = Math.max(1, [...written].length)
  return `min(${maxPx}px, ${(56 / len).toFixed(2)}vw, ${maxVh}vh)`
}
