/**
 * Spec 039 on the running app: Split the Space Board's first column by brand.
 *   node scripts/spreadsheet-lab/realapp/split-brands.cjs [base]      (ONLY=a,b runs some blocks; SHOTS=<dir> saves screenshots)
 * Lab database only (DATABASE_URL). Seeded tasks are removed in `finally`; the view_settings rows are put back exactly;
 * the task count and every task's (status, brand) are compared before and after.
 */
const { chromium, devices } = require('playwright')
const { execSync } = require('child_process')
const BASE = process.argv[2] || 'http://localhost:3000'
const DB = process.env.DATABASE_URL || 'postgresql://momentum:momentum@localhost:5432/momentum'
const sql = q => execSync(`psql "${DB}" -v ON_ERROR_STOP=1 -qAt`, { input: q }).toString().trim()
const SHOTS = process.env.SHOTS || null
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null
let pass = 0, fail = 0
const ok = async (page, cond, name, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name} ${extra}`); return }
  fail++; console.log(`  ✗ ${name} ${extra}`)
  if (page) await page.screenshot({ path: `${SHOTS ?? require('os').tmpdir()}/fail-039-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 60)}.png` }).catch(() => {})
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const ids = s => s.split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x))

const ADMIN = sql(`select email from members where access='admin' and password_hash is not null order by created_at limit 1`)
const ADMIN_ID = sql(`select id from members where email='${ADMIN}'`)
const CONTENT = sql(`select id from team_spaces where key='content'`)
// Another member who can open the Content Board.
const SUPER = sql(`select m.email from members m join team_space_members x on x.member_id = m.id and x.space_id = '${CONTENT}'
  where m.access <> 'admin' and m.password_hash is not null order by m.created_at limit 1`)
const BRANDS = sql(`select id || '|' || coalesce(nullif(trim(short_name), ''), name) || '|' || name from brands order by name`).split('\n').filter(Boolean).map(r => r.split('|'))
const byName = [...BRANDS].sort((a, b) => a[2].localeCompare(b[2], 'en')) // the sidebar's order (full name); short names shown
const counts = () => sql(`select count(*) || '|' || md5(coalesce(string_agg(id || ':' || status || ':' || coalesce(brand_id::text,'-'), ',' order by id), '')) from tasks`)
const status = id => sql(`select status || '|' || coalesce(brand_id::text,'-') from tasks where id='${id}'`)
const BOARD = '/spaces/content?view=board'

async function login(browser, email, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, ...opts })
  await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  return ctx
}
async function go(page, path, ready) {
  await page.goto(`${BASE}${path}`)
  await page.waitForSelector(ready, { timeout: 60000 })
  await page.waitForTimeout(1200)
  const later = page.getByRole('button', { name: /^(Later|Not now|لاحقًا|لاحقا|ليس الآن)$/ })
  if (await later.count()) await later.first().click().catch(() => {})
}
const settled = page => page.waitForTimeout(1500) // the unsaved change reaches the server after 500 ms
const brandCols = page => page.locator('[data-brand-column]').evaluateAll(els => els.map(e => ({
  id: e.getAttribute('data-brand-column'),
  name: e.querySelector('[data-brand-column-name]')?.textContent?.replace(/^\s*·\s*/, '').trim() ?? '',
  count: Number(e.querySelector('[data-column-count]')?.getAttribute('data-column-count') ?? -1),
  cards: [...e.querySelectorAll('[data-task-card]')].map(c => c.getAttribute('data-task-card')),
})))
const todoCount = async page => Number(await page.locator('[aria-label="To Do column"] [data-column-count]').first().getAttribute('data-column-count'))
/** A mouse drag the board's sensor accepts (it starts after 5 px). */
async function drag(page, from, to) {
  const a = await from.boundingBox(), b = await to.boundingBox()
  await page.mouse.move(a.x + a.width / 2, a.y + a.height * 0.55) // the card's body, not its top strip (check box, menu)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + 30, { steps: 4 })
  await page.mouse.move(b.x + b.width / 2, b.y + Math.min(b.height / 2, 120), { steps: 18 })
  await page.waitForTimeout(250)
  await page.mouse.up()
  await page.waitForTimeout(2500)
}

/** Seeded Content tasks, led by the admin: a To Do task per given brand (null = no brand), or another stage. */
function seed(c, list) {
  return list.map(([brandId, st], i) => {
    const id = ids(sql(`insert into tasks (id, name, task_owner_id, assignee_id, initiator_role, nine_stage, status, stage_date, priority, updated_at, created_at, content_type_label, brand_id)
      values (gen_random_uuid(), 'Lab ${c.tag} ${'ABCDEFGH'[i]}', '${ADMIN_ID}', '${ADMIN_ID}', 'Content Creator', false, '${st ?? 'todo'}', now(), 'Normal', now(), now(), 'Post', ${brandId ? `'${brandId}'` : 'null'}) returning id`))[0]
    sql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${CONTENT}', 'created')`)
    c.seeded.push(id)
    return id
  })
}
const clearViews = () => sql(`delete from view_settings where node like '%' and settings ? 'splitBrands'`)

