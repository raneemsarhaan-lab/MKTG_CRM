/**
 * Spec 033 on the running app: special campaigns, stage owners, Caption and TOV on every type.
 *   node scripts/spreadsheet-lab/realapp/campaign-owner-fields.cjs [base]
 * - US1: a theme marked as a campaign (from its details on the Content sheet) puts a strip at the top of
 *   its cards, a badge in the panel's title row and a coloured band on the sheet; a user can't set it.
 * - US2: moving a Post into C-Review adds the Marketing Manager (marked "stage", notified); moving on removes
 *   them; someone added by hand stays.
 * - US3: an Article shows Caption and TOV (optional, no note); a Post still needs them before C-Review;
 *   Task types shows "All types" on; a new type gets the links.
 * Everything it changes is put back. SHOTS=<dir> saves screenshots.
 */
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const BASE = process.argv[2] || 'http://localhost:3000'
const DB = process.env.DATABASE_URL || 'postgresql://momentum:momentum@localhost:5432/momentum'
const sql = q => execSync(`psql "${DB}" -v ON_ERROR_STOP=1 -qAt`, { input: q }).toString().trim()
const SHOTS = process.env.SHOTS || null
let pass = 0, fail = 0
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log(`  ✓ ${name} ${extra}`) } else { fail++; console.log(`  ✗ ${name} ${extra}`) } }
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }

const ADMIN = sql(`select email from members where access='admin' and password_hash is not null order by created_at limit 1`)
const USER = sql(`select email from members where access='user' and password_hash is not null and role='Graphic Designer' order by created_at limit 1`)
const MM = sql(`select id from members where role='Marketing Manager' order by name limit 1`)
const CC = sql(`select id from members where role='Content Creator' order by name limit 1`)
const CONTENT = sql(`select id from team_spaces where key='content'`)
// A theme on the Content sheet (not on an added tab), and how it was.
const THEME = sql(`select t.project_id from content_themes t join projects p on p.id=t.project_id where t.space_id='${CONTENT}' and t.sheet_id is null and p.is_theme order by t.position limit 1`)
const THEME_NAME = sql(`select name from projects where id='${THEME}'`)
const themeBefore = sql(`select campaign || '|' || coalesce(campaign_color,'') from projects where id='${THEME}'`)
const rnd = () => Math.floor(Math.random() * 1e6)

function seedPost(name) {
  const id = sql(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,assignee_id,initiator_role,nine_stage,status,stage_date,priority,updated_at,project_id,auto_linked_at)
    select gen_random_uuid(), '${name}', (select id from brands order by name limit 1), 'Post', '${CC}', '${CC}', 'Content Creator', false, 'c-prog', now(), 'Normal', now(), '${THEME}', now() returning id`).split('\n')[0]
  sql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${CONTENT}', 'created')`)
  // Caption and TOV filled, so the move to C-Review is allowed.
  sql(`insert into task_field_values (task_id, field_id, value) select '${id}', f.id, '"lab"' from task_fields f where f.name_en in ('Caption','TOV') and f.retired_at is null`)
  return id
}
const drop = ids => sql(`delete from notifications where task_id in ('${ids.join("','")}'); delete from content_rows where task_id in ('${ids.join("','")}') or title ~ '^Lab (campaign|hand|need|article) [0-9]+$'; delete from tasks where id in ('${ids.join("','")}')`)

