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
const CC_EMAIL = sql(`select email from members where id='${CC}'`)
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
const drop = ids => sql(`delete from notifications where task_id in ('${ids.join("','")}'); delete from content_rows where task_id in ('${ids.join("','")}') or title ~ '^Lab (campaign|hand|need|article|drag|linked|linked design) [0-9]+$'; delete from tasks where id in ('${ids.join("','")}')`)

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
    await p.click('[data-tp-campaign]')
    ok(!!(await p.waitForSelector('[data-project-picker]', { timeout: 5000 }).catch(() => null)), 'clicking the badge opens the theme')
    await p.keyboard.press('Escape')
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

    console.log('US2 — other move paths')
    // The board: drag a card one column right with the keyboard (dnd-kit's keyboard sensor).
    const drag = seedPost(`Lab drag ${rnd()}`); made.push(drag)
    await p.goto(`${BASE}/spaces/content?view=board`)
    await p.waitForSelector(`[data-task-card="${drag}"]`, { timeout: 60000 }); await p.waitForTimeout(800)
    // A mouse drag onto the C-Review column (dnd-kit's mouse sensor starts after 5 px).
    const head = p.locator('[data-column-head]', { hasText: /C-Review/i }).first()
    await p.locator(`[data-task-card="${drag}"]`).scrollIntoViewIfNeeded()
    const from = await p.locator(`[data-task-card="${drag}"]`).boundingBox()
    const to = await head.boundingBox()
    await p.mouse.move(from.x + from.width / 2, from.y + 20)
    await p.mouse.down()
    await p.mouse.move(from.x + from.width / 2 + 10, from.y + 30, { steps: 4 })
    await p.mouse.move(to.x + 40, to.y + 120, { steps: 25 })
    await p.waitForTimeout(250)
    await p.mouse.move(to.x + 44, to.y + 124, { steps: 2 })
    await p.waitForTimeout(500)
    await p.mouse.up(); await p.waitForTimeout(3000)
    await shot(p, 'board-drag')
    const dragged = sql(`select status from tasks where id='${drag}'`)
    ok(dragged === 'c-final', 'a board drag moved the card to C-Review', dragged)
    ok(via(drag, MM) === 'c-final', 'and the stage owner joined')
    // Linked media: moving the content task moves its design task (moveThroughMedia → syncContent).
    const BD = sql(`select id from members where role='Brand Director' order by name limit 1`)
    const GD = sql(`select id from members where role='Graphic Designer' order by name limit 1`)
    const DESIGN = sql(`select id from team_spaces where key='design'`)
    const content = seedPost(`Lab linked ${rnd()}`); made.push(content)
    sql(`update tasks set status='d-prog' where id='${content}'`)
    const media = sql(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,assignee_id,initiator_role,nine_stage,status,stage_date,priority,updated_at,media_board,content_task_id,entry_stage)
      select gen_random_uuid(), 'Lab linked design ${rnd()}', (select id from brands order by name limit 1), 'Post', '${CC}', '${GD}', 'Content Creator', false, 'd-prog', now(), 'Normal', now(), 'design', '${content}', 'r-design' returning id`).split('\n')[0]
    made.push(media)
    sql(`insert into task_spaces (task_id, space_id, added_via) values ('${media}', '${DESIGN}', 'handoff')`)
    await moveTo(p, content, 'D-Check')
    ok(sql(`select status from tasks where id='${media}'`) === 'd-check', 'the linked design task followed to D-Check')
    ok(via(media, BD) === 'd-check', 'its stage owner (Brand Director) joined it')
    await moveTo(p, content, 'F-Check')
    ok(sql(`select status from tasks where id='${media}'`) === 'final-check', 'and on to F-Check')
    ok(via(media, BD) === '', 'the Brand Director left when it moved on')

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
    const greyed = await p.$$eval('[data-field-row="Caption"] [data-field-via-all-types]', els => els.map(e => ({ x: !!e.querySelector('[data-field-detach]'), req: !!e.querySelector('[data-field-required]') })))
    ok(greyed.length > 0 && greyed.every(g => !g.x && g.req), 'the switch\'s type chips are greyed, with no ✕, and keep "Required from"', `${greyed.length} chips`)
    await shot(p, 'task-types')
    if (await p.$('[data-types-tab="types"]')) await p.click('[data-types-tab="types"]')
    await p.fill('[data-type-new-name]', newType)
    await p.click('[data-type-new]')
    await p.waitForTimeout(2000)
    ok(sql(`select count(*) from task_type_fields l join task_fields f on f.id=l.field_id where l.type_label='${newType}' and f.name_en in ('Caption','TOV') and l.via_all_types`) === '2', 'a new type gets Caption and TOV')
    ok(!errors.length, 'no page errors', errors[0] ?? '')
    await ctx.close()

    console.log('A user who doesn\'t own the theme')
    // The Content Creator can open the Content sheet; the theme is handed to someone else for this step.
    const ownerBefore = sql(`select coalesce(owner_id::text,'') from projects where id='${THEME}'`)
    sql(`update projects set owner_id='${MM}' where id='${THEME}'`)
    try {
      const uctx = await login(browser, CC_EMAIL)
      const u = await uctx.newPage()
      await u.goto(`${BASE}/spaces/content?view=sheet`)
      const sheet = await u.waitForSelector('.fx-content-theme-row', { timeout: 60000 }).then(() => true).catch(() => false)
      ok(sheet, 'the Content Creator opens the Content sheet')
      if (sheet) {
        await u.waitForTimeout(1200)
        await u.locator('.fx-content-theme-row', { hasText: THEME_NAME }).first().locator('.is-title').first().click({ position: { x: 40, y: 10 } })
        await u.keyboard.press('Enter'); await u.waitForTimeout(800)
        const items = await u.$$eval('[role="menu"] [role="menuitem"], [role="menu"] button', els => els.map(e => e.textContent?.trim()))
        ok(!items.some(t => /Edit/.test(t ?? '')), 'their theme menu has no Edit details', JSON.stringify(items))
        ok(!(await u.$('[data-theme-editor]')) && !(await u.$('[data-theme-campaign]')), 'so no campaign switch')
      }
      await uctx.close()
    } finally {
      sql(`update projects set owner_id=${ownerBefore ? `'${ownerBefore}'` : 'null'} where id='${THEME}'`)
    }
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
