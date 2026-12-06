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
      for (const c of ['mine', 'late', 'published', 'archived']) t.eq(await t.page.locator(`[data-chip-${c}]`).count(), 1, `a ${c} chip`)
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
      await t.page.evaluate(() => window.__sheet.setTasks(ts => { const c = ts.find(x => x.parent_task_id === 'v1' && x.status !== 'publish' && !x.dropped_at); return ts.map(x => (x.id === c.id ? { ...x, due_date: '2020-01-01' } : x)) }))
      await t.idle(150)
      await t.page.locator('[data-chip-late]').click()
      await t.idle(120)
      const late = await cards()
      const tasks = await t.tasks()
      const today = new Date().toISOString().slice(0, 10)
      t.assert(late.length > 0 && late.every(id => { const x = tasks.find(k => k.id === id); return x.due_date && x.due_date.slice(0, 10) < today && x.status !== 'publish' }),
        `Late shows only clips past their due date: ${late}`)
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

  // ── The owner's answers, 6 Dec 2026 ──
  {
    id: 'uc-group', hash: 'me=raneem&view=1',
    async run(t) {
      const group = async v => {
        await t.page.locator('[data-sheet-more]').click()
        await t.page.locator('[data-columns-button]').click()
        await t.page.locator('[data-fields-drawer] select').first().selectOption(v)
        await t.idle(200)
        await t.page.keyboard.press('Escape')
        await t.idle(100)
      }
      const opts = async () => {
        await t.page.locator('[data-sheet-more]').click()
        await t.page.locator('[data-columns-button]').click()
        const o = await t.page.$$eval('[data-fields-drawer] select:first-of-type option', els => els.map(e => e.value))
        await t.page.keyboard.press('Escape')
        return o
      }
      t.eq(await opts(), ['video', 'stage', 'assignee', 'type', 'none'], 'the Content sheet\'s choices, with Video as the theme')
      await group('stage')
      let rows = await t.rows()
      t.eq(rows.filter(r => r.startsWith('v:')), [], 'by stage: the clips are grouped, not the videos')
      t.assert(rows[0].startsWith('g:') && rows.some(r => r.startsWith('c:')), `groups of clips: ${rows.slice(0, 5)}`)
      await group('type')
      rows = await t.rows()
      t.assert(rows[0].startsWith('g:') && rows.filter(r => r.startsWith('v:')).length === 0, 'by type')
      await group('none')
      rows = await t.rows()
      t.assert(rows.length > 0 && rows.every(r => r.startsWith('c:') || r.startsWith('l:')), `none: one list of clips: ${rows.slice(0, 4)}`)
      await group('video')
      t.eq((await t.rows())[0], 'v:v1', 'and back to the video bands')
    },
  },
  {
    id: 'uc-start-open', hash: 'me=raneem',
    async run(t) {
      const shut = await t.page.$$eval('[data-row^="v:"][aria-expanded="false"]', els => els.map(e => e.getAttribute('data-row')))
      t.eq(shut, [], 'every video starts open, as the Content sheet')
    },
  },
  {
    id: 'uc-post-linkedin', hash: 'me=raneem',
    async run(t) {
      await t.page.evaluate(() => window.__sheet.setTasks(ts => ts.map(x => (x.id === 'c04' ? { ...x, content_type_label: 'Post', post_url: null } : x))))
      await t.idle(150)
      await t.cell('c:c04', 'status').click()
      await t.page.locator('[data-menu-item="publish"]').click()
      await t.page.waitForSelector('[data-sheet-pop] input')
      t.assert((await t.page.locator('[data-sheet-pop]').innerText()).includes('Published! Paste the published link'), 'asks for the published link')
      await t.page.locator('[data-sheet-pop] input').fill('https://www.forefront.consulting/c04')
      await t.page.keyboard.press('Enter')
      await t.page.waitForFunction(() => /LinkedIn link/.test(document.querySelector('[data-sheet-pop]')?.textContent ?? ''), null, { timeout: 3000 })
      await t.page.locator('[data-sheet-pop] input').fill('https://www.linkedin.com/posts/c04')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      const task = await t.task('c04')
      t.eq([task.published_url, task.post_url], ['https://www.forefront.consulting/c04', 'https://www.linkedin.com/posts/c04'], 'both links, for a Post')
    },
  },
  {
    id: 'uc-post-only-for-posts', hash: 'me=raneem',
    async run(t) {
      await t.cell('c:c04', 'status').click()
      await t.page.locator('[data-menu-item="publish"]').click()
      await t.page.waitForSelector('[data-sheet-pop] input')
      await t.page.locator('[data-sheet-pop] input').fill('https://www.instagram.com/reel/c04')
      await t.page.keyboard.press('Enter')
      await t.idle(250)
      t.eq(await t.page.locator('[data-sheet-pop]').count(), 0, 'a Reel is not asked for a LinkedIn link')
    },
  },
  {
    id: 'uc-stage-word', hash: 'me=raneem',
    async run(t) {
      // A plain row's stage is typed (a clip's opens the stage menu); both refuse a word that is no stage the same way.
      await t.page.evaluate(() => window.__sheet.setLines(l => [...l, { id: 'l9', video_id: 'v1', title: 'Cutaways', date: null, values: {} }]))
      await t.idle(150)
      await t.focusCell('l:l9', 'status')
      await t.page.keyboard.type('Qwzx')
      await t.page.keyboard.press('Enter')
      await t.idle(300)
      const note = await t.text('l:l9', 'status')
      t.assert(note.includes('“Qwzx” isn’t a stage on this sheet. Use To Do,'), `the note lists the stages: ${note}`)
      t.assert(/Scheduled or Published, or add it/.test(note), `ending with "or": ${note}`)
    },
  },
  {
    id: 'uc-in-stage-hidden', hash: 'me=raneem&plain=1',
    async run(t) {
      t.eq(await t.page.locator('[data-cell="c:c01|inStage"]').count(), 0, 'no In stage column, as the Content Space')
    },
  },
]
