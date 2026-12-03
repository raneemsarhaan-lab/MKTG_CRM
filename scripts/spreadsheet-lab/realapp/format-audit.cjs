/**
 * Spec 032 on the running app: the formatting toolbar on every kind of sheet.
 *   node scripts/spreadsheet-lab/realapp/format-audit.cjs [base]
 * On a seeded blank tab, the Content sheet, the Design sheet and My tasks:
 * 13 toolbar features on one cell (bold, italic, underline, strike, fill,
 * colour, borders, align, valign, font, size, wrap, rotate), each checked on
 * screen and again after a reload; wrap grows the row (B1); turned text stays
 * inside its cell (B4). Then: a fill and a filter on the Design sheet don't
 * reach the Content sheet (B2), and Ctrl+Z / Ctrl+Y undo and redo a column
 * move on the Content sheet and My tasks (B5).
 * Everything it writes is removed at the end (formats by time and member, the
 * seeded tab, the filter it turned on, the column order it changed).
 * SHOTS=<dir> saves screenshots.
 */
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const BASE = process.argv[2] || 'http://localhost:3000'
const DB = process.env.DATABASE_URL || 'postgresql://momentum:momentum@localhost:5432/momentum'
const sql = q => execSync(`psql "${DB}" -v ON_ERROR_STOP=1 -qAt`, { input: q }).toString().trim()
const ADMIN_ID = sql(`select id from members where access='admin' and password_hash is not null order by created_at limit 1`)
const SHOTS = process.env.SHOTS || null
let pass = 0, fail = 0
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log(`  ✓ ${name} ${extra}`) } else { fail++; console.log(`  ✗ ${name} ${extra}`) } }
const errors = []
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }

function seed() {
  const folder = sql(`select id from sheet_folders where kind='content' limit 1`)
  const s = sql(`insert into sheets (id, folder_id, kind, name, position, row_count, col_count, view) values (gen_random_uuid(), '${folder}', 'blank', 'Format audit', 96, 8, 3, '{"look":"grid"}') returning id`)
  sql(`insert into sheet_rows (id, sheet_id, position) select gen_random_uuid(), '${s}', g from generate_series(1, 8) g`)
  sql(`insert into sheet_cols (id, sheet_id, position) select gen_random_uuid(), '${s}', g from generate_series(1, 3) g`)
  const rows = sql(`select id from sheet_rows where sheet_id='${s}' order by position`).split('\n'), cols = sql(`select id from sheet_cols where sheet_id='${s}' order by position`).split('\n')
  sql(`insert into sheet_cells (sheet_id, row_id, col_id, value) values ('${s}','${rows[1]}','${cols[0]}','A long piece of text that should wrap onto several lines'), ('${s}','${rows[2]}','${cols[0]}','Second'), ('${s}','${rows[3]}','${cols[0]}','Third')`)
  return { s, rows, cols }
}

