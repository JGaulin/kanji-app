/**
 * .app is max-width 560px with 14px horizontal padding on each side, so its
 * content area never grows past 532px. Prompt widths must be capped by that
 * container, not just the browser viewport: on a wide desktop window 72vw is
 * much wider than the app itself, which made longer words wrap and overflow.
 */
export const APP_CONTENT_MAX_PX = 532
export const PROMPT_WIDTH_FRACTION = 0.72

/**
 * CSS width budget for one prompt glyph (total ≈72% of the available width,
 * capped by the app's max content width), e.g. a 4-char word on a 375×667
 * phone: min(18.00vw, 95.76px) = 67.5px; on a wide desktop window: 95.76px.
 */
export function promptWidthCss(written: string): string {
  const len = Math.max(1, [...written].length)
  const maxTotalPx = APP_CONTENT_MAX_PX * PROMPT_WIDTH_FRACTION
  return `min(${(72 / len).toFixed(2)}vw, ${(maxTotalPx / len).toFixed(2)}px)`
}

/**
 * Font size for a lesson/detail prompt so items fill a consistent width
 * (≈72vw total, capped) without exceeding a height budget, so fixed-viewport
 * screens never need to scroll:
 * e.g. a 2-char word on a 375×667 screen: min(150px, 36vw, 18vh) = 135px.
 */
export function promptFontSize(written: string, maxPx = 150, maxVh = 18): string {
  return `min(${maxPx}px, ${promptWidthCss(written)}, ${maxVh}vh)`
}
