/**
 * Spec 037 on the running app: sorting and saved views, the ClickUp way.
 *   node scripts/spreadsheet-lab/realapp/sort-and-views.cjs [base]
 * Blocks (ONLY=a,b runs some): see specs/037-sorting-saved-views/quickstart.md.
 * Lab database only (DATABASE_URL). Everything seeded is removed in `finally`; the counts of saved views and
 * members are compared, and every member's old board sorts (Member.board_sorts) must be unchanged.
 * SHOTS=<dir> saves screenshots. ONLY=day-one-before / day-one-after record and compare orders (T037).
 */
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const fs = require('fs')
const BASE = process.argv[2] || 'http://localhost:3000'
const DB = process.env.DATABASE_URL || 'postgresql://momentum:momentum@localhost:5432/momentum'
const sql = q => execSync(`psql "${DB}" -v ON_ERROR_STOP=1 -qAt`, { input: q }).toString().trim()
const SHOTS = process.env.SHOTS || null
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null
const runs = name => (ONLY ? ONLY.has(name) : !name.startsWith('day-one'))
let pass = 0, fail = 0
const ok = async (page, cond, name, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name} ${extra}`); return }
  fail++; console.log(`  ✗ ${name} ${extra}`)
  if (page) await page.screenshot({ path: `${SHOTS ?? require('os').tmpdir()}/fail-037-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png` }).catch(() => {})
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const rnd = () => Math.floor(Math.random() * 1e6)
const ids = s => s.split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x))

const ADMIN = sql(`select email from members where access='admin' and password_hash is not null order by created_at limit 1`)
const ADMIN_ID = sql(`select id from members where email='${ADMIN}'`)
const SUPER = sql(`select email from members where access='superuser' and password_hash is not null order by created_at limit 1`)
const USER = sql(`select email from members where access='user' and password_hash is not null order by created_at limit 1`)
const USER_ID = USER ? sql(`select id from members where email='${USER}'`) : ''
const SUPER_ID = SUPER ? sql(`select id from members where email='${SUPER}'`) : ''
const DIGITAL = sql(`select id from team_spaces where key='digital-media'`)
const BRAND = sql(`select id from brands order by name limit 1`)
const NODE = `space:${DIGITAL}`
const counts = () => sql(`select (select count(*) from saved_views) || '|' || (select count(*) from members) || '|' || (select md5(string_agg(id::text || board_sorts::text, ',' order by id)) from members)`)

/** Seeded tasks on Digital Media: different dates and priorities (one Urgent), one with no dates. */
function seedTasks(tag) {
  const rows = [
    ['Alpha', '2026-12-20', '2026-12-28', 'Normal'], ['Bravo', '2026-12-10', null, 'High'], ['Charlie', null, null, 'Low'],
    ['Delta', '2026-12-15', '2026-12-18', 'Urgent'], ['Echo', '2026-12-05', '2026-12-30', 'Normal'], ['Foxtrot', '2026-12-25', '2026-12-12', 'None'],
    ['Golf', '2026-12-08', '2026-12-22', 'Normal'], ['Hotel', '2026-12-18', '2026-12-09', 'High'],
  ]
  return rows.map(([n, due, pub, pri], i) => {
    const id = ids(sql(`insert into tasks (id, name, brand_id, content_type_label, task_owner_id, assignee_id, initiator_role, nine_stage, status, stage_date, priority, updated_at, created_at, due_date, publish_date)
      values (gen_random_uuid(), 'Lab ${tag} ${n}', '${BRAND}', 'Post', '${ADMIN_ID}', '${ADMIN_ID}', 'Content Creator', false, 'c-prog', now(), '${pri}', now(), now() - interval '${i} hours',
      ${due ? `'${due}'` : 'null'}, ${pub ? `'${pub}'` : 'null'}) returning id`))[0]
    sql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${DIGITAL}', 'created')`)
    return id
  })
}

async function login(browser, email, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, ...opts })
  await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  return ctx
}
async function go(page, path, ready) {
  await page.goto(`${BASE}${path}`)
  await page.waitForSelector(ready, { timeout: 60000 })
  await page.waitForTimeout(1200)
  const later = page.getByRole('button', { name: /^(Later|لاحقًا|لاحقا)$/ })
  if (await later.count()) await later.first().click().catch(() => {})
}
/** The order of the seeded cards in one board column, or of the seeded rows in a list/sheet. */
const NAMES = 'Alpha|Bravo|Charlie|Delta|Echo|Foxtrot|Golf|Hotel'
const orderOf = (page, sel, tag) => page.locator(sel).evaluateAll((els, [tag, names]) => els.map(e => (e.textContent || '').match(new RegExp(`Lab ${tag} (${names})`))?.[1]).filter(Boolean), [tag, NAMES])
const cardSel = '[data-card-id], [data-task-card]'

/** [name, async ctx => {}]: each story adds its blocks. */
const BLOCKS = []

const BOARD = '/spaces/digital-media?view=board'
const DUE = ['Delta', 'Echo', 'Golf', 'Bravo', 'Hotel', 'Alpha', 'Foxtrot', 'Charlie']
const reset = c => c.sql(`delete from view_settings where node = '${c.NODE}'`)
const cards = (c, page) => c.orderOf(page, '[data-task-card]', c.tag)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** Open the Sort panel (if closed) and set rule i; adds rules as needed. */
async function setRule(page, i, by, dir) {
  if (!(await page.locator('[data-sort-panel]').count())) await page.locator('[data-sort-control]').first().click()
  while ((await page.locator('[data-sort-rule]').count()) <= i) await page.locator('[data-sort-add]').click()
  await page.locator(`select[data-sort-by="${i}"]`).selectOption(by)
  if (dir) await page.locator(`select[data-sort-dir="${i}"]`).selectOption(dir)
  await page.waitForTimeout(400)
}
const closeMenus = async page => { await page.keyboard.press('Escape'); await page.waitForTimeout(200) }
const unsavedRow = (c, who) => c.sql(`select coalesce(settings->'sort','null')::text from view_settings where node='${c.NODE}' and view_key='board' and who='${who}'`)
const settled = page => page.waitForTimeout(1300) // the unsaved change is kept on the server after 500 ms