/** What a cell shows: its box, its text, and the turned text's box. */
const look = cell => cell.evaluate(el => {
  const txt = el.querySelector('.fx-sheet-ellipsis, .fx-sheet-title span, span') || el
  const rot = el.querySelector('.fx-rot-box')
  const cs = getComputedStyle(el), ts = getComputedStyle(txt)
  const pick = s => ({ fw: s.fontWeight, fst: s.fontStyle, td: s.textDecorationLine, color: s.color, ff: s.fontFamily.split(',')[0], fs: s.fontSize, ws: s.whiteSpace, ta: s.textAlign, jc: s.justifyContent, ai: s.alignItems })
  const r = el.getBoundingClientRect(), rr = rot?.getBoundingClientRect()
  return {
    cell: { ...pick(cs), bg: cs.backgroundColor, inline: el.getAttribute('style') || '', h: Math.round(r.height), box: [r.left, r.top, r.right, r.bottom], bd: !!el.querySelector('.fx-cell-bd') },
    text: { ...pick(ts), cut: !rot && (txt.scrollWidth > txt.clientWidth + 1 || txt.scrollHeight > txt.clientHeight + 1) }, rot: rr ? [rr.left, rr.top, rr.right, rr.bottom] : null, rotOn: !!rot && getComputedStyle(rot).overflow === 'hidden' && !!rot.querySelector('span[style*="rotate"]'),
  }
})
const tb = (p, key) => p.locator(`[data-fmt="${key}"]`).first()
async function menuPick(p, key, menuAttr, item) {
  const b = tb(p, key)
  if (!(await b.count())) return 'no button'
  if ((await b.getAttribute('aria-disabled')) === 'true') return 'disabled'
  await b.click()
  await p.locator(`[${menuAttr}]`).waitFor({ timeout: 3000 }).catch(() => {})
  const it = p.locator(`[${menuAttr}] [data-item="${item}"], [${menuAttr}] [data-pick="${item}"], [${menuAttr}] [data-border="${item}"]`).first()
  if (!(await it.count())) { await p.keyboard.press('Escape'); return 'no item ' + item }
  await it.click()
  await p.waitForTimeout(500)
  return 'ok'
}
const key = async (p, k) => { await p.keyboard.press(k); return 'ok' }
const FEATURES = [
  ['bold', p => key(p, 'Control+b'), (a, b) => Number(b.text.fw) >= 600 || Number(b.cell.fw) >= 600],
  ['italic', p => key(p, 'Control+i'), (a, b) => b.text.fst === 'italic' || b.cell.fst === 'italic'],
  ['underline', p => key(p, 'Control+u'), (a, b) => /underline/.test(b.text.td + b.cell.td)],
  ['strike', p => key(p, 'Control+5'), (a, b) => /line-through/.test(b.text.td + b.cell.td)],
  ['fill', p => menuPick(p, 'fill', 'data-color-picker', '#FFFF00'), (a, b) => /255, 255, 0/.test(b.cell.bg + b.cell.inline)],
  ['text colour', p => menuPick(p, 'color', 'data-color-picker', '#0070C0'), (a, b) => /0, 112, 192/.test(b.text.color + b.cell.color)],
  ['borders', p => menuPick(p, 'borders', 'data-border-picker', 'thickOut'), (a, b) => b.cell.bd],
  ['align centre', p => menuPick(p, 'align', 'data-align-menu', 'center'), (a, b) => b.cell.jc === 'center' || b.cell.ta === 'center'],
  ['valign top', p => menuPick(p, 'valign', 'data-valign-menu', 'top'), (a, b) => /flex-start|start/.test(b.cell.ai)],
  ['font', p => menuPick(p, 'font', 'data-font-menu', 'Montserrat'), (a, b) => /Montserrat/.test(b.text.ff + b.cell.ff)],
  ['size up', async p => { const b = tb(p, 'sizeUp'); if (!(await b.count())) return 'no button'; await b.click(); await b.click(); await p.waitForTimeout(400); return 'ok' }, (a, b) => parseFloat(b.text.fs) > parseFloat(a.text.fs) || parseFloat(b.cell.fs) > parseFloat(a.cell.fs)],
  // B1: wrap breaks the text and the row grows until all of it shows.
  ['wrap', p => menuPick(p, 'wrap', 'data-wrap-menu', 'wrap'), (a, b) => /pre-wrap|normal|break/.test(b.text.ws) && !b.text.cut && (b.cell.h > a.cell.h || !a.text.cut)],
  // B4: turned text is drawn inside a clipping box that lies inside its cell (±1 px), so nothing reaches other rows.
  ['rotate', p => menuPick(p, 'rotate', 'data-rotate-menu', 'ccw'), (a, b) => b.rotOn && !!b.rot && b.rot[0] >= b.cell.box[0] - 1 && b.rot[1] >= b.cell.box[1] - 1 && b.rot[2] <= b.cell.box[2] + 1 && b.rot[3] <= b.cell.box[3] + 1],
]

