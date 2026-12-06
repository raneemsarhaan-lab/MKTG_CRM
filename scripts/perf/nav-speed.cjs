/**
 * Spec 034: how fast moves between Spaces, folders and brands are, and how much each downloads.
 *   DB=<postgres url> B=<base url> [THROTTLE=1] node scripts/perf/nav-speed.cjs
 * THROTTLE=1 emulates a 40 ms / 9 Mbps connection and a CPU 4x slower (the spec's test setup).
 * Prints:
 * - the server time and HTML size of each page on a full load;
 * - for each click (Content → Design → Content → Content › brand → brand → Content, 3 rounds),
 *   the time from click to the new page's data being in and painted, and the page data it
 *   received (bytes as they arrive, from the browser's counters);
 * - the brand page's views on a full load (Board, List, Sheet, Calendar, Workload).
 * With TARGETS=1 it checks the spec's SC-001 to SC-003 and exits 1 if one is missed.
 * Logs in the lab admin (oldest admin with a password) with the lab password.
 */
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const DB = process.env.DB || 'postgresql://momentum:momentum@localhost:5432/momentum'
const B = process.env.B || 'http://localhost:3000'
const THROTTLE = process.env.THROTTLE === '1'
const sql = q => execSync(`psql "${DB}" -qAt`, { input: q }).toString().trim()
const ADMIN = sql(`select email from members where access='admin' and password_hash is not null order by created_at limit 1`)
const BRAND = sql(`select b.id from brands b left join tasks t on t.brand_id=b.id group by b.id order by count(t.id) desc limit 1`)
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
// Each page reopens on the last view used there (a Board draws far more than a Sheet), and runs of this
// tool or the labs change it. Pin every measured page to one view (VIEW, default the Board) so runs compare.
const VIEW = process.env.VIEW || 'board'
{
  const adminId = sql(`select id from members where email='${ADMIN}'`)
  const space = k => sql(`select id from team_spaces where key='${k}'`)
  for (const n of [`space:${space('content')}`, `space:${space('design')}`, `space:${space('content')}:brand:${BRAND}`, `brand:${BRAND}`]) {
    sql(`update members set view_prefs = jsonb_set(coalesce(view_prefs, '{}'::jsonb), '{${n}}', coalesce(view_prefs->'${n}', '{}'::jsonb) || '{"last":"${VIEW}"}'::jsonb) where id='${adminId}'`)
  }
  console.log(`Pages pinned to the ${VIEW} view`)
}

