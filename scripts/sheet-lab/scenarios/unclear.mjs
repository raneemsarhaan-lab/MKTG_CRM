// The lab's Video sheet copy, from the "Unclear" list where a spec or design decides it (6 Dec 2026):
// the Data menu holds Mine / Show published / Show dropped (spec 026), Enter on a new clip starts the next
// one (spec 027 FR-031), videos fold from a − / + box beside the row number (design/linked-sheet-google.html),
// and a phone shows cards (design/sheets-ux.html).

const PHONE = { width: 390, height: 844 }

export const unclear = [
  {
    id: 'uc-enter-next-clip', hash: 'me=raneem',
    async run(t) {
      await t.focusCell('c:c05', 'title')
      await t.page.locator('[data-new-clip]').click()
      await t.idle(150)
      await t.page.keyboard.type('Hook take two')
      await t.page.keyboard.press('Enter')
      await t.idle(300)
      const made = (await t.tasks()).find(x => x.name === 'Hook take two')
      t.assert(made && made.parent_task_id === 'v1', 'saved as a clip of the video')
      const rows = await t.rows()
      t.assert(rows.includes(`c:${made.id}`), 'its row is on the sheet')
      t.assert(rows.some(r => r.startsWith('d:')), `Enter starts the next clip's row: ${rows.slice(-4)}`)
      await t.page.keyboard.type('Hook take three')
      await t.page.keyboard.press('Enter')
      await t.idle(300)
      t.assert((await t.tasks()).some(x => x.name === 'Hook take three' && x.parent_task_id === 'v1'), 'and that one saves too')
      await t.page.keyboard.press('Escape')
      await t.idle(120)
      t.eq((await t.rows()).filter(r => r.startsWith('d:')), [], 'Esc leaves no empty row behind')
    },
  },
  {
    id: 'uc-fold-box', hash: 'me=raneem',
    async run(t) {
      t.eq(await t.page.locator('[data-cell="v:v1|rowNo"] [data-video-fold="v1"]').count(), 1, 'the box sits in the row-number cell')
      t.eq(await t.page.locator('[data-cell="c:c01|rowNo"] .fx-gs-line').count(), 1, 'a line along the rows the video holds')
      t.eq(await t.page.getAttribute('[data-video-fold="v1"]', 'aria-label'), 'Collapse Strategy Execution and Leadership', 'named for a screen reader')
      await t.page.locator('[data-video-fold="v1"]').click()
      await t.idle(120)
      t.assert(!(await t.rows()).includes('c:c01'), 'folded')
      await t.page.locator('[data-video-fold="v1"]').click()
      await t.idle(120)
      t.assert((await t.rows()).includes('c:c01'), 'and open again')
    },
  },
  {
    id: 'uc-phone-cards', hash: 'me=raneem', viewport: PHONE,
    async run(t) {
      t.assert(await t.page.locator('[data-video-cards] .fx-pc-card').count() > 0, 'clips show as cards')
      t.eq(await t.page.locator('[data-toolbar]').count(), 0, 'the desktop bar is hidden')
      const m = await t.page.evaluate(() => ({ page: document.scrollingElement.scrollWidth, vw: innerWidth }))
      t.assert(m.page <= m.vw, `no sideways scroll: ${JSON.stringify(m)}`)
      for (const c of ['mine', 'stuck', 'published', 'archived']) t.eq(await t.page.locator(`[data-chip-${c}]`).count(), 1, `a ${c} chip`)
      await t.page.locator('[data-card="c01"] .fx-pc-card-main').click()
      await t.page.waitForSelector('[data-card-drawer]')
      for (const f of ['status', 'editor', 'reviewer', 'type', 'files', 'doc', 'design', 'post', 'published'])
        t.eq(await t.page.locator(`[data-card-drawer] [data-field="${f}"]`).count(), 1, `the drawer has ${f}`)
      await t.page.locator('[data-drawer-close]').click()
      await t.idle(100)
      t.eq(await t.page.locator('[data-card-drawer]').count(), 0, 'Done closes it')
    },
  },
  {
    id: 'uc-phone-chips', hash: 'me=raneem', viewport: PHONE,
    async run(t) {
      const cards = () => t.page.$$eval('[data-video-cards] [data-card]', els => els.map(e => e.getAttribute('data-card')))
      const all = await cards()
      t.assert(all.includes('c13'), 'dropped clips shown by default')
      await t.page.locator('[data-chip-archived]').click()
      await t.idle(120)
      t.assert(!(await cards()).includes('c13'), 'Archived off hides dropped clips')
      const published = (await t.tasks()).filter(x => x.parent_task_id === 'v1' && x.status === 'publish' && !x.dropped_at).map(x => x.id)
      t.assert(published.length > 0, 'the fixture has published clips')
      await t.page.locator('[data-chip-published]').click()
      await t.idle(120)
      t.eq(published.filter(id => (all.includes(id))).length > 0, true, 'they were cards before')
      const now = await cards()
      t.eq(published.filter(id => now.includes(id)), [], 'Published off hides them')
      await t.page.locator('[data-chip-stuck]').click()
      await t.idle(120)
      t.assert((await cards()).length <= now.length, 'Stuck narrows the cards')
    },
  },
  {
    id: 'uc-phone-draft', hash: 'me=raneem', viewport: PHONE,
    async run(t) {
      await t.page.locator('[data-video-cards] .fx-pc-add').first().click()
      await t.page.locator('[data-draft-card] input').fill('Phone clip')
      await t.page.keyboard.press('Enter')
      await t.idle(300)
      t.assert((await t.tasks()).some(x => x.name === 'Phone clip' && x.parent_task_id), 'a clip added from a card')
    },
  },
  {
    id: 'uc-phone-axe', hash: 'me=raneem', viewport: PHONE,
    async run(t) {
      t.eq(await t.axe('[data-video-sheet]'), [], 'no critical or serious issues')
    },
  },
]
