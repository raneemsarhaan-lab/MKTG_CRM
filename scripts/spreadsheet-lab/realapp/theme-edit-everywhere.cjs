/**
 * Spec 035 on the running app: Edit theme… from anywhere a theme shows.
 *   node scripts/spreadsheet-lab/realapp/theme-edit-everywhere.cjs [base]
 * Blocks (ONLY=us1,us2,… runs some): us1 (every sheet's theme line), us2 (task panel and cards),
 * us3 (List headings), us4 (the Themes list), rights (who sees what), live (another page updates),
 * phone-ar (390 px, Arabic). Each story's tasks add their block below (tasks.md T013, T018, T020, T023–T026).
 *
 * Lab database only (DATABASE_URL). Everything it seeds is removed and every theme field it changes
 * is put back; the counts of projects and pillars must match before and after. SHOTS=<dir> saves screenshots.
 */
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const BASE = process.argv[2] || 'http://localhost:3000'
const DB = process.env.DATABASE_URL || 'postgresql://momentum:momentum@localhost:5432/momentum'
const sql = q => execSync(`psql "${DB}" -v ON_ERROR_STOP=1 -qAt`, { input: q }).toString().trim()
const SHOTS = process.env.SHOTS || null
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null
const runs = name => !ONLY || ONLY.has(name)
let pass = 0, fail = 0
const ok = async (page, cond, name, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name} ${extra}`); return }
  fail++; console.log(`  ✗ ${name} ${extra}`)
  if (page) await page.screenshot({ path: `${SHOTS ?? '.'}/fail-035-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png` }).catch(() => {})
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const rnd = () => Math.floor(Math.random() * 1e6)
const ids = s => s.split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x))

// People: the lab admin, a plain user who owns no theme, and a superuser if the lab has one.
const ADMIN = sql(`select email from members where access='admin' and password_hash is not null order by created_at limit 1`)
const ADMIN_ID = sql(`select id from members where email='${ADMIN}'`)
const USER_ID = sql(`select m.id from members m where m.access='user' and m.password_hash is not null
  and not exists (select 1 from projects p where p.owner_id=m.id and p.is_theme) order by m.created_at limit 1`)
const USER = USER_ID ? sql(`select email from members where id='${USER_ID}'`) : ''
const SUPER = sql(`select email from members where access='superuser' and password_hash is not null order by created_at limit 1`)
const DIGITAL = sql(`select id from team_spaces where key in ('digital','digital-media','media') order by key limit 1`)
  || sql(`select id from team_spaces where name ilike 'digital%' order by name limit 1`)
const CONTENT = sql(`select id from team_spaces where key='content'`)
const BRAND = sql(`select id from brands order by name limit 1`)

const counts = () => sql(`select (select count(*) from projects) || '|' || (select count(*) from content_pillars)`)
const THEME_COLS = `name, owner_id, frequency_count, frequency_period, audience, campaign, campaign_color`

/** A theme only on one Space's sheet (Board tab), with one task in it on that Space's board. */
function seedTheme(name, ownerId, spaceId) {
  const id = ids(sql(`insert into projects (id, name, is_theme, owner_id, standing) values (gen_random_uuid(), '${name}', true, ${ownerId ? `'${ownerId}'` : 'null'}, true) returning id`))[0]
  sql(`insert into content_themes (id, project_id, space_id, position) values (gen_random_uuid(), '${id}', '${spaceId}', 999999)`)
  return id
}
function seedTask(name, themeId, spaceId) {
  const id = ids(sql(`insert into tasks (id, name, brand_id, content_type_label, task_owner_id, assignee_id, initiator_role, nine_stage, status, stage_date, priority, updated_at, project_id)
    values (gen_random_uuid(), '${name}', '${BRAND}', 'Post', '${ADMIN_ID}', '${ADMIN_ID}', 'Content Creator', false, 'c-prog', now(), 'Normal', now(), '${themeId}') returning id`))[0]
  sql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${spaceId}', 'created')`)
  return id
}
/** How a theme is now, to put it back (one psql row, as SQL literals). */
const snapshot = id => sql(`select format('name=%L, owner_id=%L, frequency_count=%L, frequency_period=%L, audience=%L, campaign=%L, campaign_color=%L', ${THEME_COLS}) from projects where id='${id}'`)

