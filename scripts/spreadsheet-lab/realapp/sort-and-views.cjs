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
  if (page) await page.screenshot({ path: `${SHOTS ?? '.'}/fail-037-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png` }).catch(() => {})
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const rnd = () => Math.floor(Math.random() * 1e6)
const ids = s => s.split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x))

const ADMIN = sql(`select email from members where access='admin' and password_hash is not null order by created_at limit 1`)
const ADMIN_ID = sql(`select id from members where email='${ADMIN}'`)
const SUPER = sql(`select email from members where access='superuser' and password_hash is not null order by created_at limit 1`)
const USER = sql(`select email from members where access='user' and password_hash is not null order by created_at limit 1`)
const USER_ID = USER ? sql(`select id from members where email='${USER}'`) : ''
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
const orderOf = (page, sel, tag) => page.locator(sel).evaluateAll((els, tag) => els.map(e => (e.textContent || '').match(new RegExp(`Lab ${tag} (\\w+)`))?.[1]).filter(Boolean), tag)
const cardSel = '[data-card-id], [data-task-card]'

/** [name, async ctx => {}]: each story adds its blocks. */
const BLOCKS = []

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
    const c = { browser, login, ok, shot, sql, go, orderOf, cardSel, tag, seeded, field, BASE, ADMIN, ADMIN_ID, SUPER, USER, USER_ID, DIGITAL, NODE, BRAND }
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