BLOCKS.push(['us1-board-sort', async c => {
  reset(c)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  await c.go(page, BOARD, '[data-sort-control]')
  let o = await cards(c, page)
  await c.ok(page, same(o, DUE), 'Board opens on its saved sort: Urgent first, then due date, undated last', o.join(','))
  await c.ok(page, (await page.locator('[data-sort-count]').getAttribute('data-sort-count')) === '1', 'the Sort button shows one rule')
  await c.ok(page, !(await page.locator('[data-save-view]').count()), 'no Save view button before a change')
  await setRule(page, 0, 'name', 'desc')
  o = await cards(c, page)
  await c.ok(page, same(o, ['Delta', 'Hotel', 'Golf', 'Foxtrot', 'Echo', 'Charlie', 'Bravo', 'Alpha']), 'Name Z→A reorders the cards at once (Urgent stays first)', o.join(','))
  await closeMenus(page)
  await c.ok(page, await page.locator('[data-save-view]').isVisible(), 'Save view appears after the change')
  await settled(page)
  await c.ok(page, unsavedRow(c, c.ADMIN_ID).includes('"name"'), 'the unsaved change is kept for this person on the server')
  await c.go(page, BOARD, '[data-sort-control]')
  o = await cards(c, page)
  await c.ok(page, same(o, ['Delta', 'Hotel', 'Golf', 'Foxtrot', 'Echo', 'Charlie', 'Bravo', 'Alpha']) && await page.locator('[data-save-view]').isVisible(), 'after a reload the change and Save view are still there', o.join(','))
  await c.shot(page, '037-us1-board-sorted')
  if (c.SUPER) {
    const sctx = await c.login(c.browser, c.SUPER), sp = await sctx.newPage()
    await c.go(sp, BOARD, '[data-sort-control]')
    const so = await cards(c, sp)
    await c.ok(sp, same(so, DUE) && !(await sp.locator('[data-save-view]').count()), 'someone else still sees the saved sort', so.join(','))
    await sctx.close()
  }
  await page.locator('[data-save-view-more]').click()
  await page.locator('[data-save-view-menu] [data-menu-item="revert"]').click()
  await page.waitForTimeout(1500)
  o = await cards(c, page)
  await c.ok(page, same(o, DUE) && !(await page.locator('[data-save-view]').count()), 'Revert changes goes back to the saved sort', o.join(','))
  await c.ok(page, !unsavedRow(c, c.ADMIN_ID).includes('"name"'), 'Revert removes the unsaved change on the server')
  await ctx.close()
}])

BLOCKS.push(['us1-fields-and-rules', async c => {
  reset(c)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  await c.go(page, BOARD, '[data-sort-control]')
  await setRule(page, 0, `f:${c.field}`, 'asc')
  let o = await cards(c, page)
  await c.ok(page, same(o.slice(0, 5), ['Delta', 'Alpha', 'Charlie', 'Echo', 'Bravo']) && same([...o.slice(5)].sort(), ['Foxtrot', 'Golf', 'Hotel']), 'a custom number field sorts low→high, empty values last', o.join(','))
  await setRule(page, 1, 'name', 'desc')
  o = await cards(c, page)
  await c.ok(page, same(o.slice(5), ['Hotel', 'Golf', 'Foxtrot']), 'a second rule orders the ties (empty field → Name Z→A)', o.join(','))
  await c.ok(page, (await page.locator('[data-sort-count]').getAttribute('data-sort-count')) === '2', 'the Sort button shows two rules')
  await page.locator('select[data-sort-dir="1"]').focus()
  await page.keyboard.press('Alt+ArrowUp')
  await page.waitForTimeout(400)
  await c.ok(page, (await page.locator('select[data-sort-by="0"]').inputValue()) === 'name', 'Alt+↑ moves a rule up')
  o = await cards(c, page)
  await c.ok(page, same(o, ['Delta', 'Hotel', 'Golf', 'Foxtrot', 'Echo', 'Charlie', 'Bravo', 'Alpha']), 'the board follows the new rule order', o.join(','))
  await setRule(page, 0, 'priority', 'asc')
  await page.locator('[data-sort-remove="1"]').click()
  await page.waitForTimeout(400)
  o = await cards(c, page)
  await c.ok(page, same(o, ['Delta', 'Bravo', 'Hotel', 'Echo', 'Golf', 'Alpha', 'Charlie', 'Foxtrot']), 'Priority high→low, ties by due date', o.join(','))
  await c.shot(page, '037-us1-sort-panel')
  await page.locator('[data-sort-clear]').click()
  await page.waitForTimeout(400)
  await c.ok(page, !(await page.locator('[data-sort-count]').count()), 'Clear removes every rule')
  await closeMenus(page)
  await page.locator('[data-save-view-more]').click()
  await page.locator('[data-save-view-menu] [data-menu-item="revert"]').click()
  await page.waitForTimeout(1200)
  await ctx.close()
}])

