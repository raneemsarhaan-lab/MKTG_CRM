/**
 * Spec 030 on the running app: every sheet in the Google Sheets look.
 *   node scripts/spreadsheet-lab/realapp/all-sheets-look.cjs [base]
 * For the Content sheet, the Design sheet, My tasks and a seeded blank tab
 * (grid look, then Content look):
 * - the grid is .is-google, with a letters band and 25 px rows;
 * - the frozen first column starts where the row numbers end (also at 125 % zoom);
 * - nothing scrolls sideways.
 * My tasks: plain headings, ≥ 25 rows visible, a group folds and unfolds.
 * Blank tab: a saved height stays, a bold-only row stays 25 px, a wrapped cell
 * grows its row.
 * Brand page: Brand · Assets · Settings are in the one header row (≤ 50 px at
 * 1440 and 1180 px), no sideways scroll on a phone, Assets opens.
 * The seeded tab is removed at the end. SHOTS=<dir> saves screenshots.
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
  const s = sql(`insert into sheets (id, folder_id, kind, name, position, row_count, col_count, view) values (gen_random_uuid(), '${folder}', 'blank', 'Look audit', 97, 12, 4, '{"look":"grid"}') returning id`)
  sql(`insert into sheet_rows (id, sheet_id, position) select gen_random_uuid(), '${s}', g from generate_series(1, 12) g`)
  sql(`insert into sheet_cols (id, sheet_id, position) select gen_random_uuid(), '${s}', g from generate_series(1, 4) g`)
  const rows = sql(`select id from sheet_rows where sheet_id='${s}' order by position`).split('\n'), cols = sql(`select id from sheet_cols where sheet_id='${s}' order by position`).split('\n')
  const vals = [['Title', 'Channel', 'Owner', 'Notes'], ['Ramadan teaser', 'Instagram', 'Lina', 'draft'], ['A much longer line of text that will wrap in its cell', 'TikTok', 'Mona', ''], ['Recap', 'LinkedIn', 'Sara', '']]
  sql(`insert into sheet_cells (sheet_id, row_id, col_id, value) select '${s}', r.id, c.id, v.val from (values ${vals.flatMap((row, i) => row.map((x, j) => `(${i + 1},${j + 1},'${x}')`)).join(',')}) v(rp,cp,val) join sheet_rows r on r.sheet_id='${s}' and r.position=v.rp join sheet_cols c on c.sheet_id='${s}' and c.position=v.cp`)
  // Row 2 is bold only; row 3 is wrapped; row 5 has a height set by hand.
  sql(`insert into sheet_formats (sheet_id, row_key, col_key, style) values ('${s}', '${rows[1]}', '${cols[0]}', '{"b": true}'), ('${s}', '${rows[2]}', '${cols[0]}', '{"wrap": true}')`)
  sql(`update sheet_rows set height = 60 where id='${rows[4]}'`)
  return { s, rows, cols }
}

/** The grid's look: class, letters, a plain row's height, the frozen column against the gutter, sideways overflow. */
const gridLook = (p, scope, rowSel) => p.evaluate(([scope, rowSel]) => {
  const g = document.querySelector(`${scope} [data-sheet-grid]`) || document.querySelector('[data-sheet-grid]')
  const row = rowSel ? g.querySelector(rowSel) : null
  const no = row?.querySelector('.is-frozen-no')?.getBoundingClientRect()
  const first = row?.querySelector('.is-frozen-title, [data-col]:not([data-col="rowNo"])')?.getBoundingClientRect()
  return {
    google: g.classList.contains('is-google'),
    // Letters: a letters band, or (a blank tab's grid look) headings that are the letters themselves.
    letters: !!g.querySelector('[data-letter]') || !!g.querySelector('.is-lettered') || [...g.querySelectorAll('[data-col-head]')].slice(0, 2).map(h => h.textContent.trim()).join() === 'A,B',
    rowH: row ? Math.round(row.getBoundingClientRect().height) : null,
    gap: no && first ? Math.round(first.left - no.right) : null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
}, [scope, rowSel])

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const s = seed()
  const idOf = k => sql(`select id from sheets where linked_key='${k}'`)
  const design = sql(`select 'tasks:space:' || id from team_spaces where key='design'`)
  const brand = sql(`select id from brands order by name limit 1`)
  const email = sql(`select email from members where id='${ADMIN_ID}'`)
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  const p = await ctx.newPage()
  await p.addLocatorHandler(p.locator('[data-hours-later]'), b => b.click())
  p.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  try {
    for (const [name, url, ready, rowSel] of [
      ['Content', `/spaces/content?view=sheet&tab=${idOf('linked_content')}`, '[data-sheet-grid] [data-row^="k:"]', '[data-row^="k:"]'],
      ['Design', `/spaces/design?view=sheet&tab=${idOf(design)}`, '[data-sheet-grid] [data-row^="k:"]', '[data-row^="k:"]'],
      ['My tasks', '/me?view=sheet', '[data-task-sheet] [data-sheet-grid]', '[data-row^="t:"]'],
    ]) {
      console.log(name)
      await p.goto(BASE + url); await p.waitForSelector(ready, { timeout: 40000 }); await p.waitForTimeout(1800)
      const l = await gridLook(p, '', rowSel)
      ok(l.google && l.letters, 'Google look with letters')
      ok(l.rowH !== null && Math.abs(l.rowH - 25) <= 1, '25 px rows', `${l.rowH}`)
      ok(l.gap !== null && Math.abs(l.gap) <= 1, 'the first column starts at the row numbers', `${l.gap}`)
      ok(l.overflow <= 0, 'no sideways scroll', `${l.overflow}`)
      await shot(p, `look-${name.replace(/\s/g, '')}`)
      if (name === 'My tasks') {
        const heads = await p.$$eval('[data-task-sheet] [data-col-head]', hs => hs.filter(h => h.querySelector('svg, .fx-fd-glyph, [data-field-glyph]')).length)
        ok(heads === 0, 'headings are names only (no icons)')
        // SC-001: with the alerts banner put away ("Not now"), as people see the page after their first visit.
        const later = p.getByRole('button', { name: 'Not now' })
        if (await later.count()) { await later.first().click(); await p.waitForTimeout(500) }
        const visible = await p.$$eval('[data-task-sheet] [data-sheet-grid] [data-row]', rs => rs.filter(r => { const b = r.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight }).length)
        const all = await p.locator('[data-task-sheet] [data-sheet-grid] [data-row]').count()
        ok(visible >= Math.min(25, all), '≥ 25 rows visible at 1440 × 900', `${visible} of ${all}`)
        const fold = p.locator('[data-group-fold]').first()
        if (await fold.count()) {
          const before = await p.locator('[data-task-sheet] [data-row^="t:"]').count()
          await fold.click(); await p.waitForTimeout(500)
          const shut = await p.locator('[data-task-sheet] [data-row^="t:"]').count()
          ok(shut < before && (await fold.innerText()).trim() === '+', 'a group folds, its box shows +', `${before} → ${shut}`)
          await fold.click(); await p.waitForTimeout(500)
          ok(await p.locator('[data-task-sheet] [data-row^="t:"]').count() === before, 'and unfolds')
        } else ok(true, 'no groups to fold (skipped)')
        ok(await p.getByText('My notes is yours alone').count() > 0, 'the My notes note is still above the grid')
      }
      // The frozen column also lines up at 125 % zoom.
      if (name === 'Content') {
        await p.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:sheet-zoom', { detail: { z: 1.25 } })))
        await p.waitForTimeout(600)
        const z = await gridLook(p, '', rowSel)
        ok(z.gap !== null && Math.abs(z.gap) <= 2, 'and at 125 % zoom', `${z.gap}`)
        await p.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:sheet-zoom', { detail: { z: 1 } })))
      }
    }

    console.log('Blank tab')
    await p.goto(`${BASE}/spaces/content?view=sheet&tab=${s.s}`); await p.waitForSelector('[data-blank-sheet]', { timeout: 40000 }); await p.waitForTimeout(1800)
    const h = i => p.locator(`[data-blank-sheet] [data-row="${s.rows[i]}"]`).first().evaluate(r => Math.round(r.getBoundingClientRect().height))
    const bl = await gridLook(p, '[data-blank-sheet]', `[data-row="${s.rows[3]}"]`)
    ok(bl.google && bl.letters, 'Google look with letters')
    ok(Math.abs(await h(3) - 25) <= 1, 'plain rows are 25 px', `${await h(3)}`)
    ok(Math.abs(await h(1) - 25) <= 1, 'a bold-only row stays 25 px', `${await h(1)}`)
    ok(await h(2) > 30, 'a wrapped cell grows its row', `${await h(2)}`)
    ok(Math.abs(await h(4) - 60) <= 1, 'a height set by hand stays', `${await h(4)}`)
    ok(bl.overflow <= 0, 'no sideways scroll')
    await shot(p, 'look-blank-grid')
    sql(`update sheets set view = '{"look":"content"}' where id='${s.s}'`)
    await p.reload(); await p.waitForSelector('[data-blank-sheet]', { timeout: 40000 }); await p.waitForTimeout(1800)
    const names = await p.$$eval('[data-blank-sheet] [data-col-head]', hs => hs.map(h => ({ letter: h.dataset.letter ?? '', text: h.textContent.trim() })))
    ok(names.some(n => n.letter === 'A' && /Title/.test(n.text)), 'Content look: letter A above the name "Title"', JSON.stringify(names.slice(0, 2)))
    await shot(p, 'look-blank-content')

    console.log('Brand page')
    for (const w of [1440, 1180]) {
      await p.setViewportSize({ width: w, height: 900 })
      await p.goto(`${BASE}/brands/${brand}`); await p.waitForSelector('[data-simple-head]', { timeout: 40000 }); await p.waitForTimeout(1500)
      const hd = await p.evaluate(() => { const r = document.querySelector('.fx-sh1').getBoundingClientRect(); const sw = document.querySelector('.fx-sh1 [data-brand-sections]'); return { h: Math.round(r.height), inRow: !!sw, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth } })
      ok(hd.inRow && hd.h <= 50, `${w} px: Brand · Assets · Settings in the one header row`, `${hd.h} px`)
      ok(hd.overflow <= 0, `${w} px: no sideways scroll`)
      if (w === 1440) await shot(p, 'look-brand')
    }
    await p.setViewportSize({ width: 390, height: 844 })
    await p.reload(); await p.waitForSelector('[data-simple-head]', { timeout: 40000 }); await p.waitForTimeout(1500)
    ok(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, 'phone: no sideways scroll')
    await shot(p, 'look-brand-phone')
    await p.setViewportSize({ width: 1440, height: 900 })
    await p.locator('[data-brand-section="assets"]').click()
    await p.waitForURL(/\/assets/, { timeout: 15000 }).catch(() => {})
    ok(/\/brands\/[^/]+\/assets/.test(p.url()), 'Assets opens from the switch')
    ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' / '))
  } catch (e) { fail++; console.log('  ✗ ERROR', String(e).slice(0, 300)) }
  finally {
    sql(`delete from sheet_formats where sheet_id='${s.s}'; delete from sheet_cells where sheet_id='${s.s}'; delete from sheet_rows where sheet_id='${s.s}'; delete from sheet_cols where sheet_id='${s.s}'; delete from sheets where id='${s.s}'`)
    await browser.close()
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
