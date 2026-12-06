// Build-time helper for the sheet lab: sheet.css holds the design tokens
// (every :root block) and the "Video sheet (spec 008)" block of globals.css,
// without Tailwind (the lab has no PostCSS step).
import fs from 'node:fs'
import path from 'node:path'

const [ROOT, OUT] = process.argv.slice(2)
const css = fs.readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8')
const roots = [...css.matchAll(/^:root\s*\{[\s\S]*?^\}/gm)].map(m => m[0])
const start = css.indexOf('/* ─── Video sheet (spec 008)')
const end   = css.indexOf('/* ─── end video sheet')
if (start < 0 || end < 0) throw new Error('globals.css markers moved: update gen.mjs')
// The redesign's rules (bands, lettered headings, pills) close the file.
const redesign = css.indexOf('/* ── The Video sheet, redesigned')
if (redesign < 0) throw new Error('globals.css redesign marker moved: update gen.mjs')
// The grid's screen-reader announcements (role="status") use .sr-only; without it they show on the page.
const srOnly = css.match(/^\.sr-only \{[\s\S]*?^\}/m)
if (!srOnly) throw new Error('globals.css .sr-only moved: update gen.mjs')
fs.writeFileSync(path.join(OUT, 'sheet.css'), `${roots.join('\n')}\n\n${srOnly[0]}\n\n${css.slice(start, end)}\n\n${css.slice(redesign)}`)