BLOCKS.push(['us2-save-view', async c => {
  reset(c)
  const spaceBefore = c.sql(`select coalesce(settings::text,'') from team_spaces where id='${c.DIGITAL}'`)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, BOARD, '[data-sort-control]')
    await setRule(page, 0, 'name', 'asc')
    await closeMenus(page)
    await page.locator('[data-save-view]').click()
    await page.waitForTimeout(2000)
    const all = c.sql(`select settings->'sort' from view_settings where node='${c.NODE}' and view_key='board' and who='all'`)
    await c.ok(page, all.includes('"name"') && all.includes('"asc"'), 'Save view keeps the sort for everyone', all)
    await c.ok(page, !unsavedRow(c, c.ADMIN_ID).includes('name'), 'and clears the saver\'s unsaved change')
    await c.ok(page, !(await page.locator('[data-save-view]').count()), 'Save view goes away once saved')
    if (c.SUPER) {
      const sctx = await c.login(c.browser, c.SUPER), sp = await sctx.newPage()
      await c.go(sp, BOARD, '[data-sort-control]')
      const so = await cards(c, sp)
      await c.ok(sp, same(so, ['Delta', 'Alpha', 'Bravo', 'Charlie', 'Echo', 'Foxtrot', 'Golf', 'Hotel']), 'everyone now sees the saved sort', so.join(','))
      await sctx.close()
    }
  } finally {
    c.sql(`update team_spaces set settings = ${spaceBefore ? `'${spaceBefore.replace(/'/g, "''")}'::jsonb` : 'settings'} where id='${c.DIGITAL}'`)
    reset(c)
    await ctx.close()
  }
}])

BLOCKS.push(['us2-save-as-new', async c => {
  reset(c)
  const name = `Lab view ${c.tag}`
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  await c.go(page, BOARD, '[data-sort-control]')
  await setRule(page, 0, 'priority', 'asc')
  await closeMenus(page)
  await page.locator('[data-save-view-more]').click()
  await page.locator('[data-save-view-menu] [data-menu-item="saveNew"]').click()
  const dlg = page.locator('[data-save-new-dialog]')
  await dlg.locator('input[name="name"]').fill(name)
  await c.ok(page, await dlg.locator('[data-private]').isChecked(), 'Save as new view starts Private')
  await c.shot(page, '037-us2-save-new')
  await dlg.locator('button[type="submit"]').click()
  await page.waitForURL(/view=v(%3A|:)/, { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(2500)
  const row = c.sql(`select owner_id || '|' || (config->'sort')::text from saved_views where name='${name}'`)
  await c.ok(page, row.startsWith(c.ADMIN_ID) && row.includes('"priority"'), 'a private view is made with the sort', row)
  const o = await cards(c, page)
  await c.ok(page, same(o, ['Delta', 'Bravo', 'Hotel', 'Echo', 'Golf', 'Alpha', 'Charlie', 'Foxtrot']), 'the new view opens with that sort', o.join(',') + ' ' + page.url().split('?')[1] + ' panel=' + await page.locator('[role=tabpanel]').getAttribute('data-saved-view') + ' cards=' + await page.locator('[data-task-card]').count())
  await c.ok(page, !unsavedRow(c, c.ADMIN_ID).includes('priority'), 'the Board goes back to its saved sort')
  if (c.SUPER) {
    const sctx = await c.login(c.browser, c.SUPER), sp = await sctx.newPage()
    await c.go(sp, BOARD, '[data-sort-control]')
    await c.ok(sp, !(await sp.getByRole('tab', { name }).count()) && !(await sp.getByText(name, { exact: true }).count()), 'a private view is not shown to others')
    await sctx.close()
  }
  await ctx.close()
}])

BLOCKS.push(['us2-protected', async c => {
  reset(c)
  if (!c.USER) return c.ok(null, true, 'no plain user in the lab copy — skipped')
  const ctx = await c.login(c.browser, c.USER), page = await ctx.newPage()
  await c.go(page, BOARD, '[data-sort-control]').catch(() => {})
  if (!(await page.locator('[data-sort-control]').count())) { await c.ok(page, true, 'the plain user has no Digital Media access — skipped'); return ctx.close() }
  await setRule(page, 0, 'name', 'asc')
  await closeMenus(page)
  await c.ok(page, !(await page.locator('[data-save-view]').count()) && await page.locator('[data-save-new]').isVisible() && await page.locator('[data-revert]').isVisible(),
    'on a protected Board a member gets Save as new view and Revert, not Save view')
  await settled(page)
  await c.ok(page, unsavedRow(c, c.USER_ID).includes('name'), 'their change is still kept for them')
  await page.locator('[data-revert]').click()
  await page.waitForTimeout(1200)
  await ctx.close()
}])

BLOCKS.push(['us1-calendar', async c => {
  reset(c)
  // Two tasks on one day: Bravo and Golf on 10 Dec.
  const golf = c.seeded.tasks[6], before = c.sql(`select due_date from tasks where id='${golf}'`)
  c.sql(`update tasks set due_date='2026-12-10' where id='${golf}'`)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, '/spaces/digital-media?view=calendar', '[data-view-sortbar]')
    const day = () => c.orderOf(page, '[data-cal-task]', c.tag).then(o => o.filter(n => n === 'Bravo' || n === 'Golf'))
    let o = await day()
    await c.ok(page, (await page.locator('[data-view-sortbar] [data-sort-control]').isVisible()) && o.join(',') === 'Bravo,Golf', 'Calendar has Sort and Save view; a day lists its tasks by name to start', o.join(','))
    await setRule(page, 0, 'name', 'desc')
    o = await day()
    await c.ok(page, o.join(',') === 'Golf,Bravo', 'Name Z→A reorders the tasks inside a day', o.join(','))
    await closeMenus(page)
    await c.ok(page, await page.locator('[data-view-sortbar] [data-save-view]').isVisible(), 'Save view appears on the Calendar')
    await settled(page)
    await c.ok(page, c.sql(`select count(*) from view_settings where node='${c.NODE}' and view_key='calendar' and who='${c.ADMIN_ID}'`) === '1', 'the Calendar change is kept for this person')
    await c.shot(page, '037-us1-calendar')
  } finally {
    c.sql(`update tasks set due_date=${before ? `'${before}'` : 'null'} where id='${golf}'`)
    reset(c)
    await ctx.close()
  }
}])

