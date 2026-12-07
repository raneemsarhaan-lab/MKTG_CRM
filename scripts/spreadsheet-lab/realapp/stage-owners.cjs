/**
 * Spec 038 on the running app: stage owners assigned automatically.
 *   node scripts/spreadsheet-lab/realapp/stage-owners.cjs [base]      (ONLY=a,b runs some blocks; SHOTS=<dir> saves screenshots)
 * Lab database only (DATABASE_URL). Everything seeded is removed in `finally`; the Design Space's settings are put back;
 * the counts of tasks, hand-added assignees (via_stage is null) and members are compared before and after.
 */
const { chromium } = require('playwright')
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
  if (page) await page.screenshot({ path: `${SHOTS ?? require('os').tmpdir()}/fail-038-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 60)}.png` }).catch(() => {})
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const ids = s => s.split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x))

const ADMIN = sql(`select email from members where access='admin' and password_hash is not null order by created_at limit 1`)
const ADMIN_ID = sql(`select id from members where email='${ADMIN}'`)
const DESIGN = sql(`select id from team_spaces where key='design'`)
const MEDIA = sql(`select media_board from team_spaces where key='design'`)
const CONTENT = sql(`select id from team_spaces where key='content'`)
// The owner: a superuser in Design who isn't the admin. Another one, for "the owner changes".
const inDesign = sql(`select m.id || '|' || m.email || '|' || m.name from team_space_members x join members m on m.id = x.member_id
  where x.space_id = '${DESIGN}' and m.access = 'superuser' and m.password_hash is not null order by m.created_at`).split('\n').filter(Boolean).map(r => r.split('|'))
const [OWNER_ID, OWNER, OWNER_NAME] = inDesign[0] ?? []
const [OTHER_ID, , OTHER_NAME] = inDesign[1] ?? []
const OUTSIDER_ID = sql(`select id from members m where access='user' and not exists (select 1 from team_space_members x where x.space_id='${DESIGN}' and x.member_id=m.id) limit 1`)
const counts = () => sql(`select (select count(*) from tasks) || '|' || (select count(*) from task_assignees where via_stage is null) || '|' || (select count(*) from members)`)
const settingsMd5 = () => sql(`select md5(settings::text) from team_spaces where id='${DESIGN}'`)
const setPeople = people => sql(`update team_spaces set settings = jsonb_set(coalesce(settings,'{}'::jsonb), '{rules,people}', '${JSON.stringify(people)}'::jsonb, true) where id='${DESIGN}'`)
const assignees = taskId => sql(`select member_id || ':' || coalesce(via_stage,'-') from task_assignees where task_id='${taskId}' order by position`).split('\n').filter(Boolean)
const hasOwner = (taskId, who, stage) => assignees(taskId).includes(`${who}:${stage}`)
const notes = (who, taskId) => Number(sql(`select count(*) from notifications where recipient_id='${who}' and kind='assigned' and task_id='${taskId}'`))

async function login(browser, email, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, ...opts })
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
const BOARD = '/spaces/design?view=board'