const BLOCKS = []

BLOCKS.push(['split', async c => {
  const [x, y, z] = seed(c, [[byName[1][0]], [byName[2][0]], [null]])
  const ctx = await c.login(c.browser, ADMIN), page = await ctx.newPage()
  try {
    await go(page, BOARD, '[data-split-brands]')
    const before = await todoCount(page)
    await c.ok(page, (await page.locator('[data-split-brands]').count()) === 1, 'one Split by brand button, on To Do')
    await page.locator('[data-split-brands]').click()
    await page.waitForSelector('[data-brand-column]')
    await page.waitForTimeout(2500) // a column draws its first cards, then the rest while the browser is idle
    const cols = await brandCols(page)
    const expect = byName.map(b => b[1])
    await c.ok(page, JSON.stringify(cols.filter(k => k.id !== 'none').map(k => k.name)) === JSON.stringify(expect), 'a column for every brand, in name order', cols.map(k => `${k.name}:${k.count}`).join(', '))
    await c.ok(page, cols.some(k => k.id === 'none' && k.cards.includes(z)), 'No brand column holds the brand-less task')
    await c.ok(page, cols.reduce((n, k) => n + k.count, 0) === before, 'the counts add up to the old To Do count', `${before}`)
    const wrong = cols.flatMap(k => k.cards.filter(id => (sql(`select coalesce(brand_id::text,'none') from tasks where id='${id}'`) !== k.id)))
    await c.ok(page, wrong.length === 0, 'every card sits in its own brand\'s column', wrong.join(','))
    await c.ok(page, cols.find(k => k.id === byName[1][0])?.cards.includes(x) && cols.find(k => k.id === byName[2][0])?.cards.includes(y), 'seeded cards in their brand columns')
    await c.ok(page, (await page.locator('[data-merge-brands]').count()) === 1, 'one Merge button, on the first brand column')
    await c.ok(page, await page.locator('[data-save-view]').isVisible(), 'Save view appears (a Board view change)')
    await c.shot(page, '039-split')
    await page.locator('[data-merge-brands]').click()
    await page.waitForTimeout(800)
    await c.ok(page, !(await page.locator('[data-brand-column]').count()) && (await todoCount(page)) === before, 'Merge puts back one To Do column')
    await settled(page)
  } finally { await ctx.close(); clearViews() }
}])

BLOCKS.push(['only-first', async c => {
  const ctx = await c.login(c.browser, ADMIN), page = await ctx.newPage()
  try {
    await go(page, BOARD, '[data-split-brands]')
    const where = await page.locator('[data-split-brands]').evaluate(b => b.closest('[role="region"]')?.getAttribute('aria-label'))
    await c.ok(page, where === 'To Do column', 'the button is on To Do only', where)
    await go(page, '/spaces/design?view=board', '[data-column-head]')
    const d = await page.locator('[data-split-brands]').evaluateAll(bs => bs.map(b => b.closest('[role="region"]')?.getAttribute('aria-label')))
    await c.ok(page, d.length === 1 && /Ready For Design/i.test(d[0] ?? ''), 'Design has it on Ready For Design', d.join(','))
    await go(page, `/spaces/content/${byName[0][0]}?view=board`, '[data-column-head]')
    await c.ok(page, !(await page.locator('[data-split-brands]').count()), 'none on a Space › Brand folder')
    await page.goto(`${BASE}/board`); await page.waitForTimeout(4000)
    await c.ok(page, !(await page.locator('[data-split-brands]').count()), 'none on the Board page')
    await page.goto(`${BASE}/my-tasks`); await page.waitForTimeout(3000)
    await c.ok(page, !(await page.locator('[data-split-brands]').count()), 'none on My tasks')
  } finally { await ctx.close() }
}])