BLOCKS.push(['us1-list-view', async c => {
  reset(c)
  const name = `Lab view list ${c.tag}`
  const id = c.sql(`insert into saved_views (id, node, type, name, config, owner_id, created_by, position) values (gen_random_uuid(), '${c.NODE}', 'list', '${name}', '{"filters":{},"group":"stage"}', null, '${c.ADMIN_ID}', 98) returning id`).split('\n')[0]
  c.seeded.views.push(id)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, `/spaces/digital-media?view=v:${id}`, '[data-list-view]')
    await setRule(page, 0, `f:${c.field}`, 'desc')
    let o = await c.orderOf(page, '[data-row]', c.tag)
    await c.ok(page, o.slice(0, 5).join(',') === 'Delta,Bravo,Echo,Charlie,Alpha', 'a List view sorts its rows by a custom field, high→low (Urgent first)', o.join(','))
    await closeMenus(page)
    await page.locator('[data-save-view]').click()
    await page.waitForTimeout(2000)
    const cfg = c.sql(`select (config->'sort')::text from saved_views where id='${id}'`)
    await c.ok(page, cfg.includes(c.field) && cfg.includes('"desc"'), 'Save view stores the rules on the saved view', cfg)
    await c.go(page, `/spaces/digital-media?view=v:${id}`, '[data-list-view]')
    o = await c.orderOf(page, '[data-row]', c.tag)
    await c.ok(page, o.slice(0, 5).join(',') === 'Delta,Bravo,Echo,Charlie,Alpha' && !(await page.locator('[data-save-view]').count()), 'after a reload the saved sort shows with nothing to save', o.join(','))
  } finally {
    c.sql(`delete from view_settings where view_key='v:${id}'; delete from saved_views where id='${id}'`)
    await ctx.close()
  }
}])

BLOCKS.push(['us2-space-default', async c => {
  reset(c)
  const spaceBefore = c.sql(`select coalesce(settings::text,'') from team_spaces where id='${c.DIGITAL}'`)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, BOARD, '[data-sort-control]')
    await page.locator('[data-page-settings]').click()
    await page.locator('[data-tab-option="settings"]').click()
    await page.locator('[data-space-settings-tab="views"]').click()
    const box = page.locator('[data-default-sort]')
    await c.ok(page, (await box.locator('[data-sort-count]').getAttribute('data-sort-count')) === '1', 'Space settings › Default sort shows the Board\'s sort as rules')
    await box.locator('[data-sort-control]').click()
    await page.locator('select[data-sort-by="0"]').selectOption('publish')
    await page.locator('select[data-sort-dir="0"]').selectOption('desc')
    await page.waitForTimeout(1800)
    const all = c.sql(`select settings->'sort' from view_settings where node='${c.NODE}' and view_key='board' and who='all'`)
    const old = c.sql(`select settings->'views'->>'sort' from team_spaces where id='${c.DIGITAL}'`)
    await c.ok(page, all.includes('"publish"') && all.includes('"desc"') && old === 'publish', 'it saves the Board\'s sort and the Space\'s default together', `${all} / ${old}`)
    await c.go(page, BOARD, '[data-sort-control]')
    const o = await cards(c, page)
    await c.ok(page, same(o, ['Delta', 'Echo', 'Alpha', 'Golf', 'Foxtrot', 'Hotel', 'Bravo', 'Charlie']) && !(await page.locator('[data-save-view]').count()),
      'the Board opens with the new default (publishing date, latest first), nothing to save', o.join(','))
  } finally {
    c.sql(`update team_spaces set settings = ${spaceBefore ? `'${spaceBefore.replace(/'/g, "''")}'::jsonb` : 'settings'} where id='${c.DIGITAL}'`)
    reset(c)
    await ctx.close()
  }
}])

BLOCKS.push(['us1-my-tasks', async c => {
  const meRows = () => c.sql(`select count(*) from view_settings where node='me' and who='${c.ADMIN_ID}'`)
  const before = meRows()
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, '/my-tasks', '[data-mt-list] [data-sort-control]')
    await page.locator('[data-mt-tile="all"]').click().catch(() => {})
    await setRule(page, 0, 'name', 'desc')
    await closeMenus(page)
    const sect = await page.locator('[data-mt-section]').evaluateAll((els, re) => els.map(e => [...e.querySelectorAll('[data-mt-task]')].map(r => (r.textContent || '').match(new RegExp(re))?.[1]).filter(Boolean)).filter(l => l.length > 1), `Lab ${c.tag} (${'Alpha|Bravo|Charlie|Delta|Echo|Foxtrot|Golf|Hotel'})`)
    const okOrder = sect.length > 0 && sect.every(l => l[0] === 'Delta' || !l.includes('Delta')) && sect.every(l => { const r = l.filter(n => n !== 'Delta'); return r.join() === [...r].sort().reverse().join() })
    await c.ok(page, okOrder, 'My tasks sorts each section by Name Z→A (Urgent first)', JSON.stringify(sect))
    await c.ok(page, !(await page.locator('[data-save-view]').count()), 'My tasks has no Save view (it is personal)')
    await settled(page)
    await c.ok(page, c.sql(`select coalesce(settings->'sort','null')::text from view_settings where node='me' and view_key='list' and who='${c.ADMIN_ID}'`).includes('"name"'), 'the sort is kept for this person')
  } finally {
    if (before === '0') c.sql(`delete from view_settings where node='me' and who='${c.ADMIN_ID}'`)
    await ctx.close()
  }
}])

/** A shared List view made by the admin, sorted by name. */
const makeView = (c, name, extra = '') => {
  const id = c.sql(`insert into saved_views (id, node, type, name, config, owner_id, created_by, position) values (gen_random_uuid(), '${c.NODE}', 'list', '${name}', '{"filters":{},"sort":[{"by":"name","dir":"asc"}]${extra}}', null, '${c.ADMIN_ID}', 97) returning id`).split('\n')[0]
  c.seeded.views.push(id)
  return id
}
const tabMenu = async (page, key) => { await page.locator(`[data-view-tab="${key}"]`).click({ button: 'right' }); await page.waitForSelector('[data-tab-options]') }
const dropView = (c, id) => c.sql(`delete from view_settings where view_key='v:${id}'; delete from saved_views where id='${id}'`)

