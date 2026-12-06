// The lab's Video sheet copy, brought up to the live Content sheet's behaviours (6 Dec 2026, the "Frozen" list).
// Clips stay clips; plain rows, Insert row above / below, row drag, the hover 🗑, Delete N rows, the task-field
// cells, link checks, Show published, the bar's + Column, the bulk bar's Space and the Data menu's commands.

const seedLine = (t, rec) => t.page.evaluate(r => window.__sheet.setLines(l => [...l, { date: null, values: {}, ...r }]), rec)
const lines = t => t.page.evaluate(() => window.__sheet.lines)
/** Show a hidden built-in column from the ＋ at the end of the header. */
async function showCol(t, key) {
  await t.page.locator('[data-add-field]').click()
  await t.page.locator(`[data-sheet-menu] [data-menu-item="${key}"]`).click()
  await t.idle(150)
}
/** The row menu, from the keyboard: Home to the row's number, then Enter. */
async function rowMenu(t, row) {
  await t.focusCell(row, 'title')
  await t.page.keyboard.press('Home')
  await t.page.keyboard.press('Enter')
  await t.page.locator('[data-sheet-menu]').waitFor({ timeout: 3000 })
}

export const frozen = [
  {
    id: 'fz-insert-row', hash: 'me=raneem',
    async run(t) {
      await rowMenu(t, 'c:c02')
      t.eq((await t.menuItems()).slice(0, 2), ['above', 'below'], 'the row menu starts with Insert row above / below')
      await t.page.locator('[data-menu-item="below"]').click()
      await t.idle(120)
      const rows = await t.rows()
      t.assert(rows[rows.indexOf('c:c02') + 1]?.startsWith('d:'), `a new row just below: ${rows.slice(0, 6)}`)
      await t.page.keyboard.type('B-roll ideas')
      await t.page.keyboard.press('Enter')
      await t.idle(250)
      const made = (await lines(t)).find(l => l.title === 'B-roll ideas')
      t.assert(made && made.video_id === 'v1', 'saved as a plain row of the video')
      const after = await t.rows()
      t.eq(after[after.indexOf('c:c02') + 1], `l:${made.id}`, 'in that place')
      t.assert(after[after.indexOf(`l:${made.id}`) + 1]?.startsWith('d:'), 'Enter starts the next row below it')
      await t.page.keyboard.press('Escape')
      t.eq((await t.text(`l:${made.id}`, 'task')).trim(), 'Make task', 'a plain row offers Make task')
      t.eq(await t.page.locator(`[data-cell="l:${made.id}|status"]`).count(), 1, 'and has cells of its own')
    },
  },
  {
    id: 'fz-plain-row', hash: 'me=lina',
    async run(t) {
      await seedLine(t, { id: 'l1', video_id: 'v1', title: 'Cutaway list' })
      await t.idle(120)
      t.assert((await t.rows()).includes('l:l1'), 'a plain row shows under its video')
      await t.focusCell('l:l1', 'title')
      await t.page.keyboard.press('Enter')
      await t.page.keyboard.press('ControlOrMeta+a')
      await t.page.keyboard.type('Cutaways')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await lines(t)).find(l => l.id === 'l1').title, 'Cutaways', 'its title is typed')
      await showCol(t, 'date')
      await t.focusCell('l:l1', 'date')
      await t.page.keyboard.type('2026-12-20')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await lines(t)).find(l => l.id === 'l1').date, '2026-12-20', 'and its date')
      // Make task: the row becomes a clip, in its place.
      const at = (await t.rows()).indexOf('l:l1')
      await t.cell('l:l1', 'task').click()
      await t.idle(250)
      const clip = (await t.tasks()).find(x => x.name === 'Cutaways')
      t.assert(clip && clip.parent_task_id === 'v1', 'Make task made a clip of the video')
      t.eq((await t.rows())[at], `c:${clip.id}`, 'in the row\'s place')
      t.eq((await lines(t)).length, 0, 'and the plain row is gone')
      t.assert((await t.toast()).includes('Task made from the row'), await t.toast())
    },
  },
  {
    id: 'fz-row-delete', hash: 'me=raneem',
    async run(t) {
      await seedLine(t, { id: 'l2', video_id: 'v1', title: 'Spare row' })
      await t.idle(120)
      // A plain row's 🗑 deletes it at once.
      await t.cell('l:l2', 'title').hover()
      await t.page.locator('[data-row-delete="l:l2"]').click()
      await t.idle(200)
      t.eq((await lines(t)).length, 0, 'a plain row goes at once')
      t.assert((await t.toast()).includes('Row deleted'), await t.toast())
      // A clip's 🗑 asks, then deletes its task for good.
      await t.cell('c:c05', 'title').hover()
      await t.page.locator('[data-row-delete="c:c05"]').click()
      await t.page.locator('[data-delete-task-pop]').waitFor({ timeout: 3000 })
      t.assert((await t.page.locator('[data-delete-task-pop]').innerText()).includes('deleted for good'), 'a clip asks first')
      await t.page.locator('[data-delete-task-confirm]').click()
      await t.idle(250)
      t.eq(await t.task('c05'), undefined, 'then its task is deleted')
      t.eq((await t.lab()).calls.filter(c => c.fn === 'bulkDelete').map(c => c.args[0]), [['c05']], 'through the delete call')
    },
  },
  {
    id: 'fz-row-delete-readonly', hash: 'me=sara',
    async run(t) {
      // Sara can't edit c99 (Raneem's, nobody assigned): no 🗑; she can on her own clip.
      await t.cell('c:c99', 'title').hover()
      t.eq(await t.page.locator('[data-row-delete="c:c99"]').count(), 0, 'no 🗑 where the member may not delete')
      await t.cell('c:c05', 'title').hover()
      t.eq(await t.page.locator('[data-row-delete="c:c05"]').count(), 1, 'one on her own clip')
    },
  },
  {
    id: 'fz-delete-rows', hash: 'me=raneem',
    async run(t) {
      await t.cell('c:c01', 'title').click()
      await t.cell('c:c02', 'title').click({ modifiers: ['Shift'] })
      await t.cell('c:c02', 'title').click({ button: 'right' })
      await t.page.locator('[data-cell-menu] [data-item="deleteRows"]').click()
      await t.page.locator('[data-delete-rows]').waitFor({ timeout: 3000 })
      t.assert((await t.page.locator('[data-delete-rows]').innerText()).includes('2 of them are tasks'), 'Delete N rows says what goes')
      await t.page.locator('[data-delete-rows] button.is-danger, [data-delete-rows] [data-ok]').first().click()
      await t.idle(300)
      t.eq((await t.tasks()).filter(x => ['c01', 'c02'].includes(x.id)).length, 0, 'both clips deleted')
      t.assert((await t.toast()).includes('2 rows deleted'), await t.toast())
    },
  },
  {
    id: 'fz-row-drag', hash: 'me=raneem',
    async run(t) {
      const before = await t.rows()
      t.assert(before.indexOf('c:c05') > before.indexOf('c:c02'), 'c05 starts below c02')
      const to = t.cell('c:c02', 'rowNo')
      const box = await to.boundingBox()
      await t.cell('c:c05', 'rowNo').dragTo(to, { targetPosition: { x: box.width / 2, y: 2 } })
      await t.idle(300)
      const after = await t.rows()
      t.eq(after[after.indexOf('c:c02') - 1], 'c:c05', 'dragged by its number, it lands above c02')
      t.eq((await t.lab()).calls.filter(c => c.fn === 'moveRow').map(c => c.args), [['c05', { videoId: 'v1', anchor: { id: 'c02', where: 'above' } }]], 'one move, beside the row')
    },
  },
  {
    id: 'fz-drag-to-video', hash: 'me=raneem&video=all',
    async run(t) {
      const band = t.cell('v:v2', 'rowNo')
      const box = await band.boundingBox()
      await t.cell('c:c05', 'rowNo').dragTo(band, { targetPosition: { x: box.width / 2, y: box.height / 2 } })
      await t.idle(300)
      t.eq((await t.task('c05')).parent_task_id, 'v2', 'dropped on a video, the clip moves to it')
      t.assert((await t.toast()).includes('Moved to'), await t.toast())
    },
  },
  {
    id: 'fz-cells', hash: 'me=raneem',
    async run(t) {
      // Reviewer is the task's owner, picked from the team.
      await t.cell('c:c01', 'reviewer').click()
      await t.page.locator('[data-sheet-menu] [data-menu-item="omar"]').click()
      await t.idle(200)
      t.eq((await t.task('c01')).task_owner_id, 'omar', 'Reviewer sets the owner')
      // Priority, Tags and Brand: hidden until shown from ＋.
      for (const k of ['priority', 'tags', 'brand']) await showCol(t, k)
      await t.cell('c:c01', 'priority').click()
      await t.page.locator('[data-sheet-menu] [data-menu-item="High"]').click()
      await t.idle(200)
      t.eq((await t.task('c01')).priority, 'High', 'Priority')
      t.assert((await t.text('c:c01', 'priority')).includes('High'), 'shown with its flag')
      await t.cell('c:c01', 'tags').click()
      await t.page.locator('[data-sheet-menu] [data-menu-item="tg1"]').click()
      await t.idle(200)
      t.eq((await t.task('c01')).tag_ids, ['tg1'], 'Tags')
      t.assert((await t.text('c:c01', 'tags')).includes('Launch'), 'shown by name')
      const was = (await t.task('c01')).brand_id ?? null
      await t.cell('c:c01', 'brand').click()
      await t.page.locator('[data-sheet-menu] [data-menu-item="b1"]').click()
      await t.idle(200)
      t.eq((await t.task('c01')).brand_id, 'b1', 'Brand')
      t.assert((await t.toast()).includes('Acme'), await t.toast())
      await t.page.locator('[data-sheet-toast] button').click()
      await t.idle(250)
      t.eq((await t.task('c01')).brand_id || null, was, 'with Undo')
    },
  },
  {
    id: 'fz-dates-type', hash: 'me=raneem',
    async run(t) {
      await t.focusCell('c:c01', 'due')
      await t.page.keyboard.type('2026-12-24')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await t.task('c01')).due_date?.slice(0, 10), '2026-12-24', 'a due date is typed')
      await t.focusCell('c:c01', 'due')
      await t.page.keyboard.type('someday')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await t.task('c01')).due_date?.slice(0, 10), '2026-12-24', 'a date it can\'t read changes nothing')
      await t.page.keyboard.press('Escape')
      await showCol(t, 'date')
      await t.focusCell('c:c01', 'date')
      await t.page.keyboard.type('2027-01-05')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await t.task('c01')).publish_date, '2027-01-05', 'the publishing date too')
      // QF-06: a type is read from the text (here pasted, as Sheets would); one it doesn't know is refused.
      await t.focusCell('c:c01', 'type')
      if (await t.page.locator('[data-sheet-pop], [data-sheet-menu]').count()) { await t.page.keyboard.press('Escape'); await t.idle(80) }
      await t.paste({ text: 'Story' })
      await t.idle(250)
      t.eq((await t.task('c01')).content_type_label, 'Story', 'a typed type')
      await t.paste({ text: 'Podcast' })
      await t.idle(250)
      t.eq((await t.task('c01')).content_type_label, 'Story', 'an unknown type changes nothing')
    },
  },
  {
    id: 'fz-links', hash: 'me=raneem',
    async run(t) {
      await t.focusCell('c:c01', 'doc')
      if (await t.page.locator('[data-sheet-pop]').count()) { await t.page.keyboard.press('Escape'); await t.idle(80) }
      await t.paste({ text: 'just words' })
      await t.idle(200)
      t.eq((await t.task('c01')).attachments.filter(a => a.link_role === 'working_doc').length, 0, 'a value that is not a link is not saved')
      t.eq((await t.lab()).calls.filter(c => c.fn === 'setPieceLink').length, 0, 'and nothing is sent')
      await t.paste({ text: 'https://docs.google.com/document/d/zz' })
      await t.idle(250)
      t.eq((await t.task('c01')).attachments.filter(a => a.link_role === 'working_doc').map(a => a.url), ['https://docs.google.com/document/d/zz'], 'a link is')
      await t.focusCell('c:c01', 'title')
      await t.page.keyboard.press('ArrowRight')
      while ((await t.active()) !== 'c:c01|doc') await t.page.keyboard.press('ArrowRight')
      await t.page.keyboard.press('Enter')
      const input = t.page.locator('[data-sheet-pop] input')
      await input.waitFor({ timeout: 3000 })
      await input.fill('')
      await t.page.keyboard.press('Enter')
      await t.idle(250)
      t.assert((await t.toast()).includes('Link removed'), `emptied, it says so: ${await t.toast()}`)
    },
  },
  {
    id: 'fz-show-published', hash: 'me=raneem',
    async run(t) {
      const published = (await t.tasks()).filter(x => x.parent_task_id === 'v1' && x.status === 'publish').map(x => `c:${x.id}`)
      t.assert(published.length > 0, 'the fixture has published clips')
      const shown = await t.rows()
      t.eq(published.filter(k => !shown.includes(k)), [], 'shown while Show published is on')
      await t.page.evaluate(d => document.dispatchEvent(new CustomEvent('momentum:rows-command', { detail: d })), 'published')
      await t.idle(150)
      t.eq(await t.page.getAttribute('[data-video-sheet]', 'data-published'), 'false', 'Show published, off')
      const rows = await t.rows()
      t.eq(published.filter(k => rows.includes(k)), [], 'published clips are hidden')
      t.assert(rows.includes('v:v1'), 'the video stays')
      await t.page.evaluate(d => document.dispatchEvent(new CustomEvent('momentum:rows-command', { detail: d })), 'published')
      await t.idle(150)
      const back = await t.rows()
      t.eq(published.filter(k => !back.includes(k)), [], 'and back')
    },
  },
  {
    id: 'fz-data-menu', hash: 'me=lina',
    async run(t) {
      await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:rows-command', { detail: 'mine' })))
      await t.idle(150)
      t.eq((await t.rows()).filter(r => r.startsWith('c:')), ['c:c01', 'c:c02', 'c:c05', 'c:c07'], "the Data menu's Mine works here too")
    },
  },
  {
    id: 'fz-empty-admin', hash: 'me=raneem&video=nope',
    async run(t) {
      t.assert((await t.page.locator('.fx-sheet-empty').innerText()).includes('Add one with + Video'), 'admins are told how to start')
    },
  },
  {
    id: 'fz-empty-user', hash: 'me=lina&video=nope',
    async run(t) {
      t.assert((await t.page.locator('.fx-sheet-empty').innerText()).includes('Open a Video task'), 'others, where videos come from')
    },
  },
  {
    id: 'fz-add-column', hash: 'me=raneem&fs=1',
    async run(t) {
      await t.page.locator('[data-toolbar] [data-add-column]').click()
      await t.page.locator('[data-add-column-panel]').waitFor({ timeout: 3000 })
      t.eq(await t.page.locator('[data-add-column-panel]').count(), 1, "+ Column opens the field library's ＋ panel")
    },
  },
  {
    id: 'fz-row-spaces', hash: 'me=raneem',
    async run(t) {
      await rowMenu(t, 'c:c01')
      await t.page.locator('[data-menu-item="spaces"]').click()
      await t.page.locator('[data-row-space-add="s-social"]').click()
      await t.idle(200)
      t.eq((await t.lab()).calls.filter(c => c.fn === 'bulkSpace').map(c => c.args), [[['c01'], 's-social', 'add']], 'Spaces… adds the clip to a Space')
      t.assert((await t.toast()).includes('Social'), await t.toast())
    },
  },
  {
    id: 'fz-axe', hash: 'me=raneem',
    async run(t) {
      await seedLine(t, { id: 'l3', video_id: 'v1', title: 'Plain row' })
      await t.idle(120)
      t.eq(await t.axe('[data-video-sheet]'), [], 'no serious accessibility problems with plain rows and the new bar')
    },
  },
  {
    id: 'fz-rtl', hash: 'me=raneem&locale=ar&video=nope',
    async run(t) {
      t.assert((await t.page.locator('.fx-sheet-empty').innerText()).includes('+ فيديو'), 'the admin empty text in Arabic')
    },
  },
]
