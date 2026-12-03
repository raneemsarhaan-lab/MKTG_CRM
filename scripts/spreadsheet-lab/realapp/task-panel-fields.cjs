/**
 * Spec 031 on the running app: a task's fields, simple and in one place.
 *   node scripts/spreadsheet-lab/realapp/task-panel-fields.cjs [base]
 * Opens a Post in C-In Progress (Caption and TOV required from C-Review, both empty)
 * and an Article (nothing required), and checks against design/031-unified-task-fields-v6.html:
 * - US1: the brand icon before the title, the flag (no text) after it; the quiet line is the
 *   due date then the stage dropdown, with no arrow and no next-step button; the flag changes
 *   colour with the priority; People is the first list row, with the owner ★ and the lead 1, and
 *   its card adds and removes someone.
 * - US2: no "Empty" rows, no Fields card, no Time estimate; "＋ Add a field" › Publishing date
 *   shows the row with its picker open; set, cleared and reopened, the row is gone and back in
 *   the menu; "Also in" is a quiet line; a viewer gets no "＋ Add a field"; Space settings ›
 *   Section order has no Fields.
 * - US3: the note names Caption and TOV before C-Review; Add opens the Caption box; a move refused
 *   for an empty required list field (Channels) shows its row with the picker open (T031); an
 *   Article has no note.
 * - US4: the facts line has no controls.
 * Every value it changes is put back. SHOTS=<dir> saves screenshots.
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
// The Post: a Post in C-In Progress whose Caption and TOV are empty (required from C-Review in the lab data).
const POST = sql(`select t.id from tasks t where t.content_type_label='Post' and t.status='c-prog' and t.parent_task_id is null and t.dropped_at is null
  and not exists (select 1 from task_field_values v where v.task_id=t.id and v.value is not null and v.value::text not in ('""','null','[]'))
  order by t.created_at limit 1`)
const ARTICLE = sql(`select id from tasks where content_type_label='Article' and status not in ('publish') and parent_task_id is null and dropped_at is null order by created_at limit 1`)
// A viewer: a member who is neither the Post's owner nor one of its assignees, without admin or superuser access.
const VIEWER = sql(`select email from members m where access='user' and password_hash is not null
  and m.id <> (select task_owner_id from tasks where id='${POST}')
  and not exists (select 1 from task_assignees a where a.task_id='${POST}' and a.member_id=m.id) order by created_at limit 1`)
const before = sql(`select coalesce(priority,'') || '|' || coalesce(publish_date::text,'') from tasks where id='${POST}'`).split('|')
// T031: the list field made required for one check, and what it was (put back at the end).
const CHANNELS = sql(`select f.id from task_fields f join task_type_fields l on l.field_id=f.id and l.type_label='Post' where f.name_en='Channels' and f.retired_at is null and f.options->>'place'='top' limit 1`)
const channelsReq = CHANNELS ? sql(`select coalesce(required_from,'') from task_type_fields where type_label='Post' and field_id='${CHANNELS}'`) : ''
const assigneesBefore = sql(`select coalesce(string_agg(member_id::text, ',' order by position), '') from task_assignees where task_id='${POST}'`)

async function login(browser, email, viewport = { width: 1440, height: 1000 }) {
  const ctx = await browser.newContext({ viewport })
  await ctx.request.post(`${BASE}/api/login`, { data: { email, password: 'lab-pass-1' } })
  return ctx
}
async function openTask(page, id) {
  await page.goto(`${BASE}/board?task=${id}`)
  await page.waitForSelector('[data-tp-title]', { timeout: 40000 })
  await page.waitForTimeout(1200)
}
const panel = page => page.evaluate(() => {
  const title = document.querySelector('[data-tp-title]')
  const kids = [...title.children].map(c => (c.querySelector('[data-tp-brand]') || c.matches('[data-tp-brand]') ? 'brand' : c.tagName === 'H1' || c.tagName === 'INPUT' ? 'title' : c.querySelector('[data-tp-flag]') ? 'flag' : '?'))
  const quiet = document.querySelector('[data-tp-quiet]')
  return {
    order: kids.join(','),
    flagText: (document.querySelector('[data-tp-flag]')?.textContent ?? '').trim(),
    flag: document.querySelector('[data-tp-flag]')?.getAttribute('data-priority'),
    quietOrder: [...quiet.children].map(c => (c.matches('[data-tp-due]') ? 'due' : c.querySelector('[data-tp-stage]') ? 'stage' : '?')).join(','),
    arrow: quiet.textContent.includes('→'),
    rows: [...document.querySelectorAll('[data-tp-row]')].map(r => r.getAttribute('data-tp-row')),
    listText: document.querySelector('[data-tp-list]')?.textContent ?? '',
    fieldsCard: !!document.querySelector('[data-panel-section="fields"]'),
    add: !!document.querySelector('[data-tp-add]'),
    shows: (document.querySelector('[data-tp-shows]')?.textContent ?? '').trim(),
    need: document.querySelector('[data-tp-need]')?.textContent ?? null,
    needStage: document.querySelector('[data-tp-need]')?.getAttribute('data-tp-need') ?? null,
    factsControls: document.querySelectorAll('[data-tp-facts] button, [data-tp-facts] a').length,
    facts: document.querySelector('[data-tp-facts]')?.textContent ?? '',
    owner: !!document.querySelector('[data-tp-row="people"] [data-tp-role="owner"] .fx-tp-badge.is-owner'),
    lead: !!document.querySelector('[data-tp-row="people"] [data-tp-role="lead"] .fx-tp-badge.is-lead') || !document.querySelector('[data-tp-row="people"] [data-tp-role="assignee"]'),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
})

;(async () => {
  if (!POST || !ARTICLE) { console.log('No lab Post in C-In Progress or Article to open.'); process.exit(1) }
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const errors = []
  try {
    const ctx = await login(browser, ADMIN)
    const p = await ctx.newPage()
    p.on('pageerror', e => errors.push(e.message))

    console.log('US1 — the header')
    await openTask(p, POST)
    let s = await panel(p)
    await shot(p, 'post')
    ok(s.order.startsWith('brand,title') && s.order.endsWith('flag'), 'brand icon, title, then flag', s.order)
    ok(s.flagText === '', 'the flag has no text')
    ok(s.quietOrder === 'due,stage' && !s.arrow, 'quiet line: due date, then the stage, no arrow', s.quietOrder)
    ok(!(await p.$('[data-tp-quiet] button:has-text("→")')), 'no next-step button')
    await p.click('[data-tp-stage]')
    ok(await p.$$eval('[role="listbox"] [role="option"]', o => o.length) >= 8, 'the stage dropdown lists the pipeline')
    await p.keyboard.press('Escape')
    await p.click('[data-tp-brand]')
    ok(await p.$$eval('[data-tp-brand-menu] [data-tp-brand-option]', o => o.length) >= 1, 'the brand icon opens the brand list')
    await p.keyboard.press('Escape')
    const target = s.flag === 'High' ? 'Low' : 'High'
    await p.click('[data-tp-flag]'); await p.click(`[data-tp-priority-option="${target}"]`)
    await p.waitForFunction(t => document.querySelector('[data-tp-flag]')?.getAttribute('data-priority') === t, target, { timeout: 15000 }).catch(() => {})
    ok((await panel(p)).flag === target, `the flag follows the priority (${target})`)

    console.log('US1 — people')
    s = await panel(p)
    ok(s.rows[0] === 'people', 'People is the first list row', s.rows.join(','))
    ok(s.owner && s.lead, 'the owner has ★ and the lead has 1')
    await p.click('[data-tp-row="people"] .fx-tp-people')
    await p.waitForSelector('[data-tp-people]')
    ok(!!(await p.$('[data-tp-people] [data-tp-owner-change]')), 'the card can change the owner')
    await p.click('[data-tp-add-person]')
    const someone = await p.$eval('[data-tp-people] [data-tp-person]', b => b.getAttribute('data-tp-person'))
    await p.click('[data-tp-people] [data-tp-person]')
    await p.waitForSelector(`[data-tp-people] [data-tp-assignee-row="${someone}"]`, { timeout: 15000 }).catch(() => {})
    ok(!!(await p.$(`[data-tp-people] [data-tp-assignee-row="${someone}"]`)), `adds ${someone}`)
    await p.click(`[data-tp-people] [data-tp-remove="${someone}"]`)
    await p.waitForFunction(n => !document.querySelector(`[data-tp-people] [data-tp-assignee-row="${n}"]`), someone, { timeout: 15000 }).catch(() => {})
    ok(!(await p.$(`[data-tp-people] [data-tp-assignee-row="${someone}"]`)), `and removes them`)
    await p.keyboard.press('Escape')

    console.log('US2 — the list')
    s = await panel(p)
    ok(!/\bEmpty\b/.test(s.listText), 'no row says "Empty"')
    ok(!s.fieldsCard, 'no Fields card')
    ok(!/Time estimate/.test(await p.$eval('[data-tp-list]', e => e.closest('div[style]')?.parentElement?.textContent ?? '')), 'no Time estimate in the panel')
    ok(s.shows.startsWith('Also in'), 'Shows in is a quiet "Also in" line', s.shows)
    await p.click('[data-tp-add]')
    await p.fill('[data-tp-add-menu] input[type="search"]', 'pub')
    await p.click('[data-tp-add-item="publish"]')
    await p.waitForSelector('[data-tp-row="publish"] input[type="date"]', { timeout: 10000 }).catch(() => {})
    ok(!!(await p.$('[data-tp-row="publish"] input[type="date"]')), 'Add a field › Publishing date opens its picker')
    await p.fill('[data-tp-row="publish"] input[type="date"]', '2026-12-24'); await p.keyboard.press('Enter')
    await p.waitForFunction(() => (document.querySelector('[data-publish-date]')?.getAttribute('data-publish-date') ?? '').startsWith('2026-12-24'), null, { timeout: 15000 }).catch(() => {})
    ok((await p.$eval('[data-publish-date]', e => e.getAttribute('data-publish-date'))).startsWith('2026-12-24'), 'the date saves')
    await p.click('[data-tp-row="publish"] .fx-tp-val button')
    await p.fill('[data-tp-row="publish"] input[type="date"]', ''); await p.keyboard.press('Enter')
    await p.waitForFunction(() => document.querySelector('[data-publish-date]')?.getAttribute('data-publish-date') === '', null, { timeout: 15000 }).catch(() => {})
    await openTask(p, POST)
    s = await panel(p)
    ok(!s.rows.includes('publish'), 'cleared and reopened, the row is gone')
    await p.click('[data-tp-add]')
    ok(!!(await p.$('[data-tp-add-item="publish"]')), 'and Publishing date is back in the menu')
    await p.keyboard.press('Escape')

    console.log('US3 — needed next')
    ok(s.needStage === 'c-final' && /Caption/.test(s.need ?? '') && /TOV/.test(s.need ?? ''), 'the note names Caption and TOV before C-Review', s.need ?? '(none)')
    await p.click('[data-tp-need] button')
    await p.waitForTimeout(500)
    ok(await p.evaluate(() => !!document.activeElement?.closest('[data-field-section="Caption"]')), 'Add opens the Caption box')
    await p.keyboard.press('Escape')
    // T031: a list field (Channels, placed "top") made required from C-Review; the list hides it while empty,
    // so a refused move must bring its row back with its picker open.
    if (CHANNELS) {
      sql(`update task_type_fields set required_from='c-final' where type_label='Post' and field_id='${CHANNELS}'`)
      // Spec 034: pages keep the field rules in memory until the app's change counter moves; a raw edit moves it as the app would.
      sql(`select nextval('momentum_changes')`)
      await openTask(p, POST)
      ok(!(await p.$(`[data-tp-row="cf:${CHANNELS}"]`)), 'a required, empty list field is hidden before the move')
      await p.click('[data-tp-stage]')
      await p.click('[role="option"][aria-selected="true"] + [role="option"]')
      await p.waitForSelector(`[data-tp-row="cf:${CHANNELS}"] [aria-expanded="true"]`, { timeout: 15000 }).catch(() => {})
      ok(sql(`select status from tasks where id='${POST}'`) === 'c-prog', 'the move to C-Review is refused')
      ok(!!(await p.$(`[data-tp-row="cf:${CHANNELS}"] [aria-expanded="true"]`)) && !!(await p.$(`[data-tp-row="cf:${CHANNELS}"] [role="listbox"]`)),
        'the refused move shows the Channels row with its picker open')
      ok(/Channels/.test(await p.$eval('[data-tp-need]', e => e.textContent).catch(() => '')), 'and the note still names it')
      await p.keyboard.press('Escape')
      sql(`update task_type_fields set required_from=${channelsReq ? `'${channelsReq}'` : 'null'} where type_label='Post' and field_id='${CHANNELS}'`)
      sql(`select nextval('momentum_changes')`)
    } else ok(true, 'no Channels field in the lab data (skipped)')
    await openTask(p, ARTICLE)
    s = await panel(p)
    ok(s.need === null, 'an Article (nothing required, Cover image optional) has no note')

    console.log('US4 — facts')
    ok(s.factsControls === 0 && /pipeline/.test(s.facts), 'one grey facts line with no controls', s.facts.slice(0, 80))
    ok(s.overflow <= 0, 'no sideways scroll at 1440')

    console.log('Section order')
    await p.goto(`${BASE}/spaces/content?view=board`)
    // The header's settings icon opens a menu; "Space settings" is in it.
    await p.waitForSelector('[data-page-settings]', { timeout: 40000 })
    await p.click('[data-page-settings]')
    await p.click('[data-tab-option="settings"]')
    await p.waitForSelector('[data-space-settings]')
    await p.click('[data-space-settings-tab="panel"]')
    await p.waitForSelector('[data-section]', { timeout: 10000 }).catch(() => {})
    ok(!!(await p.$('[data-section="description"]')) && !(await p.$('[data-section="fields"]')), 'Space settings › Section order has no Fields')
    await ctx.close()

    console.log('Viewer')
    if (VIEWER) {
      const vctx = await login(browser, VIEWER)
      const v = await vctx.newPage()
      await openTask(v, POST)
      const vs = await panel(v)
      ok(!vs.add, 'a viewer has no "＋ Add a field"')
      ok(!(await v.$('[data-tp-list].is-editable')), 'and no hover affordance on rows')
      await vctx.close()
    } else ok(true, 'no viewer in the lab data (skipped)')

    console.log('Phone')
    const pctx = await login(browser, ADMIN, { width: 390, height: 844 })
    const ph = await pctx.newPage()
    await openTask(ph, POST)
    await shot(ph, 'post-phone')
    ok((await panel(ph)).overflow <= 0, 'no sideways scroll at 390')
    await pctx.close()
  } finally {
    // Put back what the check changed.
    if (CHANNELS) sql(`update task_type_fields set required_from=${channelsReq ? `'${channelsReq}'` : 'null'} where type_label='Post' and field_id='${CHANNELS}'`)
    sql(`update tasks set priority=${before[0] ? `'${before[0]}'` : 'null'}, publish_date=${before[1] ? `'${before[1]}'` : 'null'} where id='${POST}'`)
    const now = sql(`select coalesce(string_agg(member_id::text, ',' order by position), '') from task_assignees where task_id='${POST}'`)
    // A task with only a legacy lead (no assignee rows) gets one row when the card saves; put it back.
    if (now !== assigneesBefore && !assigneesBefore) sql(`delete from task_assignees where task_id='${POST}'`)
    else if (now !== assigneesBefore) console.log(`  ! assignees changed: ${assigneesBefore} → ${now}`)
    await browser.close()
  }
  if (errors.length) console.log('  page errors:', errors.slice(0, 3))
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