async function audit(p, target, url, cellOf, ready) {
  console.log(target)
  await p.goto(BASE + url); await p.waitForSelector(ready, { timeout: 40000 }); await p.waitForTimeout(1800)
  const k = await (await cellOf(p)).getAttribute('data-cell')
  const at = () => p.locator(`[data-cell="${k}"]`).first()
  const click = () => at().click({ position: { x: 6, y: 8 } })
  await click(); await p.waitForTimeout(300)
  const base = await look(at())
  const ran = {}
  for (const [name, run, test] of FEATURES) {
    await click(); await p.waitForTimeout(200)
    const before = await look(at())
    const r = await run(p)
    await p.waitForTimeout(600)
    ran[name] = r === 'ok'
    ok(r === 'ok' && test(before, await look(at())), name, r === 'ok' ? '' : r)
  }
  await shot(p, `${target}-formatted`)
  await p.waitForSelector('[data-save-status="saved"]', { timeout: 15000 }).catch(() => {})
  await p.waitForTimeout(1500)
  await p.reload(); await p.waitForSelector(ready, { timeout: 40000 }); await p.waitForTimeout(2000)
  const re = await look(at())
  for (const [name, , test] of FEATURES) if (ran[name]) ok(test(base, re), `${name} after reload`)
  await shot(p, `${target}-reloaded`)
  return k
}

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const started = sql(`select now()`)
  const s = seed()
  const designKey = sql(`select linked_key from sheets where linked_key like 'tasks:space:%' and linked_key = 'tasks:space:' || (select id from team_spaces where key='design')`)
  const idOf = k => sql(`select id from sheets where linked_key='${k}'`)
  const viewOf = k => sql(`select coalesce(view::text, '{}') from sheets where linked_key='${k}'`)
  const views = { content: viewOf('linked_content'), design: viewOf(designKey) }
  // A task on both the Content and the Design sheet, for B2.
  const shared = sql(`select t.id from tasks t where t.dropped_at is null and t.status <> 'publish'
    and exists (select 1 from task_spaces x join team_spaces s on s.id=x.space_id where x.task_id=t.id and s.key='design')
    and exists (select 1 from task_spaces x join team_spaces s on s.id=x.space_id where x.task_id=t.id and s.key='content') limit 1`)
  const email = sql(`select email from members where id='${ADMIN_ID}'`)
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1000 } })
  await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  const p = await ctx.newPage()
  await p.addLocatorHandler(p.locator('[data-hours-later]'), b => b.click())
  p.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null
  const want = n => !only || only.includes(n)
  const order = () => p.$$eval('[data-sheet-grid] [data-col-head]', hs => hs.map(h => h.dataset.colHead))
  try {
    if (want('blank')) await audit(p, 'blank', `/spaces/content?view=sheet&tab=${s.s}`, async pg => pg.locator(`[data-blank-sheet] [data-cell="${s.rows[1]}|${s.cols[0]}"]`), '[data-blank-sheet]')
    if (want('content')) await audit(p, 'content', `/spaces/content?view=sheet&tab=${idOf('linked_content')}`, async pg => pg.locator('[data-sheet-grid] [data-row^="k:"] [data-col="title"]').first(), '[data-sheet-grid] [data-row^="k:"]')
    if (want('design')) {
      const cellOf = async pg => shared && (await pg.locator(`[data-sheet-grid] [data-row="k:${shared}"] [data-col="title"]`).count())
        ? pg.locator(`[data-sheet-grid] [data-row="k:${shared}"] [data-col="title"]`) : pg.locator('[data-sheet-grid] [data-row^="k:"] [data-col="title"]').first()
      const k = await audit(p, 'design', `/spaces/design?view=sheet&tab=${idOf(designKey)}`, cellOf, '[data-sheet-grid] [data-row^="k:"]')
      // B2: the Design sheet's formatting is its own.
      const task = k.split('|')[0].replace(/^k:/, '')
      const where = sql(`select string_agg(distinct s.linked_key, ',') from sheet_formats f join sheets s on s.id=f.sheet_id where f.row_key='${task}' and f.updated_at >= '${started}'`)
      ok(where === designKey, 'B2: the Design sheet saves its formatting on its own sheet', where)
      console.log('B2')
      // B2: a filter on the Design sheet leaves the Content sheet unfiltered.
      await p.locator(`[data-cell="${k}"]`).click({ position: { x: 6, y: 8 } })
      await tb(p, 'filter').click(); await p.waitForTimeout(1500)
      const dv = JSON.parse(viewOf(designKey) || '{}'), cv = JSON.parse(viewOf('linked_content') || '{}')
      ok(!!dv.filterArea, 'B2: the filter is on the Design sheet')
      ok(JSON.stringify(cv.filterArea ?? null) === JSON.stringify(JSON.parse(views.content).filterArea ?? null), 'B2: the Content sheet is unchanged')
      await tb(p, 'filter').click(); await p.waitForTimeout(1500)
      if (shared && k === `k:${shared}|title`) {
        await p.goto(`${BASE}/spaces/content?view=sheet&tab=${idOf('linked_content')}`); await p.waitForSelector('[data-sheet-grid] [data-row^="k:"]', { timeout: 40000 }); await p.waitForTimeout(1500)
        const c = p.locator(`[data-sheet-grid] [data-row="k:${shared}"] [data-col="title"]`)
        if (await c.count()) ok(!/255, 255, 0/.test(await c.evaluate(el => getComputedStyle(el).backgroundColor)), 'B2: the same task on the Content sheet has no fill')
        await shot(p, 'b2-content')
      }
      // T029: a row resized by hand on the Design sheet keeps its height there, under the Design sheet's key;
      // the same task's row on the Content sheet is untouched.
      if (shared) {
        console.log('B2 row heights')
        const designUrl = `${BASE}/spaces/design?view=sheet&tab=${idOf(designKey)}`, contentUrl = `${BASE}/spaces/content?view=sheet&tab=${idOf('linked_content')}`
        const hOf = k => sql(`select coalesce(height::text,'') from linked_row_heights where sheet_kind='${k}' and task_id='${shared}'`)
        const contentH0 = hOf('linked_content')
        const rowH = pg => pg.locator(`[data-cell="k:${shared}|rowNo"]`).evaluate(e => Math.round(e.getBoundingClientRect().height))
        await p.goto(designUrl); await p.waitForSelector(`[data-cell="k:${shared}|rowNo"]`, { timeout: 40000 }); await p.waitForTimeout(1500)
        const no = p.locator(`[data-cell="k:${shared}|rowNo"]`)
        await no.click(); await no.click({ button: 'right' })
        await p.locator('[data-cell-menu] [data-item="resizeRow"], [data-cell-menu] [data-menu-item="resizeRow"]').first().click()
        await p.fill('[data-resize-dialog] input[name="size"]', '60')
        await p.click('[data-resize-dialog] button.is-go')
        await p.waitForTimeout(1800)
        ok(hOf(designKey) === '60', 'T029: a resized row is saved under the Design sheet', hOf(designKey) || '(none)')
        await p.reload(); await p.waitForSelector(`[data-cell="k:${shared}|rowNo"]`, { timeout: 40000 }); await p.waitForTimeout(1500)
        const hd = await rowH(p)
        ok(Math.abs(hd - 60) <= 2, 'T029: and keeps its height after reload', `${hd}px`)
        ok(hOf('linked_content') === contentH0, 'T029: the Content sheet\'s saved height is unchanged')
        await p.goto(contentUrl); await p.waitForSelector('[data-sheet-grid] [data-row^="k:"]', { timeout: 40000 }); await p.waitForTimeout(1500)
        if (await p.locator(`[data-cell="k:${shared}|rowNo"]`).count()) {
          const hc = await rowH(p)
          ok(contentH0 ? Math.abs(hc - Number(contentH0)) <= 2 : hc < 50, 'T029: the same task\'s row on the Content sheet keeps its own height', `${hc}px`)
        }
        sql(`delete from linked_row_heights where sheet_kind='${designKey}' and task_id='${shared}'`)
      }
    }
    if (want('mytasks')) await audit(p, 'mytasks', '/me?view=sheet', async pg => pg.locator('[data-task-sheet] [data-col="title"][data-cell]:not([data-cell^="g:"])').first(), '[data-task-sheet] [data-sheet-grid]')
    // B5: undo and redo a column move.
    for (const [name, url, ready] of [['content', `/spaces/content?view=sheet&tab=${idOf('linked_content')}`, '[data-sheet-grid] [data-row^="k:"]'], ['mytasks', '/me?view=sheet', '[data-task-sheet] [data-sheet-grid]']]) {
      if (!want('undo') && only) continue
      console.log(`B5 ${name}`)
      await p.goto(BASE + url); await p.waitForSelector(ready, { timeout: 40000 }); await p.waitForTimeout(1800)
      const o1 = await order(); const a = o1[1], c = o1[3]
      await p.locator(`[data-col-head="${c}"]`).dragTo(p.locator(`[data-col-head="${a}"]`), { targetPosition: { x: 5, y: 10 } })
      await p.waitForTimeout(1500)
      const o2 = await order()
      ok(o2.join() !== o1.join(), `${name}: the column moved`)
      await p.locator('[data-sheet-grid] [data-row^="k:"] [data-col="title"], [data-task-sheet] [data-col="title"][data-cell]:not([data-cell^="g:"])').first().click({ position: { x: 6, y: 8 } })
      await p.keyboard.press('Control+z'); await p.waitForTimeout(1800)
      ok((await order()).join() === o1.join(), `${name}: Ctrl+Z puts it back`)
      await p.keyboard.press('Control+y'); await p.waitForTimeout(1800)
      ok((await order()).join() === o2.join(), `${name}: Ctrl+Y moves it again`)
      await p.keyboard.press('Control+z'); await p.waitForTimeout(1800)
      ok((await order()).join() === o1.join(), `${name}: and back (left as it was)`)
    }
    ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' / '))
  } catch (e) { fail++; console.log('  ✗ ERROR', String(e).slice(0, 300)) }
  finally {
    sql(`delete from sheet_formats where updated_by='${ADMIN_ID}' and updated_at >= '${started}'`)
    if (shared && designKey) sql(`delete from linked_row_heights where sheet_kind='${designKey}' and task_id='${shared}'`)
    sql(`delete from sheet_cells where sheet_id='${s.s}'; delete from sheet_rows where sheet_id='${s.s}'; delete from sheet_cols where sheet_id='${s.s}'; delete from sheets where id='${s.s}'`)
    await browser.close()
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