BLOCKS.push(['us3-private', async c => {
  const name = `Lab view private ${c.tag}`, id = makeView(c, name)
  // Someone else uses it now (their own change on it).
  if (c.SUPER_ID) c.sql(`insert into view_settings (id, node, view_key, who, member_id, settings, updated_by, updated_at) values (gen_random_uuid(), '${c.NODE}', 'v:${id}', '${c.SUPER_ID}', '${c.SUPER_ID}', '{"sort":[{"by":"due","dir":"asc"}]}', '${c.SUPER_ID}', now())`)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, `/spaces/digital-media?view=v:${id}`, '[data-list-view]')
    await tabMenu(page, `v:${id}`)
    const sw = page.locator('[data-tab-options] [data-menu-item="private"]')
    await c.ok(page, (await sw.getAttribute('aria-checked')) === 'false' && !(await sw.isDisabled()), 'the ⋯ menu has a Private view switch, off for a shared view')
    await sw.click()
    const confirm = page.locator('[data-private-confirm]')
    await confirm.waitFor({ timeout: 10000 })
    const text = await confirm.innerText()
    await c.ok(page, c.SUPER_ID ? /1 person/.test(text) : true, 'turning it on asks first, with how many people use it now', text.replace(/\s+/g, ' ').slice(0, 120))
    await c.shot(page, '037-us3-private-confirm')
    await confirm.locator('[data-private-yes]').click()
    await page.waitForTimeout(1500)
    await c.ok(page, c.sql(`select owner_id from saved_views where id='${id}'`) === c.ADMIN_ID && await page.locator(`[data-view-tab="v:${id}"] [data-view-private]`).isVisible(), 'the view becomes private and its tab says so')
    if (c.SUPER) {
      const sctx = await c.login(c.browser, c.SUPER), sp = await sctx.newPage()
      await c.go(sp, BOARD, '[data-sort-control]')
      await c.ok(sp, !(await sp.locator(`[data-view-tab="v:${id}"]`).count()), 'it disappears for others')
      await sctx.close()
    }
    await tabMenu(page, `v:${id}`)
    await page.locator('[data-tab-options] [data-menu-item="private"]').click()
    await confirm.waitFor({ timeout: 10000 })
    await confirm.locator('[data-private-yes]').click()
    await page.waitForTimeout(1500)
    await c.ok(page, c.sql(`select coalesce(owner_id::text,'shared') from saved_views where id='${id}'`) === 'shared', 'turning it off shares it again (after asking)')
  } finally { dropView(c, id); await ctx.close() }
}])

BLOCKS.push(['us3-protect', async c => {
  reset(c)
  const name = `Lab view protect ${c.tag}`, id = makeView(c, name)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, `/spaces/digital-media?view=v:${id}`, '[data-list-view]')
    await c.ok(page, !(await page.locator(`[data-view-tab="v:${id}"] [data-view-protected]`).count()) && await page.locator('[data-view-tab="board"] [data-view-protected]').isVisible(),
      'a new view starts unprotected; the Space\'s Board starts protected (🔒)')
    await tabMenu(page, `v:${id}`)
    await page.locator('[data-tab-options] [data-menu-item="protect"]').click()
    await page.waitForTimeout(1500)
    await c.ok(page, c.sql(`select config->>'protected' from saved_views where id='${id}'`) === 'true' && await page.locator(`[data-view-tab="v:${id}"] [data-view-protected]`).isVisible(), 'Protect view protects it and shows 🔒')
    if (c.USER) {
      const uctx = await c.login(c.browser, c.USER), up = await uctx.newPage()
      await c.go(up, `/spaces/digital-media?view=v:${id}`, '[data-list-view]').catch(() => {})
      if (await up.locator('[data-list-view]').count()) {
        await setRule(up, 0, 'name', 'desc'); await closeMenus(up)
        await c.ok(up, !(await up.locator('[data-save-view]').count()) && await up.locator('[data-save-new]').isVisible(), 'a member can\'t save a protected view, only Save as new view')
        await tabMenu(up, `v:${id}`)
        await c.ok(up, await up.locator('[data-tab-options] [data-menu-item="protect"]').isDisabled(), 'and can\'t switch Protect off')
        await up.keyboard.press('Escape')
        await up.locator('[data-revert]').click().catch(() => {})
        await up.waitForTimeout(800)
      }
      await uctx.close()
    }
    // The Board: an admin switches protection off, then a member may save it.
    await tabMenu(page, 'board')
    await page.locator('[data-tab-options] [data-menu-item="protect"]').click()
    await page.waitForTimeout(1500)
    await c.ok(page, c.sql(`select settings->>'protected' from view_settings where node='${c.NODE}' and view_key='board' and who='all'`) === 'false', 'the Board can be unprotected by an admin')
    if (c.USER) {
      const uctx = await c.login(c.browser, c.USER), up = await uctx.newPage()
      await c.go(up, BOARD, '[data-sort-control]')
      await setRule(up, 0, 'name', 'desc'); await closeMenus(up)
      await c.ok(up, await up.locator('[data-save-view]').isVisible(), 'then a member gets Save view on the Board')
      await up.locator('[data-save-view-more]').click()
      await up.locator('[data-save-view-menu] [data-menu-item="revert"]').click()
      await up.waitForTimeout(800)
      await uctx.close()
    }
  } finally { dropView(c, id); reset(c); await ctx.close() }
}])