async function login(browser, email, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, ...opts })
  await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  return ctx
}

/** [name, async ctx => {}]: filled in by each story's task. */
const BLOCKS = []

// ── helpers for the blocks ────────────────────────────────────────────────
const nameOf = id => sql(`select name from projects where id='${id}'`)
async function go(page, path, ready) {
  await page.goto(`${BASE}${path}`)
  await page.waitForSelector(ready, { timeout: 60000 })
  await page.waitForTimeout(1200)
  const later = page.getByRole('button', { name: /^(Later|لاحقًا|لاحقا)$/ })
  if (await later.count()) await later.first().click().catch(() => {})
}
/** Opens a sheet theme row's menu: a click on its title (Enter if the click only selected it). */
async function openRowMenu(page, rowKey) {
  const cell = page.locator(`[data-row="${rowKey}"] .is-title`).first()
  await cell.click({ position: { x: 40, y: 10 } })
  if (!(await page.locator('[role="menu"]').count())) await page.keyboard.press('Enter')
  return page.waitForSelector('[role="menu"]', { timeout: 4000 }).then(() => true).catch(() => false)
}
async function saveEditor(page, fill) {
  await page.waitForSelector('[data-theme-editor]', { timeout: 6000 })
  await fill(page.locator('[data-theme-editor]'))
  await page.locator('[data-theme-editor] button[type="submit"]').click()
  return page.waitForSelector('[data-theme-editor]', { state: 'detached', timeout: 8000 }).then(() => true).catch(() => false)
}
const sheetPath = space => `/spaces/${space}?view=sheet`

BLOCKS.push(['tab-theme', async c => {
  // A theme placed only on an added tab (not on any Space's Board tab) is a theme too: ✎ in the panel, Edit on its card.
  const sheet = c.sql(`select id from sheets order by created_at limit 1`)
  if (!sheet) { await c.ok(null, false, 'tab-only theme', 'no sheet tab in the lab'); return }
  const id = ids(c.sql(`insert into projects (id, name, is_theme, owner_id, standing) values (gen_random_uuid(), 'Lab tab theme ${rnd()}', true, (select id from members where email='${c.ADMIN}'), true) returning id`))[0]
  c.seeded.themes.push(id)
  c.sql(`insert into content_themes (id, project_id, sheet_id, position) values (gen_random_uuid(), '${id}', '${sheet}', 0)`)
  const task = seedTask(`Lab tab task ${rnd()}`, id, c.DIGITAL); c.seeded.tasks.push(task)
  const ctx = await c.login(c.browser, c.ADMIN); const p = await ctx.newPage()
  await go(p, `/spaces/digital-media?task=${task}`, '[data-tp-title]')
  await c.ok(p, await p.locator('[data-tp-theme-edit]').count() === 1, 'a theme placed only on an added tab has ✎ in the panel')
  await ctx.close()
}])

BLOCKS.push(['make-theme', async c => {
  // A project the tasks use like a theme, but that isn't one: an admin makes it a theme from the sheet.
  const pid = ids(c.sql(`insert into projects (id, name, is_theme, standing) values (gen_random_uuid(), 'Lab project ${rnd()}', false, true) returning id`))[0]
  c.seeded.themes.push(pid)
  const task = seedTask(`Lab project task ${rnd()}`, pid, c.DIGITAL); c.seeded.tasks.push(task)
  const key = `t:__none:${pid}`
  if (c.USER) {
    const uc = await c.login(c.browser, c.USER); const up = await uc.newPage()
    await go(up, sheetPath('digital-media'), '.fx-content-theme-row')
    const opened = await openRowMenu(up, key)
    await c.ok(up, !opened || await up.locator('[role="menu"] [data-menu-item="make"]').count() === 0, 'a member is not offered Make it a theme…')
    await uc.close()
  }
  const ctx = await c.login(c.browser, c.ADMIN); const p = await ctx.newPage()
  await go(p, sheetPath('digital-media'), '.fx-content-theme-row')
  await c.ok(p, await openRowMenu(p, key) && await p.locator('[role="menu"] [data-menu-item="make"]').count() === 1, 'an admin is offered Make it a theme…')
  await c.shot(p, '035-make-menu')
  await p.locator('[role="menu"] [data-menu-item="make"]').click()
  await p.locator('[data-make-theme-ok]').click()
  await p.waitForTimeout(2500)
  await c.ok(p, c.sql(`select is_theme from projects where id='${pid}'`) === 't', 'the project is now a theme')
  await c.ok(p, c.sql(`select count(*) from content_themes where project_id='${pid}' and space_id='${c.DIGITAL}' and sheet_id is null`) === '1', 'it is placed on the Digital Media sheet')
  await go(p, sheetPath('digital-media'), '.fx-content-theme-row')
  await c.ok(p, await openRowMenu(p, `t:${pid}`) && await p.locator('[role="menu"] [data-menu-item="edit"]').count() === 1, 'it now has Edit theme…')
  await ctx.close()
}])

