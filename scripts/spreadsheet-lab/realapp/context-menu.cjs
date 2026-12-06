/**
 * Spec 029 US3 on the running app: the sheet's right-click menus look and are
 * ordered like Google Sheets (contracts/ui.md).
 *   node scripts/spreadsheet-lab/realapp/context-menu.cjs [base]
 * On the Content sheet: the cell, row-number and column-letter menus (lines in
 * order, icons, shortcuts, a greyed line's reason on hover), Paste special's
 * submenu, Filter by cell value then Remove filter, Show edit history. On a
 * seeded blank tab: the same look and order, with Create task on top of the
 * row menu. The blank tab is removed at the end. SHOTS=<dir> saves screenshots.
 */
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const BASE = process.argv[2] || 'http://localhost:3000'
const DB = process.env.DATABASE_URL || 'postgresql://momentum:momentum@localhost:5432/momentum'
const sql = q => execSync(`psql "${DB}" -v ON_ERROR_STOP=1 -qAt`, { input: q.replace(/\s+/g, ' ') }).toString().trim()
const ADMIN_ID = sql(`select id from members where access='admin' and password_hash is not null order by created_at limit 1`)
const SHOTS = process.env.SHOTS || null
let pass = 0, fail = 0
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log(`  ✓ ${name} ${extra}`) } else { fail++; console.log(`  ✗ ${name} ${extra}`) } }
const errors = []
const q = s => s.replace(/'/g, "''")

function seed() {
  const folder = sql(`select id from sheet_folders where kind='content' limit 1`)
  const name = `Menu lab ${Math.floor(Math.random() * 1e6)}`
  const sheet = sql(`insert into sheets (id, folder_id, kind, name, position, row_count, col_count, view) values (gen_random_uuid(), '${folder}', 'blank', '${name}', 91, 8, 2, '{"look":"grid"}') returning id`)
  sql(`insert into sheet_rows (id, sheet_id, position) select gen_random_uuid(), '${sheet}', g from generate_series(1, 8) g`)
  sql(`insert into sheet_cols (id, sheet_id, position) select gen_random_uuid(), '${sheet}', g from generate_series(1, 2) g`)
  const rows = [['Title', 'Kind'], ['Menu one', 'Post'], ['Menu two', 'Reel'], ['Menu three', 'Post']]
  const values = rows.flatMap((row, r) => row.map((v, c) => `(${r + 1}, ${c + 1}, '${q(v)}')`)).join(',')
  sql(`insert into sheet_cells (sheet_id, row_id, col_id, value) select '${sheet}', r.id, c.id, v.val
       from (values ${values}) as v(rp, cp, val) join sheet_rows r on r.sheet_id='${sheet}' and r.position=v.rp join sheet_cols c on c.sheet_id='${sheet}' and c.position=v.cp`)
  return {
    sheet, name,
    rows: sql(`select id from sheet_rows where sheet_id='${sheet}' order by position`).split('\n'),
    cols: sql(`select id from sheet_cols where sheet_id='${sheet}' order by position`).split('\n'),
  }
}
async function login(browser) {
  const email = sql(`select email from members where id='${ADMIN_ID}'`)
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const r = await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  if (!r.ok()) throw new Error(`login: ${r.status()}`)
  const page = await ctx.newPage()
  await page.addLocatorHandler(page.locator('[data-hours-later]'), b => b.click())
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  return { ctx, page }
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const MENU = '[data-cell-menu]'
/** The open menu's lines: key, words, whether it has an icon, its shortcut, greyed, its hover reason; '—' for a divider. */
const lines = page => page.$$eval(`${MENU} > *`, els => els.map(el => {
  if (el.tagName === 'HR') return '—'
  const b = el.querySelector('button')
  if (!b) return null
  return {
    key: b.dataset.item,
    label: (b.querySelector('.fx-sh-mi-lb')?.textContent ?? b.textContent ?? '').trim(),
    icon: !!b.querySelector('.fx-sh-mi-ic svg'),
    kbd: b.querySelector('kbd')?.textContent ?? '',
    off: b.getAttribute('aria-disabled') === 'true',
    why: b.getAttribute('title') ?? '',
  }
}).filter(Boolean))
const keys = ls => ls.map(l => l === '—' ? '—' : l.key)
/** Keys in this order (others may sit between). */
const inOrder = (ls, want) => { const k = keys(ls); let i = 0; for (const w of k) if (w === want[i]) i++; return i === want.length }
const closeMenu = async page => { await page.keyboard.press('Escape'); await page.waitForSelector(MENU, { state: 'detached', timeout: 3000 }).catch(() => {}) }

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const s = seed()
  try {
    const { page } = await login(browser)
    await page.addInitScript(() => { try { localStorage.setItem('momentum.showPublished', '1') } catch {} })

    console.log('Content sheet (linked)')
    await page.goto(`${BASE}/spaces/content?view=sheet`)
    await page.waitForSelector('[data-sheet-grid] [data-row^="k:"]', { timeout: 30000 })
    const rowKey = await page.locator('[data-sheet-grid] [data-row^="k:"]').first().getAttribute('data-row')
    const title = page.locator(`[data-cell="${rowKey}|title"]`)
    await title.click()
    await title.click({ button: 'right' })
    await page.waitForSelector(MENU)
    let ls = await lines(page)
    await shot(page, 'menu-linked-cell')
    ok(inOrder(ls, ['cut', 'copy', 'paste', 'pasteSpecial', '—', 'insertRow', 'insertColLeft', 'insertColRight', '—', 'deleteCol']), 'cell menu opens with Cut, Copy, Paste, Paste special', keys(ls).join(' '))
    ok(inOrder(ls, ['createFilter', 'filterByValue', '—', 'openTask', 'history', '—', 'comment', '—', 'more']), 'then filter, task, comment, View more cell actions')
    ok(ls.filter(l => l !== '—').every(l => l.icon), 'every line has an icon')
    ok(ls.find(l => l.key === 'copy')?.kbd.endsWith('C'), 'Copy shows its shortcut')
    const delCol = ls.find(l => l.key === 'deleteCol')
    ok(delCol?.off && /title/i.test(delCol.why), 'Delete column is greyed on Title with its reason on hover', delCol?.why)
    ok(!(await page.locator(`${MENU} .fx-sh-why:not(.is-tip)`).count()), 'no reason printed as its own line')
    await page.locator(`${MENU} [data-item="pasteSpecial"]`).click()
    await page.waitForSelector(`${MENU} [data-item="pasteValues"]`, { timeout: 3000 }).catch(() => {})
    ls = await lines(page)
    ok(inOrder(ls, ['pasteValues', 'pasteFormats']), 'Paste special opens Values only / Format only')
    await closeMenu(page)

    // Row number menu.
    const no = page.locator(`[data-cell="${rowKey}|rowNo"]`)
    await no.click()
    await no.click({ button: 'right' })
    await page.waitForSelector(MENU)
    ls = await lines(page)
    await shot(page, 'menu-linked-row')
    ok(inOrder(ls, ['cut', 'copy', 'paste', 'pasteSpecial', '—', 'insertRow', 'insertRowBelow', '—', 'deleteRows', 'clear']) && inOrder(ls, ['resizeRow', '—', 'openTask']), 'row menu: clipboard, then Insert 1 row above / below', keys(ls).join(' '))
    await closeMenu(page)

    // Column letter menu.
    const head = page.locator('[data-col-head="title"]')
    await head.click({ button: 'right' })
    await page.waitForSelector(MENU)
    ls = await lines(page)
    await shot(page, 'menu-linked-col')
    ok(inOrder(ls, ['cut', 'copy', 'paste', '—']) && inOrder(ls, ['createFilter', 'sortAsc', 'sortDesc']), 'column menu: clipboard … Create a filter, Sort A→Z, Z→A', keys(ls).join(' '))
    ok(inOrder(ls, ['sortDesc', '—', 'renameCol', 'editField']), 'then Rename column, Edit field…')
    const hide = ls.find(l => l.key === 'hideCol')
    ok(hide?.off && !!hide.why, 'Hide column is greyed on Title with its reason', hide?.why)
    await closeMenu(page)

    // Filter by cell value on a cell that has one.
    const typeCell = page.locator(`[data-row^="k:"] [data-col="type"]`).filter({ hasText: /\S/ }).first()
    const colId = await typeCell.getAttribute('data-col')
    const value = (await typeCell.innerText()).trim()
    // The sheet draws only the rows near the viewport, so a filtered sheet can show more rows than before while
    // holding fewer. What a filter does: every row left has the value, and the sheet gets shorter.
    const height = () => page.evaluate(() => document.querySelector('[data-sheet-grid]')?.closest('.fx-sheet-scroll')?.scrollHeight ?? 0)
    const before = await height()
    await typeCell.click()
    await typeCell.click({ button: 'right' })
    await page.waitForSelector(MENU)
    const fb = page.locator(`${MENU} [data-item="filterByValue"]`)
    if (await fb.count()) {
      await fb.click()
      await page.waitForTimeout(1200)
      const left = await page.$$eval(`[data-sheet-grid] [data-row^="k:"] [data-col="${colId}"]`, els => els.map(e => e.textContent.trim()))
      const after = await height()
      ok(left.length > 0 && left.every(v => v === value) && after < before, `Filter by cell value keeps only rows with "${value}" (${colId})`, `${left.length} rows shown, height ${before} → ${after}`)
      await shot(page, 'menu-linked-filtered')
      // Remove the filter (Create a filter toggles it off), as Data › Remove filter does.
      const anyCell = page.locator('[data-sheet-grid] [data-row^="k:"] [data-col="title"]').first()
      await anyCell.click()
      await anyCell.click({ button: 'right' })
      await page.waitForSelector(MENU)
      ok(/remove filter/i.test(await page.locator(`${MENU} [data-item="createFilter"]`).innerText()), 'with a filter on, the line reads Remove filter')
      await page.locator(`${MENU} [data-item="createFilter"]`).click()
      await page.waitForTimeout(1200)
      ok(await height() >= before, 'removing the filter brings the rows back')
    } else { ok(false, 'Filter by cell value shown on a cell with a value', colId) ; await closeMenu(page) }

    // Show edit history.
    await title.click()
    await title.click({ button: 'right' })
    await page.waitForSelector(MENU)
    await page.locator(`${MENU} [data-item="history"]`).click()
    await page.waitForSelector('.fx-task-activity', { timeout: 15000 }).catch(() => {})
    ok(await page.locator('.fx-task-activity').count() > 0, 'Show edit history opens the task panel with Activity')
    await page.waitForTimeout(800)
    await shot(page, 'menu-linked-history')
    await page.keyboard.press('Escape')

    console.log('Blank tab')
    await page.goto(`${BASE}/spaces/content?view=sheet&tab=${s.sheet}`)
    await page.waitForSelector('[data-blank-sheet]', { timeout: 30000 })
    const r1 = page.locator(`[data-blank-sheet] [data-row="${s.rows[1]}"] .fx-sheet-td`).first()
    await r1.click()
    await r1.click({ button: 'right' })
    await page.waitForSelector(MENU)
    ls = await lines(page)
    await shot(page, 'menu-blank-row')
    ok(inOrder(ls, ['createRow', 'linkRow', '—', 'cut', 'copy', 'paste', 'pasteSpecial', '—', 'insertRowAbove', 'insertRowBelow']), 'row menu: Create task and Link on top, then Google order', keys(ls).join(' '))
    ok(ls.filter(l => l !== '—').every(l => l.icon), 'every line has an icon')
    await closeMenu(page)

    const c = page.locator(`[data-blank-sheet] [data-cell="${s.rows[1]}|${s.cols[1]}"]`)
    await c.click()
    await c.click({ button: 'right' })
    await page.waitForSelector(MENU)
    ls = await lines(page)
    await shot(page, 'menu-blank-cell')
    ok(inOrder(ls, ['cut', 'copy', 'paste', 'pasteSpecial', '—', 'insertRowAbove', 'insertColLeft', 'insertColRight', '—', 'deleteRow', 'deleteCol', '—', 'createFilter', 'filterByValue', '—', 'comment', '—', 'moreCell']), 'cell menu in Google order', keys(ls).join(' '))
    await page.locator(`${MENU} [data-item="filterByValue"]`).click()
    await page.waitForTimeout(1500)
    const shown = await page.locator('[data-blank-sheet] [data-row]').evaluateAll(els => els.map(e => e.textContent ?? '').join('|'))
    ok(/Menu one/.test(shown) && /Menu three/.test(shown) && !/Menu two/.test(shown), 'Filter by cell value keeps the Post rows only')
    await shot(page, 'menu-blank-filtered')
    const view = JSON.parse(sql(`select view::text from sheets where id='${s.sheet}'`))
    ok(view.filterArea && view.filter?.[s.cols[1]]?.values?.[0] === 'Post', 'the filter is saved with the sheet')

    const h = page.locator(`[data-blank-sheet] [data-col-head="${s.cols[0]}"]`)
    await h.click({ button: 'right' })
    await page.waitForSelector(MENU)
    ls = await lines(page)
    await shot(page, 'menu-blank-col')
    ok(inOrder(ls, ['cut', 'copy', 'paste', '—', 'insertColLeft', 'insertColRight', '—', 'deleteCol', 'clear']) && inOrder(ls, ['createFilter', 'sortAsc', 'sortDesc']), 'column menu in Google order', keys(ls).join(' '))
    await closeMenu(page)

    ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' / '))
  } finally {
    sql(`delete from sheet_cells where sheet_id='${s.sheet}'; delete from sheet_rows where sheet_id='${s.sheet}'; delete from sheet_cols where sheet_id='${s.sheet}'; delete from sheets where id='${s.sheet}'`)
    await browser.close()
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