BLOCKS.push(['us3-new-and-duplicate', async c => {
  const name = `Lab view new ${c.tag}`
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, BOARD, '[data-sort-control]')
    await page.click('[data-add-view]')
    const sw = page.locator('[data-new-view-private]')
    await c.ok(page, !(await sw.isChecked()), '+ View has a Private switch, off by default')
    await page.fill('[data-new-view-name]', name)
    await page.click('[data-new-view-type="list"]')
    await sw.check()
    await page.click('[data-new-view-create]')
    await page.waitForTimeout(2000)
    const id = c.sql(`select id from saved_views where name='${name}'`)
    if (id) c.seeded.views.push(id)
    await c.ok(page, !!id && c.sql(`select owner_id from saved_views where id='${id}'`) === c.ADMIN_ID, 'with Private on, the new view is private')
    c.sql(`update saved_views set config='{"filters":{},"sort":[{"by":"priority","dir":"asc"}]}' where id='${id}'`)
    await c.go(page, `/spaces/digital-media?view=v:${id}`, '[data-list-view]')
    await tabMenu(page, `v:${id}`)
    await page.locator('[data-tab-options] [data-menu-item="duplicate"]').click()
    await page.waitForTimeout(2000)
    const copy = c.sql(`select id || '|' || coalesce(owner_id::text,'') || '|' || (config->'sort')::text from saved_views where node='${c.NODE}' and name like '%${name}%' and id <> '${id}'`)
    const [cid, owner, sort] = copy.split('|')
    if (cid) c.seeded.views.push(cid)
    await c.ok(page, owner === c.ADMIN_ID && sort?.includes('priority'), 'Duplicate makes a private copy with the same sort', copy)
    if (cid) dropView(c, cid)
    if (id) dropView(c, id)
  } finally { await ctx.close() }
}])

BLOCKS.push(['us4-sheet', async c => {
  const sheet = c.sql(`select id from sheets where linked_key='tasks:space:${c.DIGITAL}'`)
  if (!sheet) return c.ok(null, false, 'Digital Media has a Board sheet')
  const viewBefore = c.sql(`select coalesce(view::text,'') from sheets where id='${sheet}'`)
  const key = `sheet:${sheet}`
  const rowsOf = page => c.orderOf(page, '[data-linked-pane] [role="row"]', c.tag)
  /** Z→A from a seeded row's cell menu (the sheet's own Sort, as on the column). */
  const sortDesc = async page => {
    await page.locator('[data-linked-pane] [role="row"]', { hasText: `Lab ${c.tag} Alpha` }).first().getByText(`Lab ${c.tag} Alpha`).first().click()
    await page.getByRole('menuitem', { name: 'Data', exact: true }).click()
    await page.waitForTimeout(400)
    await page.getByRole('menuitem', { name: /Z to A/ }).first().click()
  }
  const DESC = ['Hotel', 'Golf', 'Foxtrot', 'Echo', 'Delta', 'Charlie', 'Bravo', 'Alpha']
  const SHEET = '/spaces/digital-media?view=sheet'
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, SHEET, `[data-linked-pane] [role="row"]:has-text("Lab ${c.tag} Alpha")`)
    const start = await rowsOf(page)
    await sortDesc(page)
    await page.waitForTimeout(1500)
    let o = await rowsOf(page)
    await c.ok(page, c.same(o, DESC), 'Z→A on the Title column sorts the sheet at once', o.join(','))
    await c.ok(page, await page.locator('[data-sheet-savebar]').isVisible(), 'a bar says only you see it, with Save view')
    const mine = c.sql(`select coalesce(settings->'sheetSort','null')::text from view_settings where node='everything' and view_key='${key}' and who='${c.ADMIN_ID}'`)
    await c.ok(page, mine.includes('"desc"') && c.sql(`select coalesce(view->'sort','null')::text from sheets where id='${sheet}'`) === (c.sql(`select coalesce((${`'${viewBefore.replace(/'/g, "''") || '{}'}'`}::jsonb)->'sort','null')::text`)),
      'the sort is kept for this person only; the sheet is unchanged', mine)
    await c.shot(page, '037-us4-sheet-savebar')
    if (c.SUPER) {
      const sctx = await c.login(c.browser, c.SUPER), sp = await sctx.newPage()
      await c.go(sp, SHEET, `[data-linked-pane] [role="row"]:has-text("Lab ${c.tag} Alpha")`)
      const so = await rowsOf(sp)
      await c.ok(sp, c.same(so, start) && !(await sp.locator('[data-sheet-savebar]').count()), 'someone else still sees the saved order', so.join(','))
      await sctx.close()
    }
    if (c.USER) {
      const uctx = await c.login(c.browser, c.USER), up = await uctx.newPage()
      await c.go(up, SHEET, `[data-linked-pane] [role="row"]:has-text("Lab ${c.tag} Alpha")`)
      await sortDesc(up)
      await up.waitForTimeout(1500)
      const bar = up.locator('[data-sheet-savebar]')
      await c.ok(up, await bar.isVisible() && !(await bar.locator('[data-save-view]').count()) && !(await bar.locator('[data-save-new]').count()) && await bar.locator('[data-revert]').isVisible(),
        'on a protected sheet a member can only Revert their own sort')
      await bar.locator('[data-revert]').click()
      await up.waitForTimeout(1500)
      await c.ok(up, !(await up.locator('[data-sheet-savebar]').count()) && c.same(await rowsOf(up), start), 'Revert puts the saved order back')
      await uctx.close()
    }
    await page.locator('[data-sheet-savebar] [data-save-view]').click()
    await page.waitForTimeout(2000)
    const saved = c.sql(`select coalesce(view->'sort','null')::text from sheets where id='${sheet}'`)
    await c.ok(page, saved.includes('"desc"') && !(await page.locator('[data-sheet-savebar]').count()), 'Save view writes the sort on the sheet for everyone', saved)
    if (c.SUPER) {
      const sctx = await c.login(c.browser, c.SUPER), sp = await sctx.newPage()
      await c.go(sp, SHEET, `[data-linked-pane] [role="row"]:has-text("Lab ${c.tag} Alpha")`)
      const so = await rowsOf(sp)
      await c.ok(sp, c.same(so, DESC), 'and now everyone sees it', so.join(','))
      await sctx.close()
    }
  } finally {
    c.sql(`update sheets set view = ${viewBefore ? `'${viewBefore.replace(/'/g, "''")}'::jsonb` : 'view'} where id='${sheet}'; delete from view_settings where node='everything' and view_key='${key}'`)
    await ctx.close()
  }
}])

