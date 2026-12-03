/**
 * Spec 034 on the running app: fast moves between Spaces, folders and brands.
 *   node scripts/spreadsheet-lab/realapp/fast-nav.cjs [base]
 * Seeds a few uniquely named tasks (removed at the end) and checks, story by story:
 * - US1: a Space page carries only its Space's tasks (and their linked tasks); going back to a
 *   Space within 60 s needs no new page data; a change made elsewhere still shows within seconds.
 * - US2: a Space › Brand folder, a brand page and My tasks carry only their tasks; long board
 *   columns draw 30 cards, then the rest as they scroll, with search and the count still whole.
 * - US3: page data has no comment bodies or descriptions; cards keep their counts; the task panel
 *   loads its description and comments on open; comment links still work.
 * - US4: a sidebar click shows the page's frame within 0.1 s; it mirrors in Arabic.
 * Logs in the lab admin (oldest admin with a password) with the lab password.
 */
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const BASE = process.argv[2] || 'http://localhost:3000'
const DB = process.env.DATABASE_URL || 'postgresql://momentum:momentum@localhost:5432/momentum'
const sql = q => execSync(`psql "${DB}" -v ON_ERROR_STOP=1 -qAt`, { input: q }).toString().trim()
let pass = 0, fail = 0
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log(`  ✓ ${name} ${extra}`) } else { fail++; console.log(`  ✗ ${name} ${extra}`) } }
const errors = []

const ADMIN_ID = sql(`select id from members where access='admin' and password_hash is not null order by created_at limit 1`)
const ADMIN = sql(`select email from members where id='${ADMIN_ID}'`)
const spaceId = key => sql(`select id from team_spaces where key='${key}'`)
const BRAND = sql(`select id from brands order by name limit 1`)
const OTHER_BRAND = sql(`select id from brands where id <> '${BRAND}' order by name limit 1`)
const TAG = `FastNav ${Date.now().toString(36)}`
const seeded = []

/** A task in the given Spaces, with a unique name (and optionally a brand, an owner, a description). */
function seedTask(label, spaces, { brand = BRAND, owner = ADMIN_ID, status = 'c-prog', description = null } = {}) {
  const name = `${TAG} ${label}`
  const id = sql(`insert into tasks (id, name, brand_id, content_type_label, task_owner_id, initiator_role, nine_stage, status, stage_date, priority, hours_estimate, updated_at, description)
    values (gen_random_uuid(), '${name}', ${brand ? `'${brand}'` : 'null'}, 'Post', '${owner}', 'Content Creator', true, '${status}', now(), 'Normal', 1, now(), ${description ? `'${description}'` : 'null'}) returning id`).split('\n')[0]
  spaces.forEach((s, i) => sql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${spaceId(s)}', '${i === 0 ? 'created' : 'manual'}') on conflict do nothing`))
  seeded.push(id)
  return { id, name }
}
function cleanup() {
  if (!seeded.length) return
  const list = seeded.map(i => `'${i}'`).join(',')
  sql(`delete from notifications where task_id in (${list})`)
  sql(`delete from task_comments where task_id in (${list})`)
  sql(`delete from task_spaces where task_id in (${list})`)
  sql(`update tasks set content_task_id = null where id in (${list})`)
  sql(`delete from tasks where id in (${list})`)
}

/** The page's full HTML: the same data a client navigation receives, so a task's name shows whether it was sent. */
async function html(ctx, url) { const r = await ctx.request.get(BASE + url); return r.text() }
const has = (text, name) => text.includes(name)

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.request.post(`${BASE}/api/login`, { data: { email: ADMIN, password: process.env.LAB_PASSWORD || 'lab-pass-1' } })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  try {
    // Story assertions are added by T013 (US1), T021 (US2), T031 (US3) and T037 (US4).
    ok(!!BRAND && !!spaceId('content') && !!spaceId('design'), 'lab data has a brand and the Content and Design Spaces')
    ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' / '))
  } catch (e) { fail++; console.log('  ✗ ERROR', String(e).slice(0, 300)) }
  finally {
    cleanup()
    await browser.close()
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); cleanup(); process.exit(1) })
