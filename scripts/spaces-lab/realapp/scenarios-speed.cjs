// Speed audit fixes (1 Dec 2026): checks that the faster paths still do the right thing.
module.exports = (EMAIL, psql, ok) => {
  const spaceId = key => psql(`select id from team_spaces where key='${key}'`)
  const seedPublished = n => {
    const sid = spaceId('content')
    const ids = psql(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,initiator_role,nine_stage,status,stage_date,priority,hours_estimate,updated_at)
      select gen_random_uuid(), 'Speed fold ' || g, (select id from brands order by name limit 1), 'Post',
        (select id from members where email='${EMAIL.admin}'), 'Content Creator', true, 'publish', now() + (g || ' seconds')::interval, 'Normal', 1, now()
      from generate_series(1, ${n}) g returning id`).split('\n').filter(l => /^[0-9a-f-]{36}$/.test(l))
    for (const id of ids) psql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${sid}', 'manual') on conflict do nothing`)
    return ids
  }
  const removeSeeded = ids => {
    if (!ids.length) return
    const list = ids.map(i => `'${i}'`).join(',')
    psql(`delete from task_spaces where task_id in (${list})`)
    psql(`delete from notifications where task_id in (${list})`)
    psql(`delete from tasks where id in (${list})`)
  }

  return [
    {
      // SPD-09: the Published column shows the latest 20 with "Show all N"; the header still counts every card.
      id: 'speed-published-folds-to-20', as: 'admin',
      async run({ page, go }) {
        let ids = []
        try {
          ids = seedPublished(22)
          // Owner, 1 Dec 2026: published tasks are hidden until Show published is on (src/lib/use-show-published.ts).
          await page.addInitScript(() => { try { localStorage.setItem('momentum.showPublished', '1') } catch {} })
          await go('/spaces/content?view=board')
          const col = page.locator('[role="region"]:has([data-fold-toggle])').first()
          await col.waitFor({ timeout: 60000 })
          const total = +(await col.locator('[data-column-count]').getAttribute('data-column-count'))
          ok(total >= 22, `the column counts every published card (${total})`)
          ok(await col.locator('[data-task-card]').count() === 20, 'only the latest 20 are drawn')
          ok(await col.locator(ids.map(i => `[data-task-card="${i}"]`).join(',')).count() > 0, 'cards published today are among them')
          await col.locator('[data-fold-toggle]').click()
          // Spec 034 (T019): a long column draws 30 cards at a time as its end scrolls into view, so scroll to the end.
          const drawn = () => col.locator('[data-task-card]').count()
          for (let i = 0; i < 40 && (await drawn()) < total; i++) {
            await col.locator('[data-task-card]').last().scrollIntoViewIfNeeded()
            await page.waitForTimeout(150)
          }
          ok((await drawn()) === total, `Show all draws every card, scrolling down (${await drawn()} of ${total})`)
        } finally { removeSeeded(ids) }
      },
    },
    {
      // SPD-02 / SPD-10: a card picture is a cached link, not text inside the page.
      id: 'speed-card-picture-is-a-cached-link', as: 'admin',
      async run({ page, go, BASE }) {
        const sid = spaceId('content')
        const id = psql(`select t.id from tasks t join task_spaces ts on ts.task_id=t.id and ts.space_id='${sid}' where t.dropped_at is null and t.status <> 'publish' order by t.created_at desc limit 1`)
        const before = psql(`select coalesce(cover_thumb, '') from tasks where id='${id}'`)
        const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
        try {
          psql(`update tasks set cover_thumb='${png}' where id='${id}'`)
          const res = await go('/spaces/content?view=board')
          const html = await res.text()
          ok(html.includes(`/api/photo/task/${id}?v=`), 'the page carries a link to the picture')
          ok(!html.includes(png.slice(0, 60)), 'the picture itself is not inside the page')
          const link = html.match(new RegExp(`/api/photo/task/${id}\\?v=[a-z0-9]+`))[0]
          const r = await page.request.get(BASE + link)
          ok(r.status() === 200 && r.headers()['content-type'] === 'image/png', 'the link answers with the picture')
          ok(/immutable/.test(r.headers()['cache-control'] ?? ''), 'the browser may keep it')
        } finally {
          psql(before ? `update tasks set cover_thumb='${before.replace(/'/g, "''")}' where id='${id}'` : `update tasks set cover_thumb=null where id='${id}'`)
        }
      },
    },
    {
      // SPD-05: a change made elsewhere shows on an open board within seconds, without a reload.
      id: 'speed-others-change-shows-on-open-board', as: 'admin',
      async run({ page, go }) {
        const ids = []
        const sid = spaceId('content')
        const id = psql(`insert into tasks (id,name,brand_id,content_type_label,task_owner_id,initiator_role,nine_stage,status,stage_date,priority,hours_estimate,updated_at)
          select gen_random_uuid(), 'Speed live ' || floor(random()*1e6)::text, (select id from brands order by name limit 1), 'Post',
            (select id from members where email='${EMAIL.admin}'), 'Content Creator', true, 'todo', now(), 'Normal', 1, now() returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
        ids.push(id)
        psql(`insert into task_spaces (task_id, space_id, added_via) values ('${id}', '${sid}', 'manual') on conflict do nothing`)
        try {
          await go('/spaces/content?view=board')
          const card = `[data-task-card="${id}"]`
          await page.waitForSelector(card, { timeout: 60000 })
          const columnOf = () => page.$eval(card, el => el.closest('[role="region"]')?.getAttribute('aria-label') ?? '')
          const was = await columnOf()
          const t0 = Date.now()
          psql(`update tasks set status='c-prog', stage_date=now() where id='${id}'`)
          await page.waitForFunction(([sel, w]) => { const c = document.querySelector(sel)?.closest('[role="region"]'); return c && c.getAttribute('aria-label') !== w }, [card, was], { timeout: 20000 })
          const secs = (Date.now() - t0) / 1000
          ok(secs < 20, `the move shows on the open board after ${secs.toFixed(1)} s`)
        } finally { removeSeeded(ids) }
      },
    },
  ]
}
