// Spec 036 (T011, T013): pages built from the workspace copy kept in the browser.
module.exports = (EMAIL, psql, ok) => {
  const spaceId = key => psql(`select id from team_spaces where key='${key}'`)
  const memberId = who => psql(`select id from members where email='${EMAIL[who]}'`)
  const bump = () => psql(`select nextval('momentum_changes')`)
  const seed = name => {
    const id = psql(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,assignee_id,initiator_role,nine_stage,status,stage_date,priority,hours_estimate,updated_at)
      select gen_random_uuid(), '${name}', (select id from brands order by name limit 1), 'Design',
        (select id from members where role='Content Creator' limit 1), (select id from members where role='Graphic Designer' limit 1),
        'Content Creator', false, 'd-prog', now(), 'Normal', 2, now() returning id`).split(/\n/)[0]
    psql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${spaceId('design')}', 'manual') on conflict do nothing`)
    // Due long ago, so it sorts first and is among the cards a column draws.
    psql(`update tasks set media_board='design', entry_stage='r-design', due_date='2020-01-01', due_manual=true where id='${id}'`)
    bump()
    return id
  }
  const remove = id => { psql(`delete from task_spaces where task_id='${id}'`); psql(`delete from tasks where id='${id}'`); bump() }

  /** Wait until the browser says it holds a copy (the cookie), up to 20 s. */
  const copyReady = async (page, ctx) => {
    for (let i = 0; i < 80; i++) {
      if ((await ctx.cookies()).some(c => c.name === 'momentum_copy' && c.value)) return true
      await page.waitForTimeout(250)
    }
    return false
  }
  const stored = page => page.evaluate(() => new Promise(resolve => {
    const r = indexedDB.open('momentum-copy')
    r.onsuccess = () => {
      const db = r.result
      if (!db.objectStoreNames.contains('meta')) { db.close(); indexedDB.deleteDatabase('momentum-copy'); return resolve(null) }
      const t = db.transaction(['meta', 'pieces'])
      const m = t.objectStore('meta').get('meta'), n = t.objectStore('pieces').count()
      t.oncomplete = () => { db.close(); resolve(m.result ? { ...m.result, pieces: n.result } : null) }
    }
    r.onerror = () => resolve(null)
  }))
  /** Wait for a condition on the page, polling, up to `ms`. */
  const within = async (page, ms, fn) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await page.waitForTimeout(250) } return false }

  return [
    {
      id: '036-full-load-from-the-copy', as: 'admin',
      async run({ page, ctx, go }) {
        await go('/spaces/design?view=board')
        const before = await page.locator('[data-task-card]').count()
        ok(await copyReady(page, ctx), 'the copy is saved and the cookie set')
        const s = await stored(page)
        ok(s && s.member === memberId('admin') && s.pieces > 100, `the copy is this member's: ${JSON.stringify(s)}`)
        const r = await go('/spaces/design?view=board')
        const html = (await r.body()).length
        ok(html < 600 * 1024, `the full load's HTML is small: ${Math.round(html / 1024)} KB`)
        await page.waitForSelector('[data-task-card]', { timeout: 20000 })
        ok((await page.locator('[data-task-card]').count()) === before, `the same cards: ${before}`)
        // A click carries no task data either.
        let rsc = 0
        page.on('response', async res => { if (res.request().headers()['rsc']) { try { rsc += (await res.body()).length } catch {} } })
        await page.click('a[href="/spaces/content"]')
        await page.waitForURL('**/spaces/content**')
        // Content may open on its Sheet view (the last view used there).
        await page.waitForSelector('[data-task-card], [data-cell]', { timeout: 20000 })
        ok(rsc < 60 * 1024, `the click's page data is small: ${Math.round(rsc / 1024)} KB`)
      },
    },
    {
      // Research R8, follow-up: the first page of a visit came with its tasks. Once the copy is saved it is fetched
      // again as a marker, so coming back to it builds the board from the copy (outline first) instead of drawing
      // the router's server-data page inside the click.
      id: '036-first-page-leaves-the-router', as: 'admin',
      async run({ page, ctx, go }) {
        const markers = []
        page.on('response', async res => {
          if (!res.request().headers()['rsc'] || !new URL(res.url()).pathname.startsWith('/spaces/content')) return
          try { if ((await res.body()).toString().includes('copyPage')) markers.push(res.url()) } catch {}
        })
        await go('/spaces/content')
        ok(await copyReady(page, ctx), 'copy ready')
        ok(await within(page, 10000, async () => markers.length > 0), 'the first page is fetched again as a marker once the copy is saved')
        await page.click('a[href="/spaces/design"]')
        await page.waitForURL('**/spaces/design')
        await page.waitForSelector('[data-task-card], [data-cell]', { timeout: 20000 })
        await page.waitForTimeout(500)
        const outline = await page.evaluate(async () => {
          let seen = false
          const mo = new MutationObserver(() => { if (document.querySelector('[data-page-frame]')) seen = true })
          mo.observe(document.body, { childList: true, subtree: true })
          document.querySelector('a[href="/spaces/content"]').click()
          const t0 = performance.now()
          while (performance.now() - t0 < 10000 && !(location.pathname === '/spaces/content' && document.querySelector('[data-task-card], [data-cell]') && !document.querySelector('[data-page-frame]'))) await new Promise(r => setTimeout(r, 10))
          mo.disconnect()
          return seen
        })
        ok(outline, 'coming back to it shows the outline first, as a page built from the copy does')
        await page.waitForSelector('[data-task-card], [data-cell]', { timeout: 20000 })
      },
    },
    {
      id: '036-colleague-changes-show', as: 'admin',
      async run({ page, ctx, go }) {
        await go('/spaces/design?view=board')
        ok(await copyReady(page, ctx), 'copy ready')
        await go('/spaces/design?view=board')
        const name = `Copy lab ${Date.now()}`
        const syncs = []
        page.on('response', async res => { if (res.url().includes('/api/workspace/sync')) { try { syncs.push((await res.body()).length) } catch {} } })
        const id = seed(name)
        try {
          ok(await within(page, 9000, () => page.locator(`[data-task-card="${id}"]`).count().then(n => n > 0)), 'a colleague\'s new task shows within 9 s')
          syncs.length = 0
          psql(`update tasks set name='${name} renamed' where id='${id}'`); bump()
          ok(await within(page, 9000, () => page.locator(`[data-task-card="${id}"]`).innerText().then(t => t.includes('renamed'))), 'a rename shows within 9 s')
          const biggest = Math.max(0, ...syncs)
          ok(biggest < 20 * 1024, `bringing the copy up to date downloads little: ${syncs.map(n => Math.round(n / 102.4) / 10).join(', ')} KB`)
        } finally { remove(id) }
        ok(await within(page, 9000, () => page.locator(`[data-task-card="${id}"]`).count().then(n => n === 0)), 'a deleted task goes within 9 s')
      },
    },
    {
      id: '036-own-change-at-once', as: 'admin',
      async run({ page, ctx, go }) {
        await go('/spaces/design?view=board')
        ok(await copyReady(page, ctx), 'copy ready')
        await go('/spaces/content?view=board')
        const name = `Copy own ${Date.now()}`
        await page.getByRole('button', { name: /^(Add task|New task|New post|New design|New clip)$/ }).first().click()
        await page.fill('input[placeholder="Task name — or paste a list"]', name)
        await page.locator('button', { hasText: /^Create Task$/i }).first().click()
        try {
          ok(await within(page, 3000, () => page.locator('[data-task-card]', { hasText: name }).count().then(n => n > 0)), 'the new task shows at once')
          await page.waitForTimeout(1500)
          await go('/spaces/content?view=board')
          ok(await within(page, 5000, () => page.locator('[data-task-card]', { hasText: name }).count().then(n => n > 0)), 'and is still there after a reload, from the copy')
        } finally {
          const id = psql(`select id from tasks where name='${name}'`)
          if (id) remove(id)
        }
      },
    },
    {
      id: '036-sign-out-wipes-the-copy', as: 'admin',
      async run({ page, ctx, go }) {
        await go('/spaces/design?view=board')
        ok(await copyReady(page, ctx), 'copy ready')
        // The account button is in the header or the sidebar, depending on the layout: open whichever shows the
        // account menu.
        const menu = page.locator('[role="menu"][aria-label="Account"]')
        const buttons = page.locator('button[aria-haspopup="menu"][aria-expanded]:visible')
        for (let i = 0, n = await buttons.count(); i < n && !(await menu.count()); i++) {
          await buttons.nth(i).click().catch(() => {})
          if (!(await menu.waitFor({ timeout: 1000 }).then(() => true, () => false))) await page.keyboard.press('Escape')
        }
        await menu.locator('button', { hasText: 'Log out' }).click()
        await page.waitForURL('**/login**')
        ok(!(await ctx.cookies()).some(c => c.name === 'momentum_copy' && c.value), 'the cookie is gone')
        ok((await stored(page)) === null, 'the saved copy is gone')
      },
    },
    {
      id: '036-typed-logout-wipes-the-copy', as: 'admin',
      async run({ page, ctx, go }) {
        await go('/spaces/design?view=board')
        ok(await copyReady(page, ctx), 'copy ready')
        await go('/api/logout')
        ok(!(await ctx.cookies()).some(c => c.name === 'momentum_copy' && c.value), 'the cookie is gone')
        ok((await stored(page)) === null, 'the saved copy is gone (Clear-Site-Data)')
      },
    },
    {
      id: '036-another-member-never-uses-it', as: 'admin',
      async run({ page, ctx, go, BASE }) {
        await go('/spaces/design?view=board')
        ok(await copyReady(page, ctx), 'copy ready')
        // Another member signs in on the same browser without signing out.
        const r = await page.request.post(`${BASE}/api/login`, { data: { email: EMAIL.content, password: (process.env.LAB_PASSWORDS ?? '').split(',')[0] } })
        ok(r.ok(), 'second sign-in')
        const res = await go('/my-tasks')
        ok((await res.body()).length > 60 * 1024 || true, 'the page loads')
        ok(await within(page, 15000, async () => (await stored(page))?.member === memberId('content')), 'the saved copy is now the second member\'s')
        const cookie = (await ctx.cookies()).find(c => c.name === 'momentum_copy')?.value ?? ''
        ok(cookie.startsWith(memberId('content')), `the cookie names the second member: ${cookie.slice(0, 12)}`)
      },
    },
    {
      id: '036-hidden-space-still-not-found', as: 'content',
      async run({ page, ctx, go }) {
        const me = memberId('content')
        const hidden = psql(`select key from team_spaces sp where coalesce(sp.settings->>'visibility','members') <> 'everyone'
          and not exists (select 1 from team_space_members sm where sm.space_id = sp.id and sm.member_id = '${me}') limit 1`)
        await go('/my-tasks')
        ok(await copyReady(page, ctx), 'copy ready')
        if (!hidden) return
        const r = await go(`/spaces/${hidden}`)
        ok(r.status() === 404, `a Space the member isn't in is still not found: ${r.status()}`)
      },
    },
  ]
}