BLOCKS.push(['borrowed', async c => {
  // A Content theme used by a Digital Media card shows there as on Content: its pillars, details and campaign colour.
  const id = ids(c.sql(`insert into projects (id, name, is_theme, owner_id, standing, frequency_count, frequency_period, campaign, campaign_color)
    values (gen_random_uuid(), 'Lab borrowed ${rnd()}', true, (select id from members where email='${c.ADMIN}'), true, 2, 'week', true, 'campaign-4') returning id`))[0]
  c.seeded.themes.push(id)
  c.sql(`insert into content_themes (id, project_id, space_id, position) values (gen_random_uuid(), '${id}', '${c.CONTENT}', 999999)`)
  const pa = ids(c.sql(`insert into content_pillars (id, project_id, name, sort_order) values (gen_random_uuid(), '${id}', 'Lab pillar A', 0) returning id`))[0]
  c.sql(`insert into content_pillars (id, project_id, name, sort_order) values (gen_random_uuid(), '${id}', 'Lab pillar B', 1)`)
  const task = seedTask(`Lab borrowed task ${rnd()}`, id, c.DIGITAL); c.seeded.tasks.push(task)
  c.sql(`update tasks set pillar_id='${pa}' where id='${task}'`)
  const ctx = await c.login(c.browser, c.ADMIN); const p = await ctx.newPage()
  await go(p, sheetPath('digital-media'), '.fx-content-theme-row')
  const key = `t:__none:${id}`
  await c.ok(p, await p.locator(`[data-row="p:__none:${id}:${pa}"]`).count() === 1, 'the borrowed theme shows its pillars on Digital Media')
  const tip = await p.locator(`[data-row="${key}"] .fx-content-theme`).getAttribute('title').catch(() => null)
  await c.ok(p, !!tip && /per week/.test(tip), 'hovering it shows its owner and frequency', tip ?? '')
  await c.ok(p, /fx-camp-campaign-4/.test(await p.locator(`[data-row="${key}"]`).getAttribute('class') ?? ''), 'it carries its campaign colour')
  await c.shot(p, '035-borrowed')
  const opened = await openRowMenu(p, `p:__none:${id}:${pa}`)
  await c.ok(p, opened && await p.locator('[role="menu"] [data-menu-item="edit"]').count() === 1, 'its pillar line opens the theme menu')
  await p.keyboard.press('Escape')
  // Only where this Space has cards: the theme isn't added to Digital Media's own list.
  await c.ok(p, c.sql(`select count(*) from content_themes where project_id='${id}'`) === '1', 'it is not copied onto Digital Media\'s sheet')
  await ctx.close()
}])

