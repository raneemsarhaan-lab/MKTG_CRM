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
const { chromium, request } = require('playwright')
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

/** The page's full HTML: the same data a client navigation receives. */
// Spec 036: the page as a device without a workspace copy gets it (with a copy, pages carry no tasks).
async function html(ctx, url) {
  const cookie = (await ctx.cookies()).filter(c => c.name !== 'momentum_copy').map(c => `${c.name}=${c.value}`).join('; ')
  const rc = await request.newContext({ extraHTTPHeaders: { cookie } })
  try { return await (await rc.get(BASE + url)).text() } finally { await rc.dispose() }
}
const has = (text, name) => text.includes(name)

/**
 * The tasks a page was sent (its `initialTasks`), read from the data Next writes into the page's HTML
 * (self.__next_f.push chunks). Names alone can't tell: every page also carries the short task index.
 */
function flight(htmlText) {
  let out = ''
  for (const m of htmlText.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) { try { out += JSON.parse(m[1]) } catch {} }
  return out
}
function arrayAt(text, key) {
  const at = text.indexOf(`"${key}":[`)
  if (at < 0) return null
  let i = at + key.length + 3, depth = 0, inStr = false, esc = false
  const start = i
  for (; i < text.length; i++) {
    const c = text[i]
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === '[' || c === '{') depth++
    else if (c === ']' || c === '}') { depth--; if (depth === 0) { i++; break } }
  }
  try { return JSON.parse(text.slice(start, i)) } catch { return null }
}
/** The page's own tasks, as sent: [{ id, name, description, comments, comment_count, brand, brand_id, ... }]. */
async function pageTasks(ctx, url) { return arrayAt(flight(await html(ctx, url)), 'initialTasks') }
async function openPage(page, url) {
  await page.goto(BASE + url)
  await page.waitForSelector('[data-view-host]', { timeout: 60000 })
  await page.waitForTimeout(800)
}
const names = list => new Set((list || []).map(t => t.name))

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.request.post(`${BASE}/api/login`, { data: { email: ADMIN, password: process.env.LAB_PASSWORD || 'lab-pass-1' } })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  try {
    ok(!!BRAND && !!spaceId('content') && !!spaceId('design'), 'lab data has a brand and the Content and Design Spaces')

    console.log('US1 — a Space carries only its tasks')
    const A = seedTask('content only', ['content'])
    const Bt = seedTask('design only', ['design'])
    const C = seedTask('in both', ['content', 'design'])
    // A media task on the Design board linked to a content task in Content only.
    const X = seedTask('content piece', ['content'])
    const M = seedTask('its design', ['design'])
    sql(`update tasks set media_board='design', content_task_id='${X.id}' where id='${M.id}'`)
    let got = names(await pageTasks(ctx, '/spaces/design'))
    ok(got.size > 0, 'the Design page carries a task list', `${got.size} tasks`)
    ok(got.has(Bt.name) && got.has(C.name), 'it has the Design tasks')
    ok(!got.has(A.name), 'and not a task that is only in Content')
    ok(got.has(X.name), 'a linked media task brings its content task')
    const dIds = (await pageTasks(ctx, '/spaces/design')).map(t => t.id)
    const outside = sql(`select count(*) from tasks t where t.id in (${dIds.map(i => `'${i}'`).join(',')})
      and not exists (select 1 from task_spaces s where s.task_id=t.id and s.space_id='${spaceId('design')}')
      and not exists (select 1 from task_spaces s join tasks c on c.id=t.content_task_id where s.task_id=c.id and s.space_id='${spaceId('design')}')
      and not exists (select 1 from tasks m join task_spaces s on s.task_id=m.id where (m.content_task_id=t.id or m.parent_task_id=t.id or m.id=t.parent_task_id or m.id=t.content_task_id) and s.space_id='${spaceId('design')}')
      and not exists (select 1 from content_rows r where r.task_id=t.id)`)
    ok(outside === '0', 'every task it carries is a Design task or linked to one', `${outside} others`)
    const all = Number(sql(`select count(*) from tasks`))
    ok(dIds.length < all, 'it carries fewer tasks than the workspace has', `${dIds.length} of ${all}`)
    got = names(await pageTasks(ctx, '/spaces/content'))
    ok(got.has(A.name) && got.has(C.name) && !got.has(Bt.name), 'the Content page has its own tasks, not Design-only ones')
    ok(got.has(M.name), 'a content task brings its linked media task')

    console.log('US1 — opening a task from another Space')
    await openPage(page, `/spaces/design?task=${A.id}`)
    await page.waitForSelector('[data-tp-title]', { timeout: 20000 }).catch(() => {})
    ok((await page.$eval('[data-tp-title]', e => e.textContent).catch(() => '')).includes(A.name), 'a ?task= link to a Content-only task opens its panel on the Design page')
    await page.keyboard.press('Escape')

    console.log('US1 — going back within a minute')
    // On the Board view (remembered as the last view), where the seeded tasks are cards.
    await openPage(page, '/spaces/design?view=board')
    await openPage(page, '/spaces/content?view=board')
    const rsc = []
    page.on('request', r => { if (r.url().includes('_rsc=') && r.method() === 'GET') rsc.push(new URL(r.url()).pathname) })
    // A page reached by a click is kept for 60 s (the first page, opened as a full load, isn't: Next keeps only what it fetched).
    await page.click('a[href="/spaces/design"]'); await page.waitForURL(u => u.pathname === '/spaces/design', { timeout: 30000 }); await page.waitForTimeout(1500)
    await page.click('a[href="/spaces/content"]'); await page.waitForURL(u => u.pathname === '/spaces/content', { timeout: 30000 }); await page.waitForTimeout(1500)
    rsc.length = 0
    await page.click('a[href="/spaces/design"]'); await page.waitForURL(u => u.pathname === '/spaces/design', { timeout: 30000 }); await page.waitForTimeout(1500)
    ok(!rsc.includes('/spaces/design'), 'going back to Design within 60 s fetches nothing', rsc.join(' ') || 'no requests')
    await page.click('a[href="/spaces/content"]'); await page.waitForURL(u => u.pathname === '/spaces/content', { timeout: 30000 }); await page.waitForTimeout(1500)

    console.log('US1 — a change made elsewhere still shows')
    // textContent, not innerText: cards off screen skip rendering (content-visibility) and innerText leaves them out.
    const renamed = `${A.name} renamed`
    sql(`update tasks set name='${renamed}', updated_at=now() where id='${A.id}'`)
    sql(`select nextval('momentum_changes')`)
    await page.waitForFunction(n => document.body.textContent.includes(n), renamed, { timeout: 20000 }).catch(() => {})
    ok(await page.evaluate(n => document.body.textContent.includes(n), renamed), 'a rename made outside the page shows within 20 s')
    // And a copy from memory refreshes when something changed while away.
    await page.click('a[href="/spaces/design"]'); await page.waitForURL(u => u.pathname === '/spaces/design', { timeout: 30000 }); await page.waitForTimeout(1200)
    const renamed2 = `${A.name} again`
    sql(`update tasks set name='${renamed2}', updated_at=now() where id='${A.id}'`)
    sql(`select nextval('momentum_changes')`)
    await page.waitForTimeout(6500)
    await page.click('a[href="/spaces/content"]'); await page.waitForURL(u => u.pathname === '/spaces/content', { timeout: 30000 })
    await page.waitForFunction(n => document.body.textContent.includes(n), renamed2, { timeout: 15000 }).catch(() => {})
    ok(await page.evaluate(n => document.body.textContent.includes(n), renamed2), 'going back to a page changed meanwhile shows the change')

    console.log('US2 — folders, brands and My tasks carry only their tasks')
    const OTHER_OWNER = sql(`select id from members where id <> '${ADMIN_ID}' and password_hash is not null order by created_at limit 1`)
    const D = OTHER_BRAND ? seedTask('other brand', ['content'], { brand: OTHER_BRAND }) : null
    const N = seedTask('no brand', ['content'], { brand: null })
    const F = seedTask('someone else', ['content'], { owner: OTHER_OWNER })
    const inSql = list => list.map(t => `'${t.id}'`).join(',') || "''"
    const linkedOk = `(exists (select 1 from tasks o where (o.content_task_id=t.id or o.parent_task_id=t.id or o.id=t.content_task_id or o.id=t.parent_task_id) and COND)
      or exists (select 1 from content_rows r where r.task_id=t.id))`
    let list = await pageTasks(ctx, `/spaces/content/${BRAND}`)
    let off = sql(`select count(*) from tasks t where t.id in (${inSql(list)}) and not (
      (t.brand_id='${BRAND}' and exists (select 1 from task_spaces s where s.task_id=t.id and s.space_id='${spaceId('content')}'))
      or ${linkedOk.replace(/COND/g, `o.brand_id='${BRAND}'`)})`)
    ok(list.length > 0 && off === '0', 'the Content › brand folder has only Content tasks of that brand, and linked ones', `${list.length} tasks, ${off} others`)
    if (D) ok(!names(list).has(D.name), 'a Content task of another brand is not in the folder')
    list = await pageTasks(ctx, `/brands/${BRAND}`)
    off = sql(`select count(*) from tasks t where t.id in (${inSql(list)}) and not (t.brand_id='${BRAND}' or ${linkedOk.replace(/COND/g, `o.brand_id='${BRAND}'`)})`)
    ok(list.length > 0 && off === '0', 'the brand page has only that brand\'s tasks, and linked ones', `${list.length} tasks, ${off} others`)
    if (D) ok(!names(list).has(D.name), 'another brand\'s task is not on it')
    list = await pageTasks(ctx, '/brands/none')
    ok(names(list).has(N.name) && !names(list).has(A.name), 'the No brand page has the task with no brand, not branded ones')
    list = await pageTasks(ctx, '/me')
    off = sql(`select count(*) from tasks t where t.id in (${inSql(list)}) and not (
      t.task_owner_id='${ADMIN_ID}' or t.assignee_id='${ADMIN_ID}'
      or exists (select 1 from task_assignees a where a.task_id=t.id and a.member_id='${ADMIN_ID}')
      or exists (select 1 from task_followers f where f.task_id=t.id and f.member_id='${ADMIN_ID}')
      or ${linkedOk.replace(/COND/g, `(o.task_owner_id='${ADMIN_ID}' or o.assignee_id='${ADMIN_ID}')`)})`)
    ok(list.length > 0 && off === '0', 'My tasks has only my own, assigned or followed tasks, and linked ones', `${list.length} tasks, ${off} others`)
    ok(!names(list).has(F.name), 'a task owned by someone else and not mine is not on My tasks')

    console.log('US2 — long columns draw in chunks')
    const many = Array.from({ length: 45 }, (_, i) => seedTask(`long ${String(i + 1).padStart(2, '0')}`, ['content'], { status: 'c-final' }))
    await openPage(page, `/brands/${BRAND}?view=board`)
    const col = 'C-Review column'
    const colState = () => page.evaluate(label => {
      const r = [...document.querySelectorAll('[role="region"]')].find(x => (x.getAttribute('aria-label') || '').startsWith(label))
      if (!r) return null
      return { count: Number(r.querySelector('[data-column-count]')?.getAttribute('data-column-count') || 0), drawn: r.querySelectorAll('[data-task-card]').length, more: !!r.querySelector('[data-col-more]') }
    }, col)
    let st = await colState()
    ok(!!st && st.count >= 45, 'the brand Board counts every card in the column', st ? `${st.count}` : 'no column')
    ok(!!st && st.drawn <= 30 && st.more, 'it draws 30 at first, with "Loading more…" at the end', st ? `${st.drawn} drawn` : '')
    for (let i = 0; i < 6 && st && st.drawn < st.count; i++) {
      await page.evaluate(label => {
        const r = [...document.querySelectorAll('[role="region"]')].find(x => (x.getAttribute('aria-label') || '').startsWith(label))
        r?.querySelector('[data-col-more]')?.scrollIntoView({ block: 'center' })
      }, col)
      await page.waitForTimeout(600)
      st = await colState()
    }
    ok(!!st && st.drawn === st.count && !st.more, 'scrolling to the end draws every card', st ? `${st.drawn} of ${st.count}` : '')
    const late = many[39]
    const card = page.locator(`[data-task-card="${late.id}"]`)
    ok(await card.count() === 1, 'a card past the first chunk is drawn once scrolled to')
    // Drag it back to C-In Progress with the mouse (forward would ask for Caption and TOV first).
    await card.scrollIntoViewIfNeeded()
    const from = await card.boundingBox()
    // A card drawn in a later chunk is registered for dragging like the first 30 (dnd-kit gives each sortable card its
    // drag instructions and role). A real drop from deep in a long board isn't checked here: the page jumps when any
    // drag starts on a long board — the same before spec 034 (checked with chunking off) — noted as its own follow-up.
    const reg = await card.evaluate(el => ({ described: el.getAttribute('aria-describedby') || '', role: el.getAttribute('aria-roledescription') || '' }))
    const firstReg = await page.locator(`[data-task-card="${many[0].id}"]`).evaluate(el => ({ described: el.getAttribute('aria-describedby') || '', role: el.getAttribute('aria-roledescription') || '' }))
    const dnd = d => d.split(' ').filter(x => /^DndDescribedBy/.test(x)).join(' ')
    ok(!!reg.role && reg.role === firstReg.role && dnd(reg.described) === dnd(firstReg.described), 'and it is set up for dragging like the first cards', `${reg.role} · ${dnd(reg.described) || 'no dnd instructions'}`)

    console.log('US3 — slim cards, the panel loads its detail')
    const brief = `${TAG} brief: the audience and call to action`
    const said = `${TAG} comment: please adjust the caption`
    const T = seedTask('with comments', ['content'], { description: brief })
    sql(`insert into task_comments (id, task_id, author_id, body, created_at) values (gen_random_uuid(), '${T.id}', '${ADMIN_ID}', '${said}', now()), (gen_random_uuid(), '${T.id}', '${ADMIN_ID}', '${said} (2)', now())`)
    const cid = sql(`select id from task_comments where task_id='${T.id}' order by created_at limit 1`)
    sql(`select nextval('momentum_changes')`)
    const contentHtml = await html(ctx, '/spaces/content?view=board')
    ok(!contentHtml.includes(said) && !contentHtml.includes(brief), 'the page data carries no comment text and no description')
    const sent = (await pageTasks(ctx, '/spaces/content?view=board')).find(t => t.id === T.id)
    ok(!!sent && sent.comment_count === 2 && !sent.description && !(sent.comments || []).length, 'the card is sent with a comment count instead', sent ? `count ${sent.comment_count}` : 'not sent')
    ok(!!sent && sent.brand === undefined && !!sent.brand_id, 'brand and people travel by id only')
    await openPage(page, '/spaces/content?view=board')
    const countEl = page.locator(`[data-task-card="${T.id}"] [title="2 comments"]`)
    await page.locator(`[data-task-card="${T.id}"]`).scrollIntoViewIfNeeded().catch(() => {})
    ok(await countEl.count() === 1, 'its card still shows 2 comments')
    const opened = Date.now()
    await openPage(page, `/spaces/content?view=board&task=${T.id}`)
    await page.waitForSelector('[data-tp-title]', { timeout: 20000 })
    await page.waitForFunction(b => document.body.textContent.includes(b), brief, { timeout: 10000 }).catch(() => {})
    ok(await page.evaluate(b => document.body.textContent.includes(b), brief), 'opening it shows the description', `${Date.now() - opened} ms`)
    const activity = page.locator('button', { hasText: /^Activity/ })
    if (await activity.count()) await activity.first().click().catch(() => {})
    await page.waitForFunction(c => document.body.textContent.includes(c), said, { timeout: 10000 }).catch(() => {})
    ok(await page.evaluate(c => document.body.textContent.includes(c), said), 'and its comments')
    const cids = sql(`select id from task_comments where task_id='${T.id}'`).split('\n')
    ok(await page.evaluate(ids => ids.some(i => !!document.querySelector(`[data-comment-id="${i}"]`)), cids), 'comments keep their anchors for comment links')
    ok(!(await page.$('[data-tp-detail-loading]')) && !(await page.$('[data-tp-comments-loading]')), 'no placeholder is left once they arrive')
    // A comment added elsewhere shows after the refresh (the panel fetches a fresh detail).
    const later = `${TAG} comment: approved`
    sql(`insert into task_comments (id, task_id, author_id, body, created_at) values (gen_random_uuid(), '${T.id}', '${ADMIN_ID}', '${later}', now())`)
    sql(`select nextval('momentum_changes')`)
    await page.waitForFunction(c => document.body.textContent.includes(c), later, { timeout: 25000 }).catch(() => {})
    ok(await page.evaluate(c => document.body.textContent.includes(c), later), 'a comment added elsewhere appears in the open panel')
    await page.keyboard.press('Escape')

    console.log('US4 — a click answers at once')
    // A slow connection (400 ms each way), so the frame is there long enough to look at.
    const slow = await ctx.newPage()
    slow.on('pageerror', e => errors.push(String(e).slice(0, 200)))
    const cdp = await ctx.newCDPSession(slow)
    await slow.goto(`${BASE}/spaces/content?view=board`); await slow.waitForSelector('[data-view-host]', { timeout: 60000 }); await slow.waitForTimeout(1000)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 4e6 / 8, uploadThroughput: 2e6 / 8 })
    // A person's pointer rests on the link a moment before clicking (which prefetches the frame).
    await slow.hover('a[href="/spaces/design"]'); await slow.waitForTimeout(1500)
    const t = await slow.evaluate(() => new Promise(res => {
      const start = performance.now()
      const seen = () => document.querySelector('[data-page-frame]') || location.pathname === '/spaces/design'
      const mo = new MutationObserver(() => { if (seen()) { mo.disconnect(); res({ ms: performance.now() - start, frame: !!document.querySelector('[data-page-frame]'), name: document.querySelector('[data-page-frame] .fx-page-frame-name')?.textContent ?? '' }) } })
      mo.observe(document.body, { childList: true, subtree: true })
      document.querySelector('a[href="/spaces/design"]').click()
    }))
    ok(t.frame && t.ms <= 100, 'a sidebar click shows the page\'s frame within 0.1 s', `${Math.round(t.ms)} ms`)
    ok(/Design/.test(t.name), 'the frame names the page', t.name)
    ok(await slow.evaluate(() => !!document.querySelector('a[href="/spaces/design"]') && !document.querySelector('[data-page-frame] a[href="/spaces/design"]')), 'the sidebar stays')
    await slow.waitForFunction(() => location.pathname === '/spaces/design' && !document.querySelector('[data-page-frame]'), null, { timeout: 60000 })
    ok(!(await slow.$('[data-page-frame]')), 'the frame is gone once the page is drawn')
    // A second click while the first page loads wins.
    await slow.hover('a[href="/spaces/content"]'); await slow.waitForTimeout(1200)
    await slow.hover('a[href="/spaces/video"]').catch(() => {}); await slow.waitForTimeout(1200)
    await slow.click('a[href="/spaces/content"]')
    await slow.waitForTimeout(150)
    if (await slow.$('a[href="/spaces/video"]')) {
      await slow.click('a[href="/spaces/video"]')
      await slow.waitForURL(u => u.pathname === '/spaces/video', { timeout: 60000 })
      await slow.waitForTimeout(3000)
      ok(new URL(slow.url()).pathname === '/spaces/video', 'clicking another page while one loads goes to the second one')
    }
    // Arabic: the frame mirrors.
    await ctx.addCookies([{ name: 'fluxo-locale', value: 'ar', url: BASE }])
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    await slow.goto(`${BASE}/spaces/content?view=board`); await slow.waitForSelector('[data-view-host]', { timeout: 60000 }); await slow.waitForTimeout(800)
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 4e6 / 8, uploadThroughput: 2e6 / 8 })
    await slow.hover('a[href="/spaces/design"]'); await slow.waitForTimeout(1500)
    await slow.click('a[href="/spaces/design"]')
    await slow.waitForSelector('[data-page-frame]', { timeout: 5000 }).catch(() => {})
    const rtl = await slow.evaluate(() => { const f = document.querySelector('[data-page-frame]'); return f ? getComputedStyle(f).direction : null })
    ok(rtl === 'rtl', 'in Arabic the frame mirrors', String(rtl))
    ok(/جارٍ تحميل/.test(await slow.evaluate(() => document.querySelector('[data-page-frame] [role="status"]')?.textContent ?? '')), 'and screen readers hear "Loading…" in Arabic')
    await ctx.clearCookies({ name: 'fluxo-locale' }).catch(async () => { await ctx.addCookies([{ name: 'fluxo-locale', value: 'en', url: BASE }]) })
    await slow.close()

    // The loading frames start a page's response early; refused and unknown addresses must still answer 404.
    console.log('Addresses — a frame does not hide a 404')
    const status = async (c, url) => (await c.request.get(BASE + url, { maxRedirects: 0 })).status()
    ok(await status(ctx, '/spaces/no-such-space') === 404, 'an unknown Space is a 404')
    ok(await status(ctx, '/spaces/content/not-a-brand') === 404, 'an unknown brand in a Space folder is a 404')
    ok(await status(ctx, '/brands/not-a-brand') === 404, 'an unknown brand is a 404')
    ok(await status(ctx, `/brands/${BRAND}/nope`) === 404, 'an unknown brand folder is a 404')
    ok([307, 308].includes(await status(ctx, `/brands/${BRAND}/calendar`)), 'an old Calendar folder address redirects')
    ok(await status(ctx, '/spaces/content') === 200 && await status(ctx, `/spaces/content/${BRAND}`) === 200 && await status(ctx, `/brands/${BRAND}`) === 200, 'the real pages answer 200')
    const outsider = sql(`select email from members m where access='user' and password_hash is not null
      and not exists (select 1 from team_space_members sm join team_spaces sp on sp.id=sm.space_id where sm.member_id=m.id and sp.key='design')
      order by created_at limit 1`)
    const designOpen = sql(`select coalesce(settings->>'visibility','members') from team_spaces where key='design'`) === 'everyone'
    if (outsider && !designOpen) {
      const octx = await browser.newContext()
      const login = await octx.request.post(`${BASE}/api/login`, { data: { email: outsider, password: process.env.LAB_PASSWORD || 'lab-pass-1' } })
      if (login.ok()) {
        ok(await status(octx, '/spaces/design') === 404, 'a Space the member is not in is a 404')
        ok(await status(octx, `/spaces/design/${BRAND}`) === 404, 'and so is its brand folder')
        ok(await status(octx, `/brands/${BRAND}/settings`) === 404, 'a brand\'s Settings is a 404 for a user')
      }
      await octx.close()
    }

    ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' / '))
  } catch (e) { fail++; console.log('  ✗ ERROR', String(e).slice(0, 300)) }
  finally {
    cleanup()
    await browser.close()
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); cleanup(); process.exit(1) })
