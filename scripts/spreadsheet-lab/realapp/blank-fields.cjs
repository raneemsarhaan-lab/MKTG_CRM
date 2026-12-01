/**
 * Spec 028 on the running app: a blank tab in the Content Space uses fields
 * without linking, and Create task turns one row into a task labelled
 * "From sheet".
 *   node scripts/spreadsheet-lab/realapp/blank-fields.cjs [base]
 * Seeds a blank tab in the Content Space's workbook (Title and Notes columns,
 * three titled rows), then: adds Stage, Type and Channels from ＋ with no link
 * step; picks values on a plain row (kept on the row after a reload); Create
 * task from the row menu (only that row is linked, the task carries the
 * values and its origin); the card and panel label; Filters › Source; undo
 * deletes the untouched task; Unlink keeps the task. Everything it made is
 * removed at the end.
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

const SPACE = sql(`select id from team_spaces where key='content' and archived_at is null`)
const CHANNELS = sql(`select id from task_fields where retired_at is null and kind='multi' and name_en='Channels' limit 1`)

function seed() {
  // The Content Space keeps the Content workbook (spec 026): its blank tabs live in the Content folder.
  const folder = sql(`select id from sheet_folders where kind='content' limit 1`)
  const name = `Plan lab ${Math.floor(Math.random() * 1e6)}`
  const sheet = sql(`insert into sheets (id, folder_id, kind, name, position, row_count, col_count, view) values (gen_random_uuid(), '${folder}', 'blank', '${name}', 90, 12, 2, '{"look":"grid"}') returning id`)
  sql(`insert into sheet_rows (id, sheet_id, position) select gen_random_uuid(), '${sheet}', g from generate_series(1, 12) g`)
  sql(`insert into sheet_cols (id, sheet_id, position) select gen_random_uuid(), '${sheet}', g from generate_series(1, 2) g`)
  const rows = [['Title', 'Notes'], ['Lab launch teaser', 'first'], ['Lab behind the scenes', 'second'], ['Lab recap', 'third']]
  const values = rows.flatMap((row, r) => row.map((v, c) => `(${r + 1}, ${c + 1}, '${q(v)}')`)).join(',')
  sql(`insert into sheet_cells (sheet_id, row_id, col_id, value) select '${sheet}', r.id, c.id, v.val
       from (values ${values}) as v(rp, cp, val) join sheet_rows r on r.sheet_id='${sheet}' and r.position=v.rp join sheet_cols c on c.sheet_id='${sheet}' and c.position=v.cp`)
  return { folder, sheet, name, rows: sql(`select id from sheet_rows where sheet_id='${sheet}' order by position`).split('\n') }
}
async function login(browser, opts = {}) {
  const email = sql(`select email from members where id='${ADMIN_ID}'`)
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, ...opts })
  const r = await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  if (!r.ok()) throw new Error(`login: ${r.status()}`)
  const page = await ctx.newPage()
  await page.addLocatorHandler(page.locator('[data-hours-later]'), b => b.click())
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  return { ctx, page }
}
const taskMap = sheet => JSON.parse(sql(`select coalesce(task_map::text, 'null') from sheets where id='${sheet}'`))
const colOf = (sheet, f) => Object.entries(taskMap(sheet)?.fields ?? {}).find(([, x]) => x === f)?.[0]
const cell = (page, rowId, colId) => page.locator(`[data-blank-sheet] [data-cell="${rowId}|${colId}"]`)
const saved = page => page.waitForSelector('[data-save-status="saved"]', { timeout: 20000 })
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }

async function addField(page, f) {
  await page.click('[data-blank-sheet] [data-add-field]')
  await page.waitForSelector('[data-sheet-menu]')
  await page.click(`[data-sheet-menu] [data-menu-item="${f}"]`)
  await page.waitForTimeout(800)
}
async function pick(page, rowId, colId, label) {
  await cell(page, rowId, colId).dblclick()
  await page.waitForSelector('[data-sheet-menu]')
  await page.click(`[data-sheet-menu] [role="menuitem"]:has-text("${label}")`)
  await page.waitForTimeout(600)
}
async function rowMenu(page, rowId, item) {
  // One row selected first: a right-click inside a larger selection keeps it (and the menu acts on every row).
  await page.locator(`[data-blank-sheet] [data-row="${rowId}"] .fx-sheet-td`).first().click()
  await page.locator(`[data-blank-sheet] [data-row="${rowId}"] .fx-sheet-td`).first().click({ button: 'right' })
  await page.waitForSelector('[data-cell-menu]')
  const it = page.locator(`[data-cell-menu] [role="menuitem"]:has-text("${item}")`)
  if (!(await it.count())) console.log('    menu:', (await page.locator('[data-cell-menu] [role="menuitem"]').allInnerTexts()).join(' | ').replace(/\n/g, ' '))
  await it.click({ timeout: 5000 })
}

;(async () => {
  const s = seed()
  const made = []
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  try {
    const { page } = await login(browser)
    const open = async () => {
      await page.goto(`${BASE}/spaces/content?view=sheet&tab=${s.sheet}`)
      await page.waitForSelector('[data-blank-sheet]', { timeout: 30000 })
      await page.waitForTimeout(1200)
    }
    await open()

    console.log('US1 · fields without linking')
    await page.click('[data-blank-sheet] [data-add-field]')
    await page.waitForSelector('[data-sheet-menu]')
    const menuText = await page.locator('[data-sheet-menu]').innerText()
    ok(/Board fields/i.test(menuText) && /Library fields/i.test(menuText), '＋ groups Board fields and Library fields')
    ok(!/Choose the Task column|Task column/i.test(menuText), 'no "link first" step in ＋')
    ok(await page.locator(`[data-sheet-menu] [data-menu-item="f:${CHANNELS}"]`).count() === 1, 'Channels (a library field) is offered')
    await page.keyboard.press('Escape')
    await addField(page, 'stage')
    await addField(page, 'type')
    await addField(page, `f:${CHANNELS}`)
    await saved(page)
    const map = taskMap(s.sheet)
    ok(map && map.taskCol === null && Object.keys(map.fields).length === 3, 'the sheet has field columns and no Task column', JSON.stringify(map))
    ok(sql(`select count(*) from sheet_rows where sheet_id='${s.sheet}' and task_id is not null`) === '0', 'nothing is linked')
    const stageCol = colOf(s.sheet, 'stage'), typeCol = colOf(s.sheet, 'type'), chCol = colOf(s.sheet, `f:${CHANNELS}`)

    // A plain row's values, with the fields' controls.
    await pick(page, s.rows[1], stageCol, 'C-In Progress')
    await pick(page, s.rows[1], typeCol, 'Post')
    await pick(page, s.rows[1], chCol, 'Instagram')
    await pick(page, s.rows[1], chCol, 'TikTok')
    await saved(page)
    const v = (c) => sql(`select coalesce((select value from sheet_cells where row_id='${s.rows[1]}' and col_id='${c}'), '')`)
    ok(v(stageCol) === 'c-prog', 'Stage on a plain row keeps the stage id', v(stageCol))
    ok(v(typeCol) === 'Post', 'Type on a plain row keeps the type', v(typeCol))
    ok(v(chCol) === 'instagram\u001ftiktok', 'Channels keeps both options on the row', JSON.stringify(v(chCol)))
    // Typed text in a library field is read by the field's rules (a click opens the control; the keyboard types).
    const titleCol = sql(`select id from sheet_cols where sheet_id='${s.sheet}' order by position limit 1`)
    const toCh = async rowId => { await cell(page, rowId, titleCol).click(); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight') }
    await toCh(s.rows[2])
    await page.keyboard.type('Facebook, X'); await page.keyboard.press('Enter')
    await saved(page)
    ok(sql(`select value from sheet_cells where row_id='${s.rows[2]}' and col_id='${chCol}'`) === 'facebook\u001fx', 'typed "Facebook, X" is stored as the options')
    await toCh(s.rows[3])
    await page.keyboard.type('Carrier pigeon'); await page.keyboard.press('Enter')
    await page.waitForTimeout(1200)
    ok(sql(`select count(*) from sheet_cells where row_id='${s.rows[3]}' and col_id='${chCol}'`) === '0', 'a value that isn\'t an option is refused')
    await open()
    const shown = await cell(page, s.rows[1], chCol).innerText()
    ok(/Instagram/.test(shown) && /TikTok/.test(shown), 'after a reload the cell shows Instagram and TikTok', shown.replace(/\n/g, ' '))
    ok(/In Progress/.test(await cell(page, s.rows[1], stageCol).innerText()), 'the Stage cell shows the stage')
    await shot(page, '01-fields-plain-rows')
    // Data › Task fields: the drawer lists library fields and needs no Task column.
    await page.click('[data-mb="data"]'); await page.click('[data-mb-data] [role="menuitem"]:has-text("Task fields")')
    const drawerSel = '[data-fields-drawer]:not([data-columns-panel])'
    await page.waitForSelector(drawerSel)
    const dr = await page.locator(drawerSel).innerText()
    ok(/Rows link one at a time/.test(dr) && /Channels/.test(dr), 'the Fields drawer: rows link one at a time; library fields listed')
    ok(await page.locator(`${drawerSel} [data-field-switch="f:${CHANNELS}"][aria-checked="true"]`).count() === 1, 'Channels is switched on in the drawer')
    await page.click(`${drawerSel} [data-fields-close]`)

    console.log('US2 · Create task on one row')
    await rowMenu(page, s.rows[1], 'Create task in')
    await page.waitForTimeout(2500)
    const tid = sql(`select coalesce(task_id::text, '') from sheet_rows where id='${s.rows[1]}'`)
    ok(!!tid, 'the row is linked to a new task')
    if (tid) made.push(tid)
    ok(sql(`select count(*) from sheet_rows where sheet_id='${s.sheet}' and task_id is not null`) === '1', 'only that row is linked')
    const t = tid ? sql(`select name || '|' || status || '|' || coalesce(content_type_label,'') || '|' || coalesce(from_sheet_id::text,'') || '|' || coalesce(from_row_id::text,'') || '|' || coalesce(from_sheet_name,'') from tasks where id='${tid}'`).split('|') : []
    ok(t[0] === 'Lab launch teaser', 'the task takes the row\'s title', t[0])
    ok(t[2] === 'Post', 'the task takes the Type', t[2])
    ok(t[1] === 'c-prog', 'the task moved to the row\'s Stage', t[1])
    ok(t[3] === s.sheet && t[4] === s.rows[1] && t[5] === s.name, 'the task records its sheet, row and sheet name')
    ok(sql(`select coalesce(value::text,'') from task_field_values where task_id='${tid}' and field_id='${CHANNELS}'`) === '["instagram", "tiktok"]', 'Channels went to the task')
    ok(sql(`select count(*) from task_spaces where task_id='${tid}' and space_id='${SPACE}'`) === '1', 'the task is in the Content Space')
    const toast = await page.locator('[role="status"], .fx-sheet-toast, [data-sheet-toast]').allInnerTexts().catch(() => [])
    ok(toast.some(x => /Task created in/.test(x)), 'the note says where it was created', toast.join(' | ').slice(0, 120))
    await shot(page, '02-row-task-created')

    // A linked row's field cell is the task's: a change goes to the task.
    await pick(page, s.rows[1], typeCol, 'Reel')
    await page.waitForTimeout(1500)
    ok(sql(`select content_type_label from tasks where id='${tid}'`) === 'Reel', 'a linked row\'s Type cell changes the task')

    console.log('From sheet label and filter')
    await page.goto(`${BASE}/spaces/content?view=board&task=${tid}`)
    await page.waitForSelector(`[data-from-sheet="${s.sheet}"]`, { timeout: 30000 })
    ok(await page.locator(`[data-card-title]:has-text("Lab launch teaser") ~ div [data-from-sheet="${s.sheet}"]`).count() >= 1 || await page.locator(`[data-from-sheet="${s.sheet}"]`).count() >= 1, 'the card says From sheet')
    const panelLink = page.locator(`a[data-from-sheet="${s.sheet}"]`)
    await panelLink.waitFor({ timeout: 15000 })
    ok(/From sheet · Plan lab/.test(await panelLink.innerText()) && /row 2/.test(await panelLink.innerText()), 'the panel label names the sheet and row', (await panelLink.innerText()).replace(/\n/g, ' '))
    ok(/\/sheets\/.+sheet=.+cell=/.test(await panelLink.getAttribute('href')), 'the panel label links to the sheet at the row')
    await shot(page, '03-board-label')
    await page.goto(`${BASE}/spaces/content?view=board&src=sheet`)
    await page.waitForSelector('[data-card-title]', { timeout: 30000 })
    const titles = await page.locator('[data-card-title]').allInnerTexts()
    ok(titles.length >= 1 && titles.includes('Lab launch teaser') && (await page.locator('[data-from-sheet]').count()) === titles.length, 'Filters › Source › From a sheet shows only sheet tasks', `${titles.length} cards`)

    console.log('Undo and Unlink')
    await open()
    await rowMenu(page, s.rows[2], 'Create task in')
    await page.waitForTimeout(2500)
    const tid2 = sql(`select coalesce(task_id::text, '') from sheet_rows where id='${s.rows[2]}'`)
    ok(!!tid2, 'a second row becomes a task')
    if (tid2) made.push(tid2)
    await page.click('[data-undo]'); await page.waitForTimeout(2500)
    ok(sql(`select coalesce(task_id::text, '') from sheet_rows where id='${s.rows[2]}'`) === '', 'undo unlinks the row')
    ok(sql(`select count(*) from tasks where id='${tid2}'`) === '0', 'undo deletes the untouched task')
    await rowMenu(page, s.rows[1], 'Unlink')
    await saved(page)
    ok(sql(`select coalesce(task_id::text, '') from sheet_rows where id='${s.rows[1]}'`) === '', 'Unlink clears the row\'s link')
    ok(sql(`select count(*) from tasks where id='${tid}'`) === '1', 'the task stays on the board')
    ok(sql(`select value from sheet_cells where row_id='${s.rows[1]}' and col_id='${typeCol}'`) === 'Reel', 'the row keeps the task\'s last values')

    console.log('Rename keeps the label current')
    await page.locator(`[data-sheet-tab]:has-text("${s.name}")`).dblclick()
    await page.fill('[data-tab-rename]', `${s.name} v2`)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(2000)
    ok(sql(`select from_sheet_name from tasks where id='${tid}'`) === `${s.name} v2`, 'renaming the tab renames the task\'s From sheet label')

    console.log('Phone')
    const phone = await login(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    await phone.page.goto(`${BASE}/spaces/content?view=board&task=${tid}`)
    await phone.page.waitForSelector(`[data-from-sheet="${s.sheet}"]`, { timeout: 30000 })
    const over = await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    ok(over <= 1, 'the panel fits a phone', `${over}px`)
    await shot(phone.page, '04-phone-panel')
  } finally {
    await browser.close()
    for (const id of made) sql(`delete from tasks where id='${id}'`)
    sql(`delete from sheets where id='${s.sheet}'`)
  }
  const real = errors.filter(e => !/hydrat|ResizeObserver/i.test(e))
  ok(real.length === 0, 'no page errors', real.slice(0, 3).join(' | '))
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