BLOCKS.push(['new-task', async c => {
  const ctx = await c.login(c.browser, ADMIN), page = await ctx.newPage()
  try {
    await go(page, BOARD, '[data-split-brands]')
    await page.locator('[data-split-brands]').click()
    const target = byName[2]
    const col = page.locator(`[data-brand-column="${target[0]}"]`)
    await col.getByRole('button').filter({ hasText: /new|task|\+/i }).last().click()
    await page.waitForSelector('[data-task-form-title]')
    await page.waitForTimeout(500)
    const html = await page.locator('[data-task-form-title]').evaluate(e => e.closest('[role="dialog"]')?.innerHTML ?? document.body.innerHTML)
    await c.ok(page, html.includes(target[1]), `"+ New task" in the ${target[1]} column opens the form with ${target[1]} chosen`)
    await c.shot(page, '039-new-task')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    await page.locator('[data-merge-brands]').click().catch(() => {})
    await settled(page)
  } finally { await ctx.close(); clearViews() }
}])

BLOCKS.push(['kept', async c => {
  const ctx = await c.login(c.browser, ADMIN), page = await ctx.newPage()
  const sctx = await c.login(c.browser, SUPER), sp = await sctx.newPage()
  try {
    await go(page, BOARD, '[data-split-brands]')
    await page.locator('[data-split-brands]').click()
    await settled(page)
    await go(page, BOARD, '[data-column-head]')
    await c.ok(page, (await page.locator('[data-brand-column]').count()) > 0 && await page.locator('[data-save-view]').isVisible(), 'after a reload it is still split, with Save view')
    await go(sp, BOARD, '[data-column-head]')
    await c.ok(sp, !(await sp.locator('[data-brand-column]').count()), 'another member does not see it')
    await page.locator('[data-save-view]').click()
    await page.waitForTimeout(2000)
    await go(sp, BOARD, '[data-column-head]')
    await c.ok(sp, (await sp.locator('[data-brand-column]').count()) > 0, 'after Save view they see it split too')
    // Back: Merge and save, then the other person's view is one column again.
    await go(page, BOARD, '[data-merge-brands]')
    await page.locator('[data-merge-brands]').click()
    await settled(page)
    if (await page.locator('[data-save-view]').count()) { await page.locator('[data-save-view]').click(); await page.waitForTimeout(2000) }
    await go(sp, BOARD, '[data-column-head]')
    await c.ok(sp, !(await sp.locator('[data-brand-column]').count()), 'Merge + Save view → one column for everyone')
  } finally { await ctx.close(); await sctx.close(); clearViews() }
}])