BLOCKS.push(['us4-saved-sheet-view', async c => {
  const name = `Lab view sheet ${c.tag}`
  const id = c.sql(`insert into saved_views (id, node, type, name, config, owner_id, created_by, position) values (gen_random_uuid(), '${c.NODE}', 'sheet', '${name}', '{"filters":{},"sort":[{"by":"name","dir":"desc"}]}', null, '${c.ADMIN_ID}', 96) returning id`).split('\n')[0]
  c.seeded.views.push(id)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, `/spaces/digital-media?view=v:${id}`, `[role="row"]:has-text("Lab ${c.tag} Alpha")`)
    const o = await c.orderOf(page, '[role="tabpanel"] [role="row"]', c.tag)
    await c.ok(page, c.same(o, ['Delta', 'Hotel', 'Golf', 'Foxtrot', 'Echo', 'Charlie', 'Bravo', 'Alpha']), 'a saved Sheet view shows its rows in its sort (Name Z→A, Urgent first)', o.join(','))
    await c.ok(page, await page.locator('[data-view-config] [data-sort-control]').isVisible(), 'and offers the same Sort button in its bar')
  } finally { c.sql(`delete from view_settings where view_key='v:${id}'; delete from saved_views where id='${id}'`); await ctx.close() }
}])

BLOCKS.push(['us4-blank', async c => {
  const tab = c.sql(`select s.id || '|' || s.name from sheets s where s.kind = 'blank' and not s.hidden and s.folder_id = (select folder_id from sheets where linked_key = 'tasks:space:${c.DIGITAL}') order by s.position limit 1`).split('|')
  if (!tab[0]) return c.ok(null, true, 'no blank tab on Digital Media — skipped')
  const before = c.sql(`select md5(coalesce(view::text,'') || updated_at::text) from sheets where id='${tab[0]}'`)
  const ctx = await c.login(c.browser, c.ADMIN), page = await ctx.newPage()
  try {
    await c.go(page, '/spaces/digital-media?view=sheet', '[data-linked-pane]')
    await page.getByRole('tab', { name: tab[1] }).first().click().catch(() => page.getByText(tab[1], { exact: true }).first().click())
    await page.waitForTimeout(2500)
    await c.ok(page, !(await page.locator('[data-sheet-savebar]:visible').count()), 'a blank spreadsheet tab has no Save view bar (it keeps its own Sort)')
    await c.ok(page, c.sql(`select md5(coalesce(view::text,'') || updated_at::text) from sheets where id='${tab[0]}'`) === before, 'and opening it changes nothing')
  } finally { await ctx.close() }
}])

