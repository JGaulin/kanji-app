/** Canvas-based text width measurer using the page's body font. */
export function makeTextMeasurer(): (text: string, fontPx: number) => number {
  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = document.createElement('canvas').getContext('2d')
  } catch {
    ctx = null
  }
  if (!ctx) return () => Number.MAX_SAFE_INTEGER
  const cs = getComputedStyle(document.body)
  const fontWeight = cs.fontWeight
  const fontFamily = cs.fontFamily
  return (text: string, fontPx: number) => {
    ctx.font = `${fontWeight} ${fontPx}px ${fontFamily}`
    return ctx.measureText(text).width
  }
}