BLOCKS.push(['us1', async c => {
  const ctx = await c.login(c.browser, c.ADMIN); const p = await ctx.newPage()
  c.keep(c.dmTheme)
  await go(p, sheetPath('digital-media'), '.fx-content-theme-row')
  const key = `t:__none:${c.dmTheme}`
  await c.ok(p, await p.locator(`[data-row="${key}"]`).count() === 1, 'the Content theme shows as a group on Digital Media')
  const opened = await openRowMenu(p, key)
  const items = opened ? await p.locator('[role="menu"] [data-menu-item]').evaluateAll(els => els.map(e => e.getAttribute('data-menu-item'))) : []
  await c.ok(p, items.includes('edit') && items.includes('pillar'), 'left-click opens Edit theme… and + Pillar', JSON.stringify(items))
  await c.shot(p, '035-us1-menu')
  const newName = `Lab renamed ${rnd()}`
  await p.locator('[role="menu"] [data-menu-item="edit"]').click()
  const saved = await saveEditor(p, async f => {
    await f.locator('input[name="name"]').fill(newName)
    if (!(await f.locator('[data-theme-campaign]').isChecked())) await f.locator('[data-theme-campaign]').check()
    await f.locator('[data-theme-campaign-color="campaign-3"]').click()
  })
  await c.ok(p, saved, 'the editor saves and closes')
  await c.ok(p, (await p.locator('[data-theme-toast]').allInnerTexts()).some(x => /Theme saved/.test(x)), 'says Theme saved')
  const row = p.locator(`[data-row="${key}"]`)
  await p.waitForFunction(([k, n]) => document.querySelector(`[data-row="${k}"]`)?.textContent?.includes(n), [key, newName], { timeout: 8000 }).catch(() => {})
  await c.ok(p, (await row.innerText()).includes(newName), 'the Digital Media line shows the new name without a reload')
  await c.ok(p, /fx-camp-campaign-3/.test(await row.getAttribute('class') ?? ''), 'the line takes the campaign colour')
  await c.shot(p, '035-us1-after')
  const db = c.sql(`select name || '|' || campaign || '|' || coalesce(campaign_color,'') from projects where id='${c.dmTheme}'`)
  await c.ok(p, db === `${newName}|true|campaign-3`, 'saved to the theme', db)
  await go(p, sheetPath('content'), '.fx-content-theme-row')
  await c.ok(p, (await p.locator(`[data-row="t:${c.dmTheme}"]`).innerText().catch(() => '')).includes(newName), 'the Content sheet shows the same theme')
  await go(p, '/spaces/digital-media?view=board', 'main')
  await p.waitForTimeout(1500)
  await c.ok(p, await p.locator(`[data-card-campaign="${newName}"]`).count() > 0, 'its Digital Media card shows the campaign strip')
  // + Pillar from the same line.
  await go(p, sheetPath('digital-media'), '.fx-content-theme-row')
  if (await openRowMenu(p, key)) {
    await p.locator('[role="menu"] [data-menu-item="pillar"]').click()
    const pil = `Lab pillar ${rnd()}`
    await p.locator('.fx-sheet-pop-form input[name="name"]').fill(pil)
    await p.locator('.fx-sheet-pop-form button[type="submit"]').click()
    await p.waitForTimeout(2000)
    await c.ok(p, c.sql(`select count(*) from content_pillars where project_id='${c.dmTheme}' and name='${pil}'`) === '1', '+ Pillar adds a pillar to the theme')
  } else await c.ok(p, false, '+ Pillar adds a pillar to the theme', 'no menu')
  // The Content sheet's own theme menu is unchanged (Insert/Remove stay there).
  await go(p, sheetPath('content'), '.fx-content-theme-row')
  const own = await openRowMenu(p, `t:${c.dmTheme}`)
  const ownItems = own ? await p.locator('[role="menu"] [data-menu-item]').evaluateAll(els => els.map(e => e.getAttribute('data-menu-item'))) : []
  await c.ok(p, ownItems.includes('edit') && ownItems.includes('thRemove'), 'the Content sheet keeps its full theme menu', JSON.stringify(ownItems))
  await ctx.close()
}])