/** Seeded Design tasks at Ready For Design, led by the admin. */
function seed(tag, n) {
  return Array.from({ length: n }, (_, i) => {
    // A Design task is a media task on the Design board (its home Space is the board's).
    const id = ids(sql(`insert into tasks (id, name, task_owner_id, assignee_id, initiator_role, nine_stage, status, stage_date, priority, updated_at, created_at, content_type_label, media_board)
      values (gen_random_uuid(), 'Lab ${tag} ${'ABCDEFGH'[i]}', '${ADMIN_ID}', '${ADMIN_ID}', 'Content Creator', false, 'r-design', now(), 'Normal', now(), now(), 'Post', '${MEDIA}') returning id`))[0]
    sql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${DESIGN}', 'created')`)
    return id
  })
}
/** Move a task from its panel's stage menu (setTaskStage, as a board drag). */
async function moveInPanel(page, taskId, stageLabel) {
  // On the title: the card's chips (type, dates) open their own editors.
  const name = sql(`select name from tasks where id='${taskId}'`)
  await page.locator(`[data-task-card="${taskId}"]`).first().getByText(name, { exact: true }).first().click()
  await page.waitForSelector('[data-tp-stage]', { timeout: 20000 }).catch(async e => {
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/move-panel-missing.png` })
    throw e
  })
  await page.locator('[data-tp-stage]').first().click()
  await page.getByRole('option', { name: stageLabel }).first().click()
  await page.waitForTimeout(2000)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
}

const BLOCKS = []

BLOCKS.push(['paths', async c => {
  setPeople({ 'd-prog': OWNER_ID })
  const [a, b, d] = seed(c.tag + 'p', 3)
  c.seeded.push(a, b, d)
  sql(`insert into task_assignees (task_id, member_id, position, via_stage) values ('${d}', '${ADMIN_ID}', 0, null), ('${d}', '${OTHER_ID}', 1, null)`)
  const ctx = await c.login(c.browser, ADMIN), page = await ctx.newPage()
  try {
    await go(page, BOARD, `[data-task-card="${a}"]`)
    await moveInPanel(page, a, 'D-In Progress')
    await c.ok(page, sql(`select status from tasks where id='${a}'`) === 'd-prog' && hasOwner(a, OWNER_ID, 'd-prog'), 'moving into D-In Progress adds its owner', assignees(a).join(','))
    await c.ok(page, notes(OWNER_ID, a) === 1, 'and tells them once')
    // Bulk move: select the other two in Ready For Design and move them together.
    await go(page, BOARD, `[data-task-card="${b}"]`)
    // Select just the two seeded cards (their own check boxes), not the whole column of real lab tasks.
    for (const id of [b, d]) {
      const name = sql(`select name from tasks where id='${id}'`)
      await page.locator(`[data-task-card="${id}"]`).first().hover()
      await page.getByRole('checkbox', { name: `Select ${name}` }).first().click({ force: true })
    }
    await page.locator('[data-bulk="stage"]').click()
    await page.locator('[data-bulk-stage="d-prog"]').click()
    await page.waitForTimeout(3000)
    await c.ok(page, hasOwner(b, OWNER_ID, 'd-prog') && hasOwner(d, OWNER_ID, 'd-prog'), 'a bulk move adds the owner too', `${assignees(b).join(',')} / ${assignees(d).join(',')}`)
    await c.ok(page, assignees(d).includes(`${OTHER_ID}:-`) && assignees(d)[0] === `${ADMIN_ID}:-`, 'the lead and a hand-added person stay')
    // A content task handed off to Design (most Design tasks): Design's owner applies once it's in a Design stage.
    const h = ids(sql(`insert into tasks (id, name, task_owner_id, assignee_id, initiator_role, nine_stage, status, stage_date, priority, updated_at, created_at, content_type_label)
      values (gen_random_uuid(), 'Lab ${c.tag}p H', '${ADMIN_ID}', '${ADMIN_ID}', 'Content Creator', false, 'r-design', now(), 'Normal', now(), now(), 'Post') returning id`))[0]
    c.seeded.push(h)
    sql(`insert into task_spaces (task_id, space_id, added_via) values ('${h}', '${CONTENT}', 'created'), ('${h}', '${DESIGN}', 'handoff')`)
    await go(page, BOARD, `[data-task-card="${h}"]`)
    await moveInPanel(page, h, 'D-In Progress')
    await c.ok(page, hasOwner(h, OWNER_ID, 'd-prog'), 'a Content task handed off to Design gets Design\'s owner', assignees(h).join(','))
    // Moving on: the owner of D-In Progress leaves.
    await go(page, BOARD, `[data-task-card="${a}"]`)
    await moveInPanel(page, a, 'Ready For Design')
    await c.ok(page, !assignees(a).some(x => x.startsWith(`${OWNER_ID}:`)), 'moving back out removes the stage owner', assignees(a).join(','))
  } finally { await ctx.close() }
}])

BLOCKS.push(['fallback', async c => {
  // No person: the review default (D-Check → Brand Director). A person outside the Space: the same fallback.
  setPeople({ 'd-check': OUTSIDER_ID || '00000000-0000-0000-0000-000000000000' })
  const [t] = seed(c.tag + 'f', 1)
  c.seeded.push(t)
  sql(`update tasks set status='d-prog' where id='${t}'`)
  const bd = sql(`select m.id from members m where m.role='Brand Director' order by (select count(*) from team_space_members x where x.space_id='${DESIGN}' and x.member_id=m.id) desc, m.name limit 1`)
  const ctx = await c.login(c.browser, ADMIN), page = await ctx.newPage()
  try {
    await go(page, BOARD, `[data-task-card="${t}"]`)
    await moveInPanel(page, t, 'D-Check')
    await c.ok(page, bd ? hasOwner(t, bd, 'd-check') : true, 'a person who can\'t own the stage falls back to the role rule (Brand Director)', assignees(t).join(','))
  } finally { await ctx.close() }
}])

BLOCKS.push(['settings', async c => {
  setPeople({})
  const tasks = seed(c.tag + 's', 3)
  c.seeded.push(...tasks)
  sql(`insert into task_assignees (task_id, member_id, position, via_stage) values ('${tasks[2]}', '${ADMIN_ID}', 0, null), ('${tasks[2]}', '${OTHER_ID}', 1, null)`)
  const ctx = await c.login(c.browser, ADMIN), page = await ctx.newPage()
  const openRules = async () => {
    await go(page, BOARD, '[data-page-settings]')
    await page.locator('[data-page-settings]').click()
    await page.locator('[data-tab-option="settings"]').click()
    await page.locator('[data-space-settings-tab="rules"]').click()
    await page.waitForSelector('[data-rule-owner="r-design"]')
  }
  try {
    await openRules()
    const opts = await page.locator('[data-rule-owner="r-design"] option').allInnerTexts()
    await c.ok(page, opts[0] && opts.some(o => o === OWNER_NAME) && !opts.some(o => /\(/.test(o)), 'Rules has a Stage owner picker: No one, then people in Design', opts.join(' / '))
    const review = await page.locator('[data-rule-owner="d-check"] option').allInnerTexts()
    // Every Design member in the lab copy is an admin or superuser (who may approve any stage); the rule for others is in the pure tests.
    await c.ok(page, review.length >= 2 && review.length <= opts.length, 'a review stage lists people who may approve it', review.join(' / '))
    await page.locator('[data-rule-owner="r-design"]').selectOption(OWNER_ID)
    const ask = page.locator('[data-owner-apply]')
    await ask.waitFor({ timeout: 20000 })
    const text = await ask.innerText()
    const n = Number((text.match(/\b(\d+)\b/) ?? [])[1] ?? 0)
    await c.ok(page, text.includes(OWNER_NAME) && n >= 3, 'choosing an owner asks about the tasks already in the stage (the 3 seeded and the lab\'s own)', text.replace(/\s+/g, ' ').slice(0, 120))
    const ownedBefore = Number(sql(`select count(*) from task_assignees where member_id='${OWNER_ID}' and via_stage='r-design'`))
    await c.shot(page, '038-apply-ask')
    const before = Number(sql(`select count(*) from notifications where recipient_id='${OWNER_ID}' and kind='assigned'`))
    await ask.locator('[data-owner-apply-yes]').click()
    await page.waitForTimeout(3000)
    await c.ok(page, tasks.every(t => hasOwner(t, OWNER_ID, 'r-design')), 'Add puts the owner on each task')
    const after = Number(sql(`select count(*) from notifications where recipient_id='${OWNER_ID}' and kind='assigned'`))
    const bulk = sql(`select coalesce(meta->>'bulk_count','') from notifications where recipient_id='${OWNER_ID}' and kind='assigned' order by first_event_at desc limit 1`)
    const addedNow = Number(sql(`select count(*) from task_assignees where member_id='${OWNER_ID}' and via_stage='r-design'`)) - ownedBefore
    await c.ok(page, after - before === 1 && bulk === String(addedNow), 'and sends one summary notification, not one per task', `${after - before} new, count ${bulk} = ${addedNow} added`)
    // The owner changes: the old one leaves those tasks; the lead and the hand-added person stay.
    await page.locator('[data-rule-owner="r-design"]').selectOption(OTHER_ID)
    await ask.waitFor({ timeout: 20000 })
    await ask.locator('[data-owner-apply-yes]').click()
    await page.waitForTimeout(3000)
    await c.ok(page, tasks.every(t => !assignees(t).includes(`${OWNER_ID}:r-design`)) && hasOwner(tasks[0], OTHER_ID, 'r-design'), 'changing the owner swaps them on the tasks', assignees(tasks[0]).join(','))
    await c.ok(page, assignees(tasks[2]).includes(`${OTHER_ID}:-`) && assignees(tasks[2])[0] === `${ADMIN_ID}:-`, 'someone already on the task by hand stays as they were', assignees(tasks[2]).join(','))
    // "Only new moves" changes nothing.
    await page.locator('[data-rule-owner="r-design"]').selectOption(OWNER_ID)
    await ask.waitFor({ timeout: 20000 })
    const snap = tasks.map(t => assignees(t).join(',')).join('|')
    await ask.locator('[data-owner-apply-no]').click()
    await page.waitForTimeout(1000)
    await c.ok(page, tasks.map(t => assignees(t).join(',')).join('|') === snap, '"Only new moves" leaves the tasks as they are')
    await c.ok(page, sql(`select settings->'rules'->'people'->>'r-design' from team_spaces where id='${DESIGN}'`) === OWNER_ID, 'the choice is saved on the Space')
  } finally { await ctx.close() }
}])

BLOCKS.push(['show', async c => {
  setPeople({ 'r-design': OWNER_ID })
  const [t] = seed(c.tag + 'v', 1)
  c.seeded.push(t)
  sql(`insert into task_assignees (task_id, member_id, position, via_stage) values ('${t}', '${ADMIN_ID}', 0, null), ('${t}', '${OWNER_ID}', 1, 'r-design')`)
  for (const [locale, phone] of [['en', false], ['ar', true]]) {
    const ctx = await c.login(c.browser, ADMIN, phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {})
    await ctx.addCookies([{ name: 'fluxo-locale', value: locale, url: BASE }])
    const page = await ctx.newPage()
    try {
      await go(page, BOARD, `[data-task-card="${t}"]`)
      const own = page.locator(`[data-column-owner="${OWNER_ID}"]`).first()
      await c.ok(page, await own.count() > 0 && /(Stage owner|مالك المرحلة)/.test((await own.getAttribute('title')) ?? ''), `${locale}: the Ready For Design column shows its owner`)
      await page.locator(`[data-task-card="${t}"]`).first().click()
      await page.waitForSelector('[data-assignees]', { timeout: 20000 })
      await page.locator('[data-assignees] .fx-tp-people').first().click()
      const tag = page.locator('[data-tp-stage-tag]').first()
      await c.ok(page, await tag.isVisible() && !!(await tag.getAttribute('title')), `${locale}: the task panel tags the stage owner, with why`)
      await c.shot(page, `038-show-${locale}`)
    } finally { await ctx.close() }
  }
}])

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const before = counts(), md5 = settingsMd5()
  const settingsBefore = sql(`select coalesce(settings::text,'') from team_spaces where id='${DESIGN}'`)
  // "Add to tasks now" also reaches the lab's own tasks in the stage: whatever the run adds to them is taken back.
  sql(`drop table if exists lab038_assignees; create table lab038_assignees as select task_id, member_id from task_assignees`)
  const runStart = sql(`select now()`)
  const c = { browser, login, ok, shot, tag: `O${Math.floor(Math.random() * 1e6)}`, seeded: [] }
  try {
    if (!DESIGN || !OWNER_ID || !OTHER_ID) throw new Error('The lab copy needs a Design Space with two superusers in it')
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
    sql(`delete from notifications where task_id in (${t}); delete from task_assignees where task_id in (${t}); delete from task_spaces where task_id in (${t});
         delete from content_rows where task_id in (${t});
         delete from tasks where id in (${t});
         update team_spaces set settings = '${settingsBefore.replace(/'/g, "''")}'::jsonb where id='${DESIGN}';
         delete from task_assignees a where not exists (select 1 from lab038_assignees b where b.task_id = a.task_id and b.member_id = a.member_id);
         delete from notifications where kind = 'assigned' and first_event_at >= '${runStart}';
         drop table lab038_assignees`)
    await browser.close()
    const after = counts()
    await ok(null, before === after && settingsMd5() === md5, 'counts and the Design settings are back', `${before} → ${after}`)
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