async function login(browser, email, viewport = { width: 1440, height: 950 }) {
  const ctx = await browser.newContext({ viewport })
  await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  return ctx
}
async function openTask(p, id) {
  await p.goto(`${BASE}/board?task=${id}`)
  await p.waitForSelector('[data-tp-title]', { timeout: 40000 }); await p.waitForTimeout(1200)
}
async function moveTo(p, id, stageText) {
  await openTask(p, id)
  await p.click('[data-tp-stage]')
  await p.locator('[role="listbox"][aria-label="Move to a stage"] [role="option"]', { hasText: stageText }).first().click()
  await p.waitForTimeout(2500)
}
const via = (task, member) => sql(`select coalesce(via_stage,'(hand)') from task_assignees where task_id='${task}' and member_id='${member}'`)

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const made = []
  const newType = `Lab type ${rnd()}`
  try {
    const ctx = await login(browser, ADMIN)
    const p = await ctx.newPage()
    const errors = []; p.on('pageerror', e => errors.push(e.message))

    console.log('US1 — a special campaign')
    const post = seedPost(`Lab campaign ${rnd()}`); made.push(post)
    // The theme's details on the Content sheet: its row menu › Edit details.
    await p.goto(`${BASE}/spaces/content?view=sheet`)
    await p.waitForSelector('.fx-content-theme-row', { timeout: 60000 }); await p.waitForTimeout(1500)
    const band = p.locator('.fx-content-theme-row', { hasText: THEME_NAME }).first()
    await band.locator('.is-title').first().click({ position: { x: 40, y: 10 } })
    await p.keyboard.press('Enter')
    const edit = p.locator('[role="menu"] [role="menuitem"], [role="menu"] button', { hasText: /Edit/ }).first()
    if (await edit.count()) await edit.click()
    const opened = await p.waitForSelector('[data-theme-editor]', { timeout: 8000 }).then(() => true).catch(() => false)
    ok(opened, 'the theme\'s details open from its row')
    if (opened) {
      if (!(await p.isChecked('[data-theme-campaign]'))) await p.click('[data-theme-campaign]')
      await p.click('[data-theme-campaign-color="campaign-3"]')
      await shot(p, 'theme-editor')
      await p.click('[data-theme-editor] button[type="submit"]')
      await p.waitForTimeout(2000)
    } else sql(`update projects set campaign=true, campaign_color='campaign-3' where id='${THEME}'`)
    ok(sql(`select campaign || '|' || coalesce(campaign_color,'') from projects where id='${THEME}'`) === 'true|campaign-3', 'the campaign and its colour are saved')
    await p.goto(`${BASE}/spaces/content?view=sheet`)
    await p.waitForSelector('.fx-content-theme-row', { timeout: 60000 }); await p.waitForTimeout(1500)
    ok(await p.locator('.fx-content-theme-row.fx-campaign-cell', { hasText: THEME_NAME }).count() > 0, 'the theme\'s band on the sheet takes the colour')
    await p.goto(`${BASE}/spaces/content?view=board`)
    await p.waitForSelector(`[data-task-card="${post}"]`, { timeout: 60000 }); await p.waitForTimeout(800)
    const first = await p.$eval(`[data-task-card="${post}"]`, el => { const s = el.querySelector('[data-card-campaign]'); return s ? { name: s.getAttribute('data-card-campaign'), top: s.getBoundingClientRect().top - el.getBoundingClientRect().top, bg: getComputedStyle(s).backgroundColor } : null })
    ok(!!first && first.name === THEME_NAME && first.top <= 2, 'the card\'s first label is the campaign strip', JSON.stringify(first))
    ok(!!first && first.bg === 'rgb(124, 58, 237)', 'in the chosen colour (purple)')
    await shot(p, 'campaign-card')
    await openTask(p, post)
    ok(await p.$eval('[data-tp-title]', el => !!el.querySelector('[data-tp-campaign]')), 'the panel shows the campaign badge in the title row')
    await shot(p, 'campaign-panel')

    console.log('US2 — the stage owner')
    await moveTo(p, post, 'C-Review')
    ok(sql(`select status from tasks where id='${post}'`) === 'c-final', 'the Post moved to C-Review')
    ok(via(post, MM) === 'c-final', 'the Marketing Manager joined, marked for C-Review')
    // Told — unless they made the move themselves (in the lab data the admin is the Marketing Manager).
    const actorIsMM = sql(`select id from members where email='${ADMIN}'`) === MM
    ok(sql(`select count(*) from notifications where task_id='${post}' and kind='assigned' and recipient_id='${MM}'`) === (actorIsMM ? '0' : '1'), actorIsMM ? 'not told about their own move' : 'and was told')
    await openTask(p, post)
    ok(!!(await p.$('[data-tp-row="people"] [data-tp-via-stage="c-final"]')), 'People shows the stage mark')
    await shot(p, 'stage-owner-people')
    ok(sql(`select assignee_id from tasks where id='${post}'`) === CC, 'the lead is unchanged')
    await moveTo(p, post, 'Ready For Design')
    ok(sql(`select status from tasks where id='${post}'`) === 'r-design', 'moved on to Ready For Design')
    ok(via(post, MM) === '', 'the auto-added owner left')
    // Someone added by hand stays.
    const hand = seedPost(`Lab hand ${rnd()}`); made.push(hand)
    sql(`insert into task_assignees (task_id, member_id, position) values ('${hand}', '${CC}', 0), ('${hand}', '${MM}', 1)`)
    await moveTo(p, hand, 'C-Review')
    ok(via(hand, MM) === '(hand)', 'an owner already on the task stays as added by hand')
    await moveTo(p, hand, 'Ready For Design')
    ok(via(hand, MM) === '(hand)', 'and stays after the task moves on')

    console.log('US3 — Caption and TOV on every type')
    const art = sql(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,assignee_id,initiator_role,nine_stage,status,stage_date,priority,updated_at)
      select gen_random_uuid(), 'Lab article ${rnd()}', (select id from brands order by name limit 1), 'Article', '${CC}', '${CC}', 'Content Creator', false, 'c-prog', now(), 'Normal', now() returning id`).split('\n')[0]
    made.push(art)
    sql(`insert into task_spaces (task_id, space_id, added_via) values ('${art}', '${CONTENT}', 'created')`)
    await openTask(p, art)
    ok(!!(await p.$('[data-field-section="Caption"]')) && !!(await p.$('[data-field-section="TOV"]')), 'an Article shows Caption and TOV')
    ok(!(await p.$('[data-tp-need]')), 'optional there: no needed-next note')
    await shot(p, 'article-fields')
    const need = seedPost(`Lab need ${rnd()}`); made.push(need)
    sql(`delete from task_field_values where task_id='${need}'`)
    await openTask(p, need)
    const note = await p.$eval('[data-tp-need]', el => el.textContent).catch(() => '')
    ok(/Caption/.test(note) && /TOV/.test(note), 'a Post still needs both before C-Review', note)
    await p.goto(`${BASE}/task-types`)
    await p.waitForSelector('[data-types-tab]', { timeout: 40000 })
    if (await p.$('[data-types-tab="fields"]')) await p.click('[data-types-tab="fields"]')
    await p.waitForSelector('[data-field-all-types="Caption"]', { timeout: 20000 })
    ok(await p.isChecked('[data-field-all-types="Caption"]') && await p.isChecked('[data-field-all-types="TOV"]'), 'Task types shows "All types" on for Caption and TOV')
    await shot(p, 'task-types')
    if (await p.$('[data-types-tab="types"]')) await p.click('[data-types-tab="types"]')
    await p.fill('[data-type-new-name]', newType)
    await p.click('[data-type-new]')
    await p.waitForTimeout(2000)
    ok(sql(`select count(*) from task_type_fields l join task_fields f on f.id=l.field_id where l.type_label='${newType}' and f.name_en in ('Caption','TOV') and l.via_all_types`) === '2', 'a new type gets Caption and TOV')
    ok(!errors.length, 'no page errors', errors[0] ?? '')
    await ctx.close()

    console.log('A user (not the theme\'s owner)')
    const uctx = await login(browser, USER)
    const u = await uctx.newPage()
    await u.goto(`${BASE}/spaces/content?view=sheet`)
    const sheet = await u.waitForSelector('.fx-content-theme-row', { timeout: 30000 }).then(() => true).catch(() => false)
    if (sheet) {
      await u.waitForTimeout(1200)
      await u.locator('.fx-content-theme-row', { hasText: THEME_NAME }).first().locator('.is-title').first().click({ position: { x: 40, y: 10 } })
      await u.keyboard.press('Enter'); await u.waitForTimeout(600)
      const e2 = u.locator('[role="menu"] [role="menuitem"], [role="menu"] button', { hasText: /Edit/ }).first()
      if (await e2.count()) await e2.click()
      await u.waitForTimeout(600)
    }
    ok(!(await u.$('[data-theme-campaign]')), 'but can\'t set a campaign', sheet ? '' : '(no Content sheet for this user)')
    await uctx.close()
  } finally {
    const [c, col] = themeBefore.split('|')
    sql(`update projects set campaign=${c === 'true'}, campaign_color=${col ? `'${col}'` : 'null'} where id='${THEME}'`)
    if (made.length) drop(made)
    sql(`delete from content_types where label='${newType}'`)
    await browser.close()
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