BLOCKS.push(['us2', async c => {
  const ctx = await c.login(c.browser, c.ADMIN); const p = await ctx.newPage()
  c.keep(c.dmTheme)
  await go(p, `/spaces/digital-media?task=${c.dmTask}`, '[data-tp-title]')
  const pen = p.locator('[data-tp-theme-edit]')
  await c.ok(p, await pen.count() === 1, 'the panel\'s Theme row has Edit theme (✎)')
  await c.shot(p, '035-us2-panel')
  await pen.click()
  const saved = await saveEditor(p, async f => { await f.locator('input[name="frequency"]').fill('3'); await f.locator('select[name="period"]').selectOption('week') })
  await c.ok(p, saved, 'one click opens the editor and it saves')
  await c.ok(p, c.sql(`select frequency_count || frequency_period from projects where id='${c.dmTheme}'`) === '3week', 'the frequency is saved on the theme')
  // The campaign badge (the theme is a campaign after us1; make sure).
  c.sql(`update projects set campaign=true, campaign_color=coalesce(campaign_color,'campaign-1') where id='${c.dmTheme}'`)
  await go(p, `/spaces/digital-media?task=${c.dmTask}`, '[data-tp-title]')
  const badge = p.locator('[data-tp-campaign]').first()
  await c.ok(p, await badge.count() === 1, 'a campaign task shows its badge')
  await badge.click()
  await p.waitForSelector('[role="menu"]', { timeout: 4000 }).catch(() => {})
  await c.ok(p, await p.locator('[data-tp-campaign-change]').count() === 1 && await p.locator('[role="menu"] [data-menu-item="edit"]').count() === 1, 'the badge opens Change theme… and Edit theme…')
  await c.shot(p, '035-us2-badge')
  await p.locator('[role="menu"] [data-menu-item="edit"]').click()
  await c.ok(p, await p.waitForSelector('[data-theme-editor]', { timeout: 5000 }).then(() => true).catch(() => false), 'Edit theme… from the badge opens the editor')
  await p.keyboard.press('Escape')
  // A board card: the campaign strip opens the theme menu, which ends with Edit theme….
  await go(p, '/spaces/digital-media?view=board', 'main')
  const strip = p.locator(`[data-card-campaign="${nameOf(c.dmTheme)}"]`).first()
  await strip.waitFor({ timeout: 15000 }).catch(() => {})
  await strip.click().catch(() => {})
  await c.ok(p, await p.locator('[data-card-edit-theme-edit]').count() === 1, 'the card\'s theme menu ends with Edit theme…')
  await c.shot(p, '035-us2-card')
  await p.locator('[data-card-edit-theme-edit]').click().catch(() => {})
  await c.ok(p, await p.waitForSelector('[data-theme-editor]', { timeout: 5000 }).then(() => true).catch(() => false), 'it opens the editor')
  await ctx.close()
}])

BLOCKS.push(['us3', async c => {
  const ctx = await c.login(c.browser, c.ADMIN); const p = await ctx.newPage()
  c.keep(c.dmTheme)
  // "Group by project" headings are the brand page's List (spec 025).
  await go(p, `/brands/${BRAND}?view=list`, '[data-list-view]')
  // Group by project, if the List isn't already.
  const sel = p.locator('select').filter({ has: p.locator('option[value="project"]') }).first()
  if (await sel.count()) await sel.selectOption('project').catch(() => {})
  await p.waitForTimeout(800)
  const btn = p.locator(`[data-project-group-menu="${c.dmTheme}"]`)
  await c.ok(p, await btn.count() === 1, 'the theme heading is a button')
  await c.ok(p, await p.locator('[data-project-group=""] button').count() === 0, '"No project" has no menu')
  await btn.click()
  await p.locator('[role="menu"] [data-menu-item="edit"]').click()
  const newName = `Lab heading ${rnd()}`
  await c.ok(p, await saveEditor(p, async f => { await f.locator('input[name="name"]').fill(newName) }), 'Edit theme… from the heading saves')
  await p.waitForFunction(n => [...document.querySelectorAll('[data-project-group]')].some(e => e.textContent.includes(n)), newName, { timeout: 8000 }).catch(() => {})
  await c.ok(p, await p.locator(`[data-project-group="${newName}"]`).count() === 1, 'the heading shows the new name')
  await c.shot(p, '035-us3-list')
  await ctx.close()
}])

BLOCKS.push(['us4', async c => {
  const ctx = await c.login(c.browser, c.ADMIN); const p = await ctx.newPage()
  if (c.userTheme) c.keep(c.userTheme)
  await go(p, '/projects', '[data-projects-filter="themes"]')
  await p.locator('[data-projects-filter="themes"]').click()
  await p.waitForSelector('[data-themes-list]', { timeout: 8000 })
  const rows = await p.locator('[data-theme-row]').count()
  const db = Number(c.sql(`select count(*) from projects where is_theme`))
  await c.ok(p, rows === db, 'every theme is listed', `${rows} of ${db}`)
  await c.ok(p, await p.locator('[data-theme-row-edit]').count() === rows, 'an admin can edit every theme')
  await c.shot(p, '035-us4-list')
  if (c.userTheme) {
    await p.locator(`[data-theme-row="${c.userTheme}"] [data-theme-row-edit]`).click()
    const newName = `Lab list ${rnd()}`
    await c.ok(p, await saveEditor(p, async f => { await f.locator('input[name="name"]').fill(newName) }), 'Edit from the list saves')
    await go(p, sheetPath('digital-media'), '.fx-content-theme-row')
    await c.ok(p, (await p.locator(`[data-row="t:${c.userTheme}"]`).innerText().catch(() => '')).includes(newName), 'the Digital Media sheet shows the change')
  }
  await ctx.close()
}])