;(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.request.post(B + '/api/login', { data: { email: ADMIN, password: process.env.LAB_PASSWORD || 'lab-pass-1' } })

  console.log('Full loads (server time, HTML size)')
  const pages = [['Space content', '/spaces/content'], ['Space design', '/spaces/design'], ['Space › brand folder', `/spaces/content/${BRAND}`], ['Brand', `/brands/${BRAND}`], ['My tasks', '/me']]
  const full = []
  for (const [name, url] of pages) {
    const t = []; let kb = 0
    for (let i = 0; i < 4; i++) { const s = Date.now(); const r = await ctx.request.get(B + url); kb = Math.round((await r.body()).length / 1024); t.push(Date.now() - s) }
    full.push({ page: name, serverMs: median(t.slice(1)), htmlKB: kb })
  }
  console.table(full)

  const p = await ctx.newPage()
  const cdp = await ctx.newCDPSession(p)
  // Bytes on the wire for page data (RSC) requests, from the browser's own counters (streamed bodies can't be read back).
  await cdp.send('Network.enable')
  const urls = new Map(); let wire = 0
  cdp.on('Network.requestWillBeSent', e => urls.set(e.requestId, e.request.url))
  // Counted as the bytes arrive: page data is streamed and may still be finishing when the page is drawn.
  cdp.on('Network.dataReceived', e => { const u = urls.get(e.requestId) ?? ''; if (u.includes('_rsc=') && !u.includes('/api/')) wire += e.encodedDataLength || e.dataLength })
  if (THROTTLE) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  await p.goto(B + '/spaces/content', { timeout: 180000 }); await p.waitForSelector('[data-view-host]', { timeout: 180000 }); await p.waitForTimeout(3000)
  // Spec 036: the browser makes its workspace copy once the page is idle; clicks after it come from the copy.
  let copy = false
  for (let i = 0; i < 120 && !copy; i++) { copy = (await ctx.cookies()).some(c => c.name === 'momentum_copy' && c.value); if (!copy) await p.waitForTimeout(250) }
  console.log(copy ? '\nThe workspace copy is saved (spec 036): the clicks and the second full loads use it.' : '\nNo workspace copy was made: everything below loads from the server.')

  // One click: from the click to the page's data being in, the address changed and two frames painted.
  // The frame (spec 034 FR-004) is timed separately: the first paint of [data-page-frame] or the new page.
  // Spec 036 follow-up: the frame is also timed inside the page, from the click event to the first animation frame
  // that has the outline or the new address. Timed from here, it also counts the wait for this script's own
  // request to reach a busy page (a real click is input, which the browser serves first) and the polling.
  const nav = async href => {
    const before = wire
    await p.evaluate(h => {
      const n = window.__nav = { click: 0, frame: 0 }
      document.addEventListener('click', e => { n.click = e.timeStamp }, { capture: true, once: true })
      const check = () => { if (n.click && (location.pathname === h || document.querySelector('[data-page-frame]'))) n.frame = performance.now(); else requestAnimationFrame(check) }
      requestAnimationFrame(check)
    }, href)
    const s = Date.now()
    const frame = p.waitForFunction(h => location.pathname === h || !!document.querySelector('[data-page-frame]'), href, { timeout: 180000, polling: 16 }).then(() => Date.now() - s)
    await p.evaluate(h => { const a = document.querySelector(`a[href="${h}"]`); if (a) a.click(); else location.href = h }, href)
    await p.waitForURL(u => u.pathname === href, { timeout: 180000 })
    await p.waitForFunction(() => !document.querySelector('[data-page-frame]'), null, { timeout: 180000, polling: 16 })
    await p.evaluate(() => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res))))
    const ms = Date.now() - s
    await p.waitForTimeout(400)
    const inPage = await p.evaluate(() => Math.round(window.__nav.frame - window.__nav.click))
    return { ms, frameMs: inPage, driverFrameMs: await frame, kb: Math.round((wire - before) / 1024) }
  }
  const route = [['Content → Design', '/spaces/design'], ['Design → Content', '/spaces/content'], ['Content → folder', `/spaces/content/${BRAND}`], ['Folder → brand', `/brands/${BRAND}`], ['Brand → Content', '/spaces/content']]
  const res = {}
  for (let round = 0; round < 3; round++) for (const [name, href] of route) (res[name] ??= []).push(await nav(href))
  console.log(`\nClicks${THROTTLE ? ' (40 ms / 9 Mbps, CPU 4x)' : ''}: page ready ms / frame ms from the click, in the page (from this script) / KB page data received`)
  for (const [name, v] of Object.entries(res)) console.log(`  ${name.padEnd(18)} ${v.map(x => `${x.ms} / ${x.frameMs} (${x.driverFrameMs}) / ${x.kb}KB`).join('   ')}`)

  // Spec 036: full loads again, now that the browser holds a copy (the request carries its cookie).
  const fullCopy = []
  if (copy) {
    for (const [name, url] of pages) {
      const t = []; let kb = 0
      for (let i = 0; i < 4; i++) { const s = Date.now(); const r = await ctx.request.get(B + url); kb = Math.round((await r.body()).length / 1024); t.push(Date.now() - s) }
      fullCopy.push({ page: name, serverMs: median(t.slice(1)), htmlKB: kb })
    }
    console.log('\nFull loads with a saved copy (server time, HTML size)')
    console.table(fullCopy)
  }

  console.log('\nBrand page views, full load (ms)')
  const views = []
  for (const v of ['board', 'list', 'sheet', 'calendar', 'workload']) {
    const s = Date.now(); await p.goto(`${B}/brands/${BRAND}?view=${v}`, { timeout: 180000, waitUntil: 'load' })
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
    views.push(`${v} ${Date.now() - s}`)
  }
  console.log('  ' + views.join(' · '))

  if (process.env.TARGETS === '1') {
    const space = [...res['Content → Design'], ...res['Design → Content']]
    const miss = []
    if (median(space.map(x => x.ms)) > 600) miss.push(`SC-001 cards ${median(space.map(x => x.ms))} ms > 600`)
    if (median(space.map(x => x.frameMs)) > 100) miss.push(`SC-001 frame ${median(space.map(x => x.frameMs))} ms > 100`)
    // SC-002: what the browser has to decode and draw, before compression (the full page's HTML carries the same data).
    // With spec 036 the target is met with a saved copy; without one, pages still carry their tasks.
    for (const f of (fullCopy.length ? fullCopy : full).filter(f => f.page.startsWith('Space'))) if (f.htmlKB > 600) miss.push(`SC-002 ${f.page} HTML ${f.htmlKB} KB > 600`)
    const board = Number(views[0].split(' ')[1]); if (board > 1000) miss.push(`SC-003 brand Board ${board} ms > 1000`)
    console.log(miss.length ? `\nTargets missed:\n  ${miss.join('\n  ')}` : '\nAll targets met')
    await browser.close(); process.exit(miss.length ? 1 : 0)
  }
  await browser.close()
})().catch(e => { console.error(e); process.exit(1) })
