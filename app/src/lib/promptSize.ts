/**
 * Font size for a lesson/detail prompt so items fill a consistent width
 * (≈72vw total, capped) without exceeding a height budget, so fixed-viewport
 * screens never need to scroll:
 * e.g. a 2-char word on a 375×667 screen: min(150px, 36vw, 18vh) = 135px.
 */
export function promptFontSize(written: string, maxPx = 150, maxVh = 18): string {
  const len = Math.max(1, [...written].length)
  return `min(${maxPx}px, ${(72 / len).toFixed(2)}vw, ${maxVh}vh)`
}