BLOCKS.push(['phone-ar', async c => {
  reset(c)
  const ctx = await c.login(c.browser, c.ADMIN, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await ctx.addCookies([{ name: 'fluxo-locale', value: 'ar', url: c.BASE }])
  const page = await ctx.newPage()
  try {
    await c.go(page, BOARD, '[data-sort-control]')
    await page.locator('[data-sort-control]').first().click()
    const panel = page.locator('[data-sort-panel]')
    await panel.waitFor()
    const box = await panel.boundingBox()
    const dir = await page.evaluate(() => document.documentElement.dir || getComputedStyle(document.body).direction)
    const title = await panel.locator('.fx-sort-title').innerText()
    await c.ok(page, dir === 'rtl' && title.trim() === 'الترتيب', 'in Arabic the Sort panel is right-to-left with Arabic labels', `${dir} ${title}`)
    await c.ok(page, !!box && box.y + box.height > 844 * 0.6 && box.x >= 0 && box.x + box.width <= 390, 'on a phone it opens from the bottom, inside the screen', JSON.stringify(box))
    await setRule(page, 0, 'name', 'desc')
    await c.shot(page, '037-phone-ar-sort')
    await closeMenus(page)
    const wide = await page.evaluate(() => document.documentElement.scrollWidth)
    await c.ok(page, wide <= 391, 'no sideways scrolling at 390 px', String(wide))
    const save = page.locator('[data-save-view]')
    await c.ok(page, await save.isVisible() && (await save.innerText()).includes('حفظ'), 'Save view shows, in Arabic')
    await page.locator('[data-save-view-more]').click()
    await c.shot(page, '037-phone-ar-save-menu')
    await page.locator('[data-save-view-menu] [data-menu-item="revert"]').click()
    await page.waitForTimeout(1000)
  } finally { reset(c); await ctx.close() }
}])

/**
 * T037 day-one check: every person's board order, before this feature (ONLY=day-one-before, against the old build)
 * and after (ONLY=day-one-after). A superuser gets old-style saved sorts for the run (put back afterwards), so the
 * mapping of old sorts is covered too. Seeded tasks are left out (they differ between runs).
 */
const DAY_ONE_FILE = process.env.DAY_ONE_FILE || require('path').join(require('os').tmpdir(), 'day-one-037.json')
async function dayOne(c, mode) {
  const people = [['admin', c.ADMIN], ['superuser', c.SUPER], ['user', c.USER]].filter(([, e]) => e)
  const oldSorts = c.SUPER_ID ? c.sql(`select board_sorts::text from members where id='${c.SUPER_ID}'`) : null
  // Per person: the three Spaces they can open with the most tasks, and their My tasks board.
  const pagesFor = email => c.sql(`select s.key from team_spaces s join members m on m.email='${email}'
      where m.access='admin' or s.settings->>'visibility'='everyone' or exists (select 1 from team_space_members x where x.space_id=s.id and x.member_id=m.id)
      order by (select count(*) from task_spaces t join tasks k on k.id=t.task_id where t.space_id=s.id and k.dropped_at is null) desc, s.key limit 3`)
    .split('\n').filter(Boolean).map(k => `/spaces/${k}?view=board`).concat('/me?view=board')
  const seeded = new Set(c.seeded.tasks)
  const out = {}
  // Old-style saved sorts for the superuser on the Spaces they will see (priority, publishing date, name) and My tasks.
  if (c.SUPER_ID) {
    const keys = pagesFor(c.SUPER).filter(x => x.startsWith('/spaces/')).map(x => x.split('/')[2].split('?')[0])
    const ids = keys.map(k => c.sql(`select id from team_spaces where key='${k}'`))
    const old = Object.fromEntries(ids.map((id, i) => [`space:${id}`, ['priority', 'publish', 'name'][i % 3]]).concat([['board', 'updated']]) /* My tasks' board read the 'board' key before spec 037 */)
    c.sql(`update members set board_sorts='${JSON.stringify(old)}' where id='${c.SUPER_ID}'`)
  }
  try {
    for (const [who, email] of people) {
      const ctx = await c.login(c.browser, email), page = await ctx.newPage()
      for (const path of pagesFor(email)) {
        await page.goto(`${c.BASE}${path}`)
        await page.waitForSelector('[data-task-card], [data-column-head]', { timeout: 60000 }).catch(() => {})
        await page.waitForTimeout(2500)
        const cols = await page.locator('[data-column-head]').evaluateAll(heads => heads.map(h => {
          const col = h.parentElement
          return [...(col?.querySelectorAll('[data-task-card]') ?? [])].map(e => e.getAttribute('data-task-card'))
        }))
        out[`${who} ${path}`] = cols.map(l => l.filter(id => !seeded.has(id)))
      }
      await ctx.close()
    }
  } finally {
    if (c.SUPER_ID) c.sql(`update members set board_sorts='${oldSorts.replace(/'/g, "''")}' where id='${c.SUPER_ID}'`)
  }
  // The new build keeps each person's first-load choices as view rows; none of them stays behind.
  if (mode === 'after') c.sql(`delete from view_settings where updated_at > now() - interval '30 minutes' and who <> 'all'`)
  if (mode === 'before') {
    require('fs').writeFileSync(DAY_ONE_FILE, JSON.stringify(out))
    const n = Object.values(out).reduce((a, cols) => a + cols.flat().length, 0)
    return c.ok(null, n > 0, 'recorded every person\'s board order before the change', `${Object.keys(out).length} pages, ${n} cards → ${DAY_ONE_FILE}`)
  }
  require('fs').writeFileSync(DAY_ONE_FILE + '.after', JSON.stringify(out))
  const before = JSON.parse(require('fs').readFileSync(DAY_ONE_FILE, 'utf8'))
  for (const key of Object.keys(before)) {
    const a = JSON.stringify(before[key]), b = JSON.stringify(out[key])
    await c.ok(null, a === b, `day one: same order for ${key}`, a === b ? `${before[key].flat().length} cards` : `first difference in column ${before[key].findIndex((l, i) => JSON.stringify(l) !== JSON.stringify(out[key]?.[i]))}`)
  }
}
BLOCKS.push(['day-one-before', c => dayOne(c, 'before')])
BLOCKS.push(['day-one-after', c => dayOne(c, 'after')])

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const before = counts()
  const tag = `S${rnd()}`
  const seeded = { tasks: [], views: [], fields: [] }
  try {
    if (!DIGITAL) throw new Error('No Digital Media Space in the lab database')
    sql(`update members set hours_prompted_on = current_date where hours_prompted_on is distinct from current_date`)
    seeded.tasks = seedTasks(tag)
    // A number custom field on Posts, with values on five tasks.
    const field = ids(sql(`insert into task_fields (id, name_en, kind, on_card) values (gen_random_uuid(), 'Lab Budget ${tag}', 'number', true) returning id`))[0]
    seeded.fields.push(field)
    sql(`insert into task_type_fields (type_label, field_id) values ('Post', '${field}')`)
    ;[5, 30, 12, 8, 21].forEach((n, i) => sql(`insert into task_field_values (task_id, field_id, value) values ('${seeded.tasks[i]}', '${field}', '${n}')`))
    const c = { same: (a, b) => JSON.stringify(a) === JSON.stringify(b), SUPER_ID, browser, login, ok, shot, sql, go, orderOf, cardSel, tag, seeded, field, BASE, ADMIN, ADMIN_ID, SUPER, USER, USER_ID, DIGITAL, NODE, BRAND }
    for (const [name, block] of BLOCKS) {
      if (!runs(name)) continue
      console.log(`\n${name}`)
      try { await block(c) } catch (e) { await ok(null, false, `${name} ran`, String(e?.message ?? e).slice(0, 200)) }
    }
  } catch (e) {
    await ok(null, false, 'setup', String(e?.stderr ?? e?.message ?? e).slice(0, 300))
  } finally {
    const t = seeded.tasks.map(x => `'${x}'`).join(',') || 'null'
    const f = seeded.fields.map(x => `'${x}'`).join(',') || 'null'
    sql(`delete from task_field_values where task_id in (${t}) or field_id in (${f}); delete from task_type_fields where field_id in (${f}); delete from task_fields where id in (${f});
         delete from notifications where task_id in (${t}); delete from content_rows where task_id in (${t}); delete from tasks where id in (${t});
         delete from view_settings where updated_at > now() - interval '2 hours' and (node = '${NODE}' or node like 'space:${DIGITAL}%' or node = 'me');
         delete from saved_views where name like 'Lab view %'`)
    await browser.close()
    const after = counts()
    await ok(null, before === after, 'counts of saved views and members, and old board sorts, are back', `${before.slice(0, 20)} → ${after.slice(0, 20)}`)
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
