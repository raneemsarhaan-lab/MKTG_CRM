/**
 * Row autofit (spec 015 US1 scenario 4): how tall a cell's text needs its row
 * to be, from its font, size and wrap, measured with a canvas the browser
 * keeps (no layout). Rounded to whole pixels; at least the default 24 px.
 * Spec 032: rotated text counts too (a turned block's height).
 */
import type { CellStyle } from '@/types/index'
import { FONTS } from '@/lib/sheet-format'

let ctx: CanvasRenderingContext2D | null = null
const PAD_X = 16, PAD_Y = 10

/** lead: room the cell takes before the text (a Title's indents); a turned block carries it too. */
export function fitHeight(text: string, st: CellStyle, colWidth: number, lead = 0): number {
  const px = st.size ? st.size * 4 / 3 : 13
  if ((!st.wrap && !st.rot) || typeof document === 'undefined') return Math.ceil(px * 1.45) + PAD_Y
  ctx ??= document.createElement('canvas').getContext('2d')
  if (!ctx) return Math.ceil(px * 1.45) + PAD_Y
  ctx.font = `${st.i ? 'italic ' : ''}${st.b ? 700 : 400} ${px}px ${(FONTS.find(f => f.name === st.font) ?? FONTS[0]).stack}`
  const c = ctx
  return fitHeightWith(s => c.measureText(s).width, text, st, colWidth, lead)
}

/** The measure behind fitHeight, with the text width given (pure; spec 032 checks it in Node). */
export function fitHeightWith(measure: (s: string) => number, text: string, st: CellStyle, colWidth: number, lead = 0): number {
  const px = st.size ? st.size * 4 / 3 : 13
  const line = Math.ceil(px * 1.45)
  const rot = st.rot
  if (!st.wrap && !rot) return line + PAD_Y
  const room = Math.max(20, colWidth - PAD_X - (st.indent ?? 0) * 12 - lead)
  // Spec 032 (B4): vertical text stacks its characters, one per line.
  if (rot === 'vertical') return Math.max(1, [...text.replace(/\s+/g, '')].length) * line + PAD_Y
  // The text block: wrapped lines inside the column, or one line as wide as the text.
  const paras = text.split('\n')
  let lines = paras.length
  let blockW = Math.max(0, ...paras.map(measure))
  if (st.wrap) {
    lines = 0
    for (const para of paras) {
      let width = 0, n = 1
      for (const word of para.split(/(\s+)/)) {
        const w = measure(word)
        if (width + w > room && width > 0) { n++; width = /^\s+$/.test(word) ? 0 : w }
        else width += w
        while (width > room) { n++; width -= room }
      }
      lines += n
    }
    lines = Math.max(1, lines)
    blockW = Math.min(room, blockW)
  }
  blockW += lead
  const blockH = lines * line
  if (typeof rot !== 'number' || !rot) return blockH + PAD_Y
  // Spec 032 (B4): the block turns from its start corner (globals.css .fx-rot-box), so the row needs
  // width·|sin θ| above (or below) it plus the block's own height.
  const a = Math.abs(rot) * Math.PI / 180
  return Math.ceil(blockW * Math.sin(a) + blockH - 1e-6) + PAD_Y
}

/** Column autofit from the menu (spec 020): how wide a value needs its column, measured with the same canvas. */
export function fitWidth(text: string, st: CellStyle): number {
  const px = st.size ? st.size * 4 / 3 : 13
  if (typeof document === 'undefined') return text.length * px * 0.6 + PAD_X + 12
  ctx ??= document.createElement('canvas').getContext('2d')
  if (!ctx) return text.length * px * 0.6 + PAD_X + 12
  ctx.font = `${st.i ? 'italic ' : ''}${st.b ? 700 : 400} ${px}px ${(FONTS.find(f => f.name === st.font) ?? FONTS[0]).stack}`
  let w = 0
  for (const line of text.split('\n')) w = Math.max(w, ctx.measureText(line).width)
  return Math.ceil(w + PAD_X + 12 + (st.indent ?? 0) * 12)
}