BLOCKS.push(['rights', async c => {
  if (!c.USER) { await c.ok(null, false, 'rights', 'no plain user in the lab'); return }
  const ctx = await c.login(c.browser, c.USER); const p = await ctx.newPage()
  await go(p, sheetPath('digital-media'), '.fx-content-theme-row')
  const key = `t:__none:${c.dmTheme}`
  if (await p.locator(`[data-row="${key}"]`).count()) {
    const opened = await openRowMenu(p, key)
    await c.ok(p, !opened || await p.locator('[role="menu"] [data-menu-item="edit"]').count() === 0, 'a user gets no Edit theme… on someone else\'s theme')
    await c.ok(p, await p.locator('[data-tp-campaign-edit], [data-band-theme-menu], [data-project-group-menu]').count() === 0, 'and no theme buttons on the sheet')
    await p.keyboard.press('Escape')
  }
  if (c.userTheme) {
    const own = await openRowMenu(p, `t:${c.userTheme}`)
    await c.ok(p, own && await p.locator('[role="menu"] [data-menu-item="edit"]').count() === 1, 'the theme\'s owner gets Edit theme… on their own theme')
    await p.keyboard.press('Escape')
  }
  await go(p, `/spaces/digital-media?task=${c.dmTask}`, '[data-tp-title]')
  await c.ok(p, await p.locator('[data-tp-theme-edit]').count() === 0, 'no ✎ in the panel for someone else\'s theme')
  await go(p, '/projects', '[data-projects-filter="themes"]')
  await p.locator('[data-projects-filter="themes"]').click()
  await p.waitForSelector('[data-themes-list]', { timeout: 8000 })
  const edits = await p.locator('[data-theme-row-edit]').count()
  const ownN = Number(c.sql(`select count(*) from projects p join members m on m.id=p.owner_id where p.is_theme and m.email='${c.USER}'`))
  await c.ok(p, edits === ownN, 'on the Themes list a user can edit only their own themes', `${edits} edit buttons, owns ${ownN}`)
  await c.ok(p, await p.locator('[data-theme-row]').count() === Number(c.sql(`select count(*) from projects where is_theme`)), 'but sees every theme')
  await ctx.close()
  if (c.SUPER) {
    const sc = await c.login(c.browser, c.SUPER); const sp = await sc.newPage()
    await go(sp, '/projects', '[data-projects-filter="themes"]')
    await sp.locator('[data-projects-filter="themes"]').click()
    await sp.waitForSelector('[data-themes-list]', { timeout: 8000 })
    await c.ok(sp, await sp.locator('[data-theme-row-edit]').count() === await sp.locator('[data-theme-row]').count(), 'a superuser can edit every theme, as an admin can')
    await sc.close()
  }
}])

BLOCKS.push(['live', async c => {
  if (!c.USER) return
  c.keep(c.dmTheme)
  const a = await c.login(c.browser, c.ADMIN), u = await c.login(c.browser, c.USER)
  const pa = await a.newPage(), pu = await u.newPage()
  const key = `t:__none:${c.dmTheme}`
  await go(pa, sheetPath('digital-media'), '.fx-content-theme-row')
  await go(pu, sheetPath('digital-media'), '.fx-content-theme-row')
  await openRowMenu(pa, key)
  await pa.locator('[role="menu"] [data-menu-item="edit"]').click()
  const newName = `Lab live ${rnd()}`
  await saveEditor(pa, async f => { await f.locator('input[name="name"]').fill(newName) })
  const t0 = Date.now()
  const seen = await pu.waitForFunction(([k, n]) => document.querySelector(`[data-row="${k}"]`)?.textContent?.includes(n), [key, newName], { timeout: 15000, polling: 100 }).then(() => Date.now() - t0).catch(() => null)
  // The app checks for other people's changes every 5 s (SPD-05), then reloads the page's data.
  await c.ok(pu, seen !== null && seen <= 15000, 'another person\'s open sheet shows the new name (one change check + reload)', seen === null ? 'not seen in 15 s' : `${seen} ms`)
  await a.close(); await u.close()
}])

