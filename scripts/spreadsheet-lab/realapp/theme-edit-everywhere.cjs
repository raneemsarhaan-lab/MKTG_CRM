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
  const id = ids(sql(`insert into tasks (id, name, brand_id, content_type_label, task_owner_id, assignee_id, nine_stage, status, stage_date, priority, updated_at, project_id)
    values (gen_random_uuid(), '${name}', '${BRAND}', 'Post', '${ADMIN_ID}', '${ADMIN_ID}', false, 'c-prog', now(), 'Normal', now(), '${themeId}') returning id`))[0]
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

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const before = counts()
  const seeded = { themes: [], tasks: [] }
  const snaps = new Map()
  const keep = id => { if (!snaps.has(id)) snaps.set(id, snapshot(id)) }
  try {
    if (!DIGITAL) throw new Error('No Digital Media Space in the lab database')
    // A theme used only on Digital Media (owned by the admin), and one owned by the plain user.
    const dmTheme = seedTheme(`Lab DM theme ${rnd()}`, ADMIN_ID, DIGITAL); seeded.themes.push(dmTheme)
    const dmTask = seedTask(`Lab DM task ${rnd()}`, dmTheme, DIGITAL); seeded.tasks.push(dmTask)
    const userTheme = USER_ID ? seedTheme(`Lab user theme ${rnd()}`, USER_ID, DIGITAL) : null
    if (userTheme) { seeded.themes.push(userTheme); seeded.tasks.push(seedTask(`Lab user task ${rnd()}`, userTheme, DIGITAL)) }
    const ctx = { browser, login, ok, shot, sql, keep, BASE, ADMIN, USER, SUPER, DIGITAL, CONTENT, dmTheme, dmTask, userTheme }

    for (const [name, block] of BLOCKS) {
      if (!runs(name)) continue
      console.log(`\n${name}`)
      try { await block(ctx) } catch (e) { await ok(null, false, `${name} ran`, String(e?.message ?? e).slice(0, 200)) }
    }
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