BLOCKS.push(['drag', async c => {
  const [f, o, p] = seed(c, [[byName[1][0]], [byName[2][0]], [byName[2][0], 'c-prog']])
  // Wide enough that the brand columns and C-In Progress are all on screen at once.
  const ctx = await c.login(c.browser, ADMIN, { viewport: { width: 2600, height: 1000 } }), page = await ctx.newPage()
  try {
    await go(page, BOARD, '[data-split-brands]')
    await page.locator('[data-split-brands]').click()
    await page.waitForSelector('[data-brand-column]')
    await page.waitForTimeout(2000)
    const before = status(f)
    // A card dropped on another brand's To Do column is refused.
    await drag(page, page.locator(`[data-task-card="${f}"]`).first(), page.locator(`[data-brand-column="${byName[2][0]}"] [data-column-head]`))
    await c.ok(page, await page.locator('[data-split-note]').isVisible(), 'a drop on another brand\'s column shows the note')
    await c.ok(page, status(f) === before, 'its stage and brand are unchanged', status(f))
    await c.ok(page, (await brandCols(page)).find(k => k.id === byName[1][0])?.cards.includes(f), 'the card stays in its own column')
    await c.shot(page, '039-refused')
    // From another stage onto a brand column: it moves to To Do and shows in its own brand's column.
    await drag(page, page.locator(`[data-task-card="${p}"]`).first(), page.locator(`[data-brand-column="${byName[1][0]}"] [data-column-head]`))
    await page.waitForTimeout(1500)
    await c.ok(page, status(p) === `todo|${byName[2][0]}`, 'a card from C-In Progress moves to To Do, brand unchanged', status(p))
    await c.ok(page, (await brandCols(page)).find(k => k.id === byName[2][0])?.cards.includes(p), 'and shows in its own brand\'s column')
    // Out of a brand column into another stage: as today.
    await drag(page, page.locator(`[data-task-card="${o}"]`).first(), page.locator('[aria-label="C-In Progress column"] [data-column-head]').first())
    await page.waitForTimeout(1500)
    await c.ok(page, status(o).startsWith('c-prog|'), 'dragging out of a brand column moves it as today', status(o))
    await page.locator('[data-merge-brands]').click().catch(() => {})
    await settled(page)
  } finally { await ctx.close(); clearViews() }
}])

BLOCKS.push(['phone-ar', async c => {
  const ctx = await c.login(c.browser, ADMIN, { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ar' })
  await ctx.addCookies([{ name: 'fluxo-locale', value: 'ar', url: BASE }])
  const page = await ctx.newPage()
  try {
    await go(page, BOARD, '[data-column-head]')
    // Turn it on as this person (the phone has no drag; the button works the same).
    await page.locator('[data-split-brands]').click()
    await page.waitForSelector('[data-brand-column]')
    const cols = await brandCols(page)
    await c.ok(page, cols.length > 0 && cols.every(k => k.count > 0), 'phone: only brands with tasks, stacked', cols.map(k => `${k.name}:${k.count}`).join(', '))
    await c.ok(page, (await page.locator('[data-merge-brands]').innerText()).includes('دمج'), 'Merge reads دمج in Arabic')
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    await c.ok(page, wide <= 1, 'no sideways page scroll', `${wide}px`)
    await c.shot(page, '039-phone-ar')
    await page.locator('[data-merge-brands]').click()
    await settled(page)
  } finally { await ctx.close(); clearViews() }
}])

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const before = counts()
  sql(`drop table if exists lab039_views; create table lab039_views as select * from view_settings`)
  const c = { browser, login, ok, shot, tag: `S${Math.floor(Math.random() * 1e6)}`, seeded: [] }
  try {
    if (!CONTENT || BRANDS.length < 3) throw new Error('The lab copy needs a Content Space and at least three brands')
    sql(`update members set hours_prompted_on = current_date where hours_prompted_on is distinct from current_date`)
    for (const [name, block] of BLOCKS) {
      if (ONLY && !ONLY.has(name)) continue
      console.log(`\n${name}`)
      try { await block(c) } catch (e) { await ok(null, false, `${name} ran`, String(e?.message ?? e).slice(0, 200)) }
    }
  } catch (e) {
    await ok(null, false, 'setup', String(e?.message ?? e).slice(0, 300))
  } finally {
    const t = c.seeded.map(x => `'${x}'`).join(',') || 'null'
    // Views first, on their own: whatever happens to the task clean-up, the view settings go back.
    sql(`delete from view_settings; insert into view_settings select * from lab039_views; drop table lab039_views`)
    for (const tbl of ['notifications', 'task_followers', 'task_assignees', 'task_space_stages', 'task_spaces', 'content_rows', 'task_field_values'])
      sql(`delete from ${tbl} where task_id in (${t})`)
    sql(`delete from tasks where id in (${t})`)
    await browser.close()
    const after = counts()
    await ok(null, before === after, 'tasks (count, every status and brand) and view settings are back', `${before.split('|')[0]} → ${after.split('|')[0]}`)
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