BLOCKS.push(['phone-ar', async c => {
  const ctx = await c.login(c.browser, c.ADMIN, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await ctx.addCookies([{ name: 'fluxo-locale', value: 'ar', url: BASE }])
  const p = await ctx.newPage()
  await go(p, `/spaces/digital-media?task=${c.dmTask}`, '[data-tp-title]')
  await c.ok(p, await p.evaluate(() => document.documentElement.dir) === 'rtl', 'Arabic reads right to left')
  const pen = p.locator('[data-tp-theme-edit]')
  await c.ok(p, /تعديل المحور/.test(await pen.getAttribute('aria-label') ?? ''), 'the ✎ is labelled in Arabic')
  await pen.click()
  await p.waitForSelector('[data-theme-editor]', { timeout: 6000 })
  const box = await p.locator('[data-theme-editor]').boundingBox()
  await c.ok(p, !!box && box.x >= 0 && box.x + box.width <= 390 + 1, 'the editor fits a 390 px screen', box ? `${Math.round(box.x)}–${Math.round(box.x + box.width)}` : '')
  await c.ok(p, /اسم المحور/.test(await p.locator('[data-theme-editor]').innerText()), 'the editor is in Arabic')
  await c.shot(p, '035-phone-ar-editor')
  await ctx.close()
}])

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const before = counts()
  const seeded = { themes: [], tasks: [] }
  const snaps = new Map()
  const keep = id => { if (!snaps.has(id)) snaps.set(id, snapshot(id)) }
  try {
    if (!DIGITAL) throw new Error('No Digital Media Space in the lab database')
    // The owner's case: a theme placed on the Content sheet whose task lives on Digital Media (there it is a
    // read-only group). And a theme only on Digital Media's sheet, owned by the plain user.
    const dmTheme = seedTheme(`Lab theme ${rnd()}`, ADMIN_ID, CONTENT); seeded.themes.push(dmTheme)
    const dmTask = seedTask(`Lab DM task ${rnd()}`, dmTheme, DIGITAL); seeded.tasks.push(dmTask)
    const userTheme = USER_ID ? seedTheme(`Lab user theme ${rnd()}`, USER_ID, DIGITAL) : null
    if (userTheme) { seeded.themes.push(userTheme); seeded.tasks.push(seedTask(`Lab user task ${rnd()}`, userTheme, DIGITAL)) }
    // The hours reminder would cover the page: mark it as already asked today.
    sql(`update members set hours_prompted_on = current_date where hours_prompted_on is distinct from current_date`)
    const ctx = { browser, login, ok, shot, sql, keep, seeded, BASE, ADMIN, USER, SUPER, DIGITAL, CONTENT, dmTheme, dmTask, userTheme }

    for (const [name, block] of BLOCKS) {
      if (!runs(name)) continue
      console.log(`\n${name}`)
      try { await block(ctx) } catch (e) { await ok(null, false, `${name} ran`, String(e?.message ?? e).slice(0, 200)) }
    }
  } catch (e) {
    await ok(null, false, 'setup', String(e?.stderr ?? e?.message ?? e).slice(0, 300))
  } finally {
    for (const [id, set] of snaps) if (!seeded.themes.includes(id)) sql(`update projects set ${set} where id='${id}'`)
    const t = seeded.tasks.map(x => `'${x}'`).join(',') || 'null'
    const th = seeded.themes.map(x => `'${x}'`).join(',') || 'null'
    sql(`delete from notifications where task_id in (${t}); delete from content_rows where task_id in (${t}); delete from tasks where id in (${t});
         delete from content_pillars where project_id in (${th}); delete from content_themes where project_id in (${th}); delete from projects where id in (${th})`)
    await browser.close()
    const after = counts()
    await ok(null, before === after, 'counts of projects and pillars are back', `${before} → ${after}`)
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
