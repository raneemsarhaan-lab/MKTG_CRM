// Sheet columns you can shape (spec 010): one or more scenarios per acceptance
// scenario, then keyboard, Arabic and axe. `cols=1` loads column-fixtures.ts:
// Content has Copy status (renamed Status), a hidden Pillar, and custom Hook
// (text), Platform (choice), Reviewer (person), Approved (checkbox), Words
// (number), Go-live (date) and Brief (link); the Video sheet has Hook and
// Music cleared in Full and Editing.

const C = 'view=content&cols=1'
const POST1 = 'f51f43c9-069d-46af-95c0-04cba2f72efa'
const POST2 = '3be798dc-ba7a-4742-a1df-d48722c2b039'
const heads = t => t.page.$$eval('[role="columnheader"]:not([data-tail-head])', hs => hs.slice(1).map(h => (h.querySelector('.fx-sheet-th-name')?.textContent ?? h.textContent).trim()))
const cols = t => t.page.evaluate(() => window.__cols)
const calls = async (t, fn) => (await t.lab()).calls.filter(c => c.fn === fn).map(c => c.args)
async function headMenu(t, key) {
  await t.page.locator(`[data-col-menu="${key}"]`).click({ force: true })
  await t.page.waitForSelector('[data-sheet-menu]')
}
const pick = (t, item) => t.page.locator(`[data-sheet-menu] [data-menu-item="${item}"]`).click()
const valueOf = async (t, id, task) => (await cols(t)).values[id]?.[task]
async function openPlan(t, opts) {
  await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:rows-command', { detail: 'pastePlan' })))
  await t.page.waitForSelector('[data-plan-preview] textarea')
  const text = await t.page.evaluate(o => window.__sheet.customPlanText(o), opts)
  await t.page.locator('[data-plan-preview] textarea').fill(text)
  await t.page.waitForSelector('[data-plan-counts]')
}
const planCounts = t => t.page.locator('[data-plan-counts]').innerText().then(s => s.trim())
async function openClips(t, opts) {
  await t.tool('[data-paste-clips]', 'click')
  await t.page.waitForSelector('[data-paste-preview] textarea')
  const text = await t.page.evaluate(o => window.__sheet.customClipText(o), opts)
  await t.page.locator('[data-paste-preview] textarea').fill(text)
  await t.page.waitForSelector('[data-paste-counts]')
}

export const columns = [
  // ── US1: rename ──────────────────────────────────────────────────────────
  {
    id: 'col-1-rename', hash: C,
    async run(t) {
      await headMenu(t, 'status')
      await pick(t, 'rename')
      await t.page.locator('[data-column-rename] input').fill('Stage')
      await t.page.locator('[data-column-rename] button[type="submit"]').click()
      await t.idle(200)
      t.assert((await heads(t)).includes('Stage'), 'renamed for everyone (the shared layout)')
      t.eq((await calls(t, 'col.rename')).length, 1, 'saved')
      await t.cell(`k:${POST1}`, 'status').click()
      t.assert((await t.menuItems()).length > 0, 'the status menu still works under its new name (SC-005)')
    },
  },
  {
    id: 'col-1-taken', hash: C,
    async run(t) {
      await headMenu(t, 'c:hook')
      await pick(t, 'rename')
      await t.page.locator('[data-column-rename] input').fill('assignee')
      await t.page.locator('[data-column-rename] button[type="submit"]').click()
      await t.idle(150)
      t.assert(/already a column/.test(await t.page.locator('[data-column-rename] [role="alert"]').innerText()), 'a name in use is refused')
      await t.page.locator('[data-column-rename] input').fill('')
      await t.page.locator('[data-column-rename] button[type="submit"]').click()
      await t.idle(100)
      t.assert(/needs a name/.test(await t.page.locator('[data-column-rename] [role="alert"]').innerText()), 'an empty name is refused')
      t.eq((await calls(t, 'col.rename')).length, 0, 'nothing saved')
    },
  },
  {
    id: 'col-1-reset', hash: `${C}&locale=ar`,
    async run(t) {
      t.assert((await heads(t)).includes('Copy status'), 'a renamed column shows its name as typed, in Arabic too')
      await headMenu(t, 'status')
      t.assert((await t.menuItems()).includes('reset'), 'Reset name offered')
      await pick(t, 'reset')
      await t.idle(200)
      t.assert((await heads(t)).includes('المرحلة'), 'the default name returns, translated (FR-012)')
    },
  },
  // ── US2: add a column of your own ────────────────────────────────────────
  {
    id: 'col-2-add', hash: C,
    async run(t) {
      // Spec 026 (§6): + Column asks first — a Task field, or a column of the sheet's own.
      await t.tool('[data-add-column]', 'click')
      await t.page.click('[data-add-sheet-only]')
      await t.page.locator('[data-column-editor] input[type="text"]').first().fill('Notes')
      await t.page.locator('[data-column-editor] button[type="submit"]').click()
      await t.idle(200)
      t.eq((await heads(t)).at(-1), 'Notes', 'added at the end')
      const rec = (await cols(t)).records.find(r => r.name === 'Notes')
      t.assert(rec && rec.kind === 'text', 'a Text column')
      await t.focusCell(`k:${POST1}`, rec.key)
      await t.page.keyboard.type('Check the numbers')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq(await valueOf(t, rec.id, POST1), 'Check the numbers', 'a value typed and saved')
    },
  },
  {
    id: 'col-2-insert', hash: C,
    async run(t) {
      await headMenu(t, 'type')
      await pick(t, 'after')
      await t.page.locator('[data-column-editor] input[type="text"]').first().fill('Angle')
      await t.page.locator('[data-column-editor] button[type="submit"]').click()
      await t.idle(200)
      const h = await heads(t)
      t.eq(h.slice(0, 3), ['Title', 'Type', 'Angle'], 'inserted right after Type (FR-021)')
    },
  },
  {
    id: 'col-2-kinds', hash: C,
    async run(t) {
      // Number refuses words; the old value stays (FR-023).
      await t.focusCell(`k:${POST1}`, 'c:words')
      await t.page.keyboard.type('abc')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.assert(/Not a number/.test(await t.text(`k:${POST1}`, 'c:words')), 'Not a number')
      t.eq(await valueOf(t, 'words', POST1), '184', 'old value kept')
      // Date takes 20/11/2026.
      await t.focusCell(`k:${POST1}`, 'c:golive')
      await t.page.keyboard.type('20/11/2026')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq(await valueOf(t, 'golive', POST1), '2026-11-20', 'DD/MM/YYYY read')
      // Checkbox: Space toggles.
      await t.focusCell(`k:${POST1}`, 'c:approved')
      await t.idle(200)
      t.eq(await valueOf(t, 'approved', POST1), undefined, 'a click unchecks it')
      await t.page.keyboard.press(' ')
      await t.idle(200)
      t.eq(await valueOf(t, 'approved', POST1), '1', 'Space checks it again')
      // Link refuses a non-link.
      await t.cell(`k:${POST1}`, 'c:brief').click()
      await t.page.locator('[data-sheet-pop] input').fill('not a link')
      await t.page.keyboard.press('Enter')
      await t.idle(150)
      t.assert(await t.page.locator('[data-sheet-pop]').count() === 1, 'the link box stays open on a non-link')
      await t.page.locator('[data-sheet-pop] input').fill('https://docs.google.com/document/d/brief')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await t.text(`k:${POST1}`, 'c:brief')).trim(), 'Google Docs', 'shown by site name')
      // Person: a menu with avatars.
      await t.cell(`k:${POST1}`, 'c:reviewer').click()
      await t.page.locator('[data-sheet-menu] [data-menu-item="noran"]').click()
      await t.idle(200)
      t.eq(await valueOf(t, 'reviewer', POST1), 'noran', 'a team member')
      // Delete clears a custom cell.
      await t.focusCell(`k:${POST1}`, 'c:reviewer')
      await t.page.keyboard.press('Escape')
      await t.page.keyboard.press('Delete')
      await t.idle(200)
      t.eq(await valueOf(t, 'reviewer', POST1), undefined, 'Delete clears it')
    },
  },
  {
    id: 'col-2-choice-typeahead', hash: C,
    async run(t) {
      await t.focusCell('k:v1', 'c:platform')
      await t.page.keyboard.type('ins')
      await t.page.waitForSelector('[data-sheet-combo]')
      t.eq(await t.page.locator('[data-sheet-combo] input').inputValue(), 'ins', 'typed letters stay in order')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq(await valueOf(t, 'platform', 'v1'), 'ig', 'Instagram picked')
      await t.focusCell('k:v1', 'c:platform')
      await t.page.keyboard.type('Threads')
      await t.page.waitForSelector('[data-combo-add]')
      // QA 26 Nov 2026 (QF-02): Enter on a typed name never adds it; the "+ name" row adds when clicked.
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.assert(!(await cols(t)).records.find(r => r.key === 'c:platform').options.some(o => o.name === 'Threads'), 'Enter alone adds nothing')
      await t.page.locator('[data-combo-add]').click()
      await t.idle(300)
      const rec = (await cols(t)).records.find(r => r.key === 'c:platform')
      t.assert(rec.options.some(o => o.name === 'Threads'), 'a missing option added, for everyone')
      t.eq(rec.options.find(o => o.name === 'Threads').id, await valueOf(t, 'platform', 'v1'), 'and set on the row')
    },
  },
  {
    id: 'col-2-readonly', hash: `${C}&me=sara`,
    async run(t) {
      // Spec 013 R8 (FR-060): team columns are open to every member on a live task.
      await t.focusCell(`k:${POST1}`, 'c:hook')
      await t.page.keyboard.press('Enter')
      await t.page.keyboard.type('Sara was here')
      await t.page.keyboard.press('Enter')
      await t.idle(150)
      t.eq((await calls(t, 'col.value')).length, 1, 'a member who may not edit the task can still fill a team column (spec 013 R8)')
      // But anyone may shape the columns (FR-003).
      await headMenu(t, 'c:hook')
      t.assert((await t.menuItems()).includes('rename'), 'the column menu is open to everyone')
    },
  },
  // ── US3: rearrange ───────────────────────────────────────────────────────
  {
    id: 'col-3-move', hash: C,
    async run(t) {
      await headMenu(t, 'assignee')
      await pick(t, 'left')
      await t.idle(200)
      const h = await heads(t)
      t.assert(h.indexOf('Assignee') === h.indexOf('Link task') - 1, `moved left (${h.slice(0, 5)})`)
      await t.cell(`k:${POST1}`, 'status').click()
      t.assert((await t.menuItems()).length > 0, 'built-in cells work wherever they sit')
    },
  },
  {
    id: 'col-3-drag', hash: C,
    async run(t) {
      await t.page.dragAndDrop('[data-col-head="c:hook"]', '[data-col-head="type"]')
      await t.idle(250)
      const h = await heads(t)
      t.eq(h.slice(0, 3), ['Title', 'Hook', 'Type'], 'dragged before Type')
      await t.page.dragAndDrop('[data-col-head="c:words"]', '[data-col-head="title"]')
      await t.idle(200)
      t.eq((await heads(t))[0], 'Title', 'nothing goes before Title (FR-031)')
    },
  },
  {
    id: 'col-3-panel', hash: C,
    async run(t) {
      await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:fields-open')))
      await t.page.waitForSelector('[data-columns-panel]')
      const who = await t.page.locator('[data-panel-col="c:hook"] .fx-col-who').innerText()
      t.assert(/Changed by Samaa/.test(who), `who changed it (FR-004): ${who}`)
      await t.page.locator('[data-panel-col="c:hook"] button[aria-label^="Move Hook up"]').click()
      await t.idle(200)
      const h = await heads(t)
      t.assert(h.indexOf('Hook') < h.indexOf('Assignee'), 'moved up from the panel (keyboard path)')
    },
  },
  // ── US4: hide, show, delete ──────────────────────────────────────────────
  {
    id: 'col-4-hide', hash: C,
    async run(t) {
      t.assert(!(await heads(t)).includes('Pillar'), 'a hidden built-in stays hidden')
      await headMenu(t, 'c:hook')
      await pick(t, 'hide')
      await t.idle(200)
      t.assert(!(await heads(t)).includes('Hook'), 'hidden')
      await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:fields-open')))
      await t.page.locator('[data-panel-col="c:hook"] [data-field-switch]').click()
      await t.idle(250)
      t.assert((await heads(t)).includes('Hook'), 'shown again from Columns')
      t.assert(await t.page.locator('[data-panel-col="title"] [data-field-switch]').isDisabled(), 'Title cannot be hidden')
    },
  },
  {
    id: 'col-4-delete-undo', hash: C,
    async run(t) {
      // Spec 019 (replaces spec 010 FR-040): a built-in column can be deleted from the sheet (the tasks keep their values); Title can't.
      await headMenu(t, 'type')
      t.assert((await t.menuItems()).includes('delete'), 'built-in columns offer Delete (they leave the sheet)')
      await t.page.keyboard.press('Escape')
      await headMenu(t, 'title')
      t.assert(!(await t.menuItems()).includes('delete'), 'Title offers no Delete')
      await t.page.keyboard.press('Escape')
      await headMenu(t, 'c:words')
      await pick(t, 'delete')
      t.assert(/2 rows have a value/.test(await t.page.locator('[data-column-delete]').innerText()), 'the count first')
      await t.page.locator('[data-column-delete] .is-danger').click()
      await t.idle(250)
      t.assert(!(await heads(t)).includes('Words'), 'deleted')
      await t.page.locator('[data-sheet-toast] button').click()
      await t.idle(250)
      t.assert((await heads(t)).includes('Words'), 'Undo brings it back (SC-007)')
      t.eq(await valueOf(t, 'words', POST1), '184', 'with its values')
    },
  },
  // ── US5: settings ────────────────────────────────────────────────────────
  {
    id: 'col-5-kind', hash: C,
    async run(t) {
      await headMenu(t, 'c:hook')
      await pick(t, 'edit')
      await t.page.locator('[data-column-editor] [data-kind="number"]').click()
      t.assert(/2 of 2 values won't fit Number/.test(await t.page.locator('[data-kind-review]').innerText()), 'the review before the change')
      await t.page.locator('[data-column-editor] button[type="submit"]').click()
      await t.idle(250)
      t.eq((await cols(t)).records.find(r => r.key === 'c:hook').kind, 'number', 'kind changed')
      t.eq(Object.keys((await cols(t)).values.hook ?? {}).length, 0, 'values that did not fit were cleared')
    },
  },
  {
    id: 'col-5-option-in-use', hash: C,
    async run(t) {
      await headMenu(t, 'c:platform')
      await pick(t, 'edit')
      await t.page.locator('[data-column-editor] [data-remove-option="LinkedIn"]').click()
      t.assert(/2 rows use “LinkedIn”/.test(await t.page.locator('[data-column-editor]').innerText()), 'asks what the rows using it get')
      await t.page.locator('[data-column-editor] button[type="submit"]').click()
      t.assert(/Choose what the rows/.test(await t.page.locator('[data-column-editor] .fx-col-err').innerText()), 'not saved until chosen')
      await t.page.locator('[data-column-editor] button', { hasText: 'Use “Instagram”' }).click()
      await t.page.locator('[data-column-editor] button[type="submit"]').click()
      await t.idle(250)
      t.eq(await valueOf(t, 'platform', POST1), 'ig', 'rows moved to Instagram')
    },
  },
  // ── US6: resize ──────────────────────────────────────────────────────────
  {
    id: 'col-6-resize', hash: C,
    async run(t) {
      const box = await t.page.locator('[data-col-resize="c:hook"]').boundingBox()
      await t.page.mouse.move(box.x + 3, box.y + box.height / 2)
      await t.page.mouse.down()
      await t.page.mouse.move(box.x + 83, box.y + box.height / 2, { steps: 4 })
      await t.page.mouse.up()
      await t.idle(200)
      const w = (await cols(t)).records.find(r => r.key === 'c:hook').width
      t.assert(w >= 210 && w <= 230, `wider, saved (${w})`)
      await t.page.locator('[data-col-resize="c:words"]').dblclick()
      await t.idle(200)
      const fit = (await cols(t)).records.find(r => r.key === 'c:words').width
      t.assert(fit >= 60 && fit < 140, `fitted to its content (${fit})`)
    },
  },
  // ── Type: type-ahead with add-if-missing ─────────────────────────────────
  {
    id: 'col-type-ahead', hash: C,
    async run(t) {
      await t.focusCell(`k:${POST1}`, 'type')
      await t.page.keyboard.type('rep')
      await t.page.waitForSelector('[data-sheet-combo]')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await t.task(POST1)).content_type_label, 'Report', 'typed, picked')
      await t.focusCell(`k:${POST1}`, 'type')
      await t.page.keyboard.type('Newsletter')
      await t.page.waitForSelector('[data-combo-add]')
      // QA 26 Nov 2026 (QF-02): Enter on a typed name never adds it; the "+ name" row adds when clicked.
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.assert(!(await cols(t)).types.includes('Newsletter'), 'Enter alone adds nothing')
      await t.page.locator('[data-combo-add]').click()
      await t.idle(250)
      t.assert((await cols(t)).types.includes('Newsletter'), 'an admin adds a missing type')
      t.eq((await t.task(POST1)).content_type_label, 'Newsletter', 'and it is set')
    },
  },
  {
    id: 'col-type-user', hash: `${C}&me=hadi`,
    async run(t) {
      await t.focusCell(`k:${POST1}`, 'type')
      await t.page.keyboard.type('Podcast')
      await t.page.waitForSelector('[data-combo-add]')
      t.assert(await t.page.locator('[data-combo-add]').isDisabled(), 'only admins add types')
      t.assert(/Only admins and superusers/.test(await t.page.locator('[data-combo-add]').innerText()), 'and it says so')
    },
  },
  // ── Video sheet ──────────────────────────────────────────────────────────
  {
    id: 'vcol-sets', hash: 'cols=1&me=raneem',
    async run(t) {
      // The redesign has one set ('sheet'): hiding there leaves the older sets' choice alone.
      t.assert((await heads(t)).includes('Hook'), 'Hook shown')
      await headMenu(t, 'c:vhook')
      await pick(t, 'hide')
      await t.idle(200)
      t.assert(!(await heads(t)).includes('Hook'), 'hidden')
      const hook = (await cols(t)).records.find(r => r.key === 'c:vhook')
      t.assert(!hook.shownIn.includes('sheet') && hook.shownIn.includes('full'), 'only in the sheet set (FR-033)')
      t.assert((await t.text('c:c09', 'c:music')).includes('Yes'), 'the checkbox shows on a clip')
      await t.tool('[data-add-column]', 'click')
      await t.page.locator('[data-column-editor] input[type="text"]').first().fill('Caption')
      await t.page.locator('[data-column-editor] button[type="submit"]').click()
      await t.idle(200)
      const rec = (await cols(t)).records.find(r => r.name === 'Caption')
      t.eq([rec.sheet, rec.shownIn.sort()], ['video', ['full', 'sheet']], 'a new Video column shows in Full and the sheet set (FR-034)')
    },
  },
  {
    // UI review: Delete on a team cell no one types into goes on the undo stack (it used to be final).
    id: 'vcol-delete-undo', hash: 'cols=1',
    async run(t) {
      t.eq(await valueOf(t, 'music', 'c09'), '1', 'checked to start with')
      // A click would toggle it: arrive from the cell before.
      await t.focusCell('c:c09', 'length')
      await t.page.keyboard.press('ArrowRight')
      await t.page.keyboard.press('Delete')
      await t.idle(200)
      t.eq(await valueOf(t, 'music', 'c09'), undefined, 'Delete clears it')
      await t.page.keyboard.press('Control+z')
      await t.idle(300)
      t.eq(await valueOf(t, 'music', 'c09'), '1', 'Ctrl+Z puts it back')
    },
  },
  // ── Polish ───────────────────────────────────────────────────────────────
  {
    id: 'cols-kbd', hash: C,
    async run(t) {
      await t.focusCell(`k:${POST1}`, 'c:hook')
      await t.page.keyboard.press('Alt+ArrowDown')
      await t.page.waitForSelector('[data-sheet-menu]')
      t.assert((await t.menuItems()).includes('edit'), 'Alt+↓ opens the column menu')
      await t.page.keyboard.press('Escape')
      // The columns open from the workbook's Fields button (the sheet's own toolbar keeps + Column and + Theme).
      await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:fields-open')))
      await t.page.waitForSelector('[data-columns-panel]')
      t.assert(await t.page.evaluate(() => !!document.activeElement?.closest('[data-columns-panel]')), 'focus moves into the Columns panel')
    },
  },
  {
    id: 'cols-axe', hash: C,
    async run(t) {
      t.eq(await t.axe('[data-content-sheet]'), [], 'sheet with custom columns')
      await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:fields-open')))
      t.eq(await t.axe('[data-columns-panel]'), [], 'Columns panel')
      await t.page.keyboard.press('Escape')
      await t.tool('[data-add-column]', 'click')
      t.eq(await t.axe('[data-sheet-menu]'), [], 'the + Column menu')
      await t.page.click('[data-add-sheet-only]')
      t.eq(await t.axe('[data-column-editor]'), [], 'column editor')
      await t.page.keyboard.press('Escape')
      await t.focusCell(`k:${POST1}`, 'type')
      await t.page.keyboard.type('p')
      await t.page.waitForSelector('[data-sheet-combo]')
      t.eq(await t.axe('[data-sheet-combo]'), [], 'type-ahead')
    },
  },

  // ── US7: paste into custom columns ───────────────────────────────────────
  {
    id: 'col-7-plan-54', hash: C,
    async run(t) {
      await openPlan(t, { notes: false })
      // The two Decision Making rows have no status: give them one, so all 18 go.
      for (const sel of await t.page.locator('[data-plan-problems] select').all()) await sel.selectOption('To Do')
      await t.idle(100)
      t.assert((await planCounts(t)).includes('54 values'), `54 values in the preview: ${await planCounts(t)}`)
      t.eq(await t.page.locator('[data-plan-matched]').innerText(), 'Fills your columns: Hook, Words, Go-live', 'matched by current name (FR-050)')
      await t.page.locator('[data-use-sheet]').check()
      await t.page.locator('[data-plan-add]').click()
      await t.page.waitForSelector('[data-plan-preview]', { state: 'detached' })
      await t.idle(200)
      t.assert((await t.toast()).includes('54 values filled'), await t.toast())
      const titles = await t.page.evaluate(() => window.__sheet.referenceText().split('\n').slice(1).map(l => l.split('\t')[5]))
      const tasks = await t.tasks()
      const v = (await cols(t)).values
      const wrong = titles.map((title, i) => {
        const task = tasks.find(x => x.name === title && x.project_id)
        const got = task && [v.hook?.[task.id], v.words?.[task.id], v.golive?.[task.id]]
        const want = [`Hook ${i + 1}`, String(101 + i), `2026-12-${String(i + 1).padStart(2, '0')}`]
        return JSON.stringify(got) === JSON.stringify(want) ? null : `${title}: ${JSON.stringify(got)}`
      }).filter(Boolean)
      t.eq(wrong, [], 'all 18 pieces got their three values (SC-006)')
    },
  },
  {
    id: 'col-7-fill-empty', hash: C,
    async run(t) {
      await openPlan(t, { notes: false })
      await t.page.locator('[data-plan-add]').click()
      await t.page.waitForSelector('[data-plan-preview]', { state: 'detached' })
      await t.idle(200)
      t.eq(await valueOf(t, 'hook', POST1), 'AI is a strategy question, not a tooling one', 'a matched piece keeps the value it had')
      t.eq(await valueOf(t, 'golive', POST2), '2026-12-04', 'and gets the ones it lacked')
      // Pasting again: every piece is in the sheet now, and its cells are full.
      await openPlan(t, { notes: false })
      t.assert((await t.page.locator('[data-plan-filling]').count()) > 0, 'pieces already in the sheet are offered to fill their empty cells')
    },
  },
  {
    id: 'col-7-bad', hash: C,
    async run(t) {
      await openPlan(t, { bad: true })
      const bad = await t.page.locator('[data-plan-bad-values]').innerText()
      t.assert(bad.includes('AI Pillar Article') && bad.includes('Words: Not a number: “many”'), `listed with its column (FR-051): ${bad}`)
      await t.page.locator('[data-plan-add]').click()
      await t.page.waitForSelector('[data-plan-preview]', { state: 'detached' })
      await t.idle(200)
      const task = (await t.tasks()).find(x => x.name === 'AI Pillar Article')
      t.eq([await valueOf(t, 'words', task.id), await valueOf(t, 'hook', task.id)], [undefined, 'Hook 1'], 'never stored; the row’s other values are')
    },
  },
  {
    id: 'col-7-not-imported', hash: C,
    async run(t) {
      await openPlan(t, { notes: true })
      t.eq(await t.page.locator('[data-not-imported] li span').allInnerTexts(), ['Notes'], 'Notes is not imported (FR-052)')
      await t.page.locator('[data-add-as-column="Notes"]').click()
      await t.page.waitForSelector('[data-not-imported]', { state: 'detached' })
      const add = (await calls(t, 'col.add'))[0]
      t.eq([add[0], add[1].name, add[1].kind], ['content', 'Notes', 'text'], 'added as a Text column')
      t.assert((await t.page.locator('[data-plan-matched]').innerText()).includes('Notes'), 'and the paste now fills it')
      await t.page.locator('[data-plan-add]').click()
      await t.page.waitForSelector('[data-plan-preview]', { state: 'detached' })
      await t.idle(200)
      const notes = (await cols(t)).records.find(r => r.sheet === 'content' && r.name === 'Notes')
      const task = (await t.tasks()).find(x => x.name === 'AI Pillar Article')
      t.eq(await valueOf(t, notes.id, task.id), 'Note 1', 'filled')
    },
  },
  {
    id: 'vcol-7-clips', hash: 'cols=1',
    async run(t) {
      const before = await t.tasks()
      const had = before.find(x => x.clip?.file_name?.startsWith('05_'))
      await openClips(t, { existing: had.clip.file_name })
      t.eq((await t.page.locator('[data-paste-counts]').innerText()).trim(), '3 new · 1 already in the sheet · 0 without a clip file name · 8 values', 'the heading row is not a clip')
      t.eq(await t.page.locator('[data-paste-matched]').innerText(), 'Fills your columns: Hook, Music cleared', 'matched by current name')
      const titles = await t.page.locator('[data-paste-new] tbody td:nth-child(2)').allInnerTexts()
      t.eq(titles, ['Pasted clip 1', 'Pasted clip 2', 'Pasted clip 3'], 'the hook is not taken for the title')
      await t.page.locator('[data-add]').click()
      await t.page.waitForSelector('[data-paste-preview]', { state: 'detached' })
      await t.idle(200)
      t.assert((await t.toast()).includes('3 clips added · 8 values filled'), await t.toast())
      const added = (await t.tasks()).filter(x => /^Pasted clip/.test(x.name))
      const v = (await cols(t)).values
      t.eq(added.map(x => [x.name, v.vhook?.[x.id], v.music?.[x.id]]).sort(), [1, 2, 3].map(i => [`Pasted clip ${i}`, `Clip hook ${i}`, '1']), 'each clip got its values')
      t.eq([v.vhook?.[had.id], v.music?.[had.id]], ['Hook for an existing clip', '1'], 'a clip already there gets its empty cells filled')
    },
  },
  {
    id: 'vcol-7-bad-notes', hash: 'cols=1',
    async run(t) {
      await openClips(t, { bad: true })
      const bad = await t.page.locator('[data-paste-bad-values]').innerText()
      t.assert(bad.includes('Pasted clip 2') && bad.includes('Music cleared: Use yes or no: “maybe”'), bad)
      await t.page.locator('[data-add-as-column="Notes"]').click()
      await t.page.waitForSelector('[data-not-imported]', { state: 'detached' })
      const add = (await calls(t, 'col.add'))[0]
      t.eq([add[0], add[1].name, add[1].kind], ['video', 'Notes', 'text'], 'Notes added as a Text column')
      await t.page.locator('[data-add]').click()
      await t.page.waitForSelector('[data-paste-preview]', { state: 'detached' })
      await t.idle(200)
      const c2 = (await t.tasks()).find(x => x.name === 'Pasted clip 2')
      const notes = (await cols(t)).records.find(r => r.sheet === 'video' && r.name === 'Notes')
      t.eq([await valueOf(t, 'music', c2.id), await valueOf(t, 'vhook', c2.id), await valueOf(t, notes.id, c2.id)], [undefined, 'Clip hook 2', 'note 2'], 'the bad value is left empty, the rest filled')
    },
  },
  {
    id: 'col-7-axe', hash: C,
    async run(t) {
      await openPlan(t, { bad: true, notes: true })
      t.eq(await t.axe('[data-plan-preview]'), [], 'Paste plan with Not imported and bad values')
    },
  },
  {
    id: 'cols-span-scroll', hash: C,
    async run(t) {
      // Scrolled sideways, a theme row's name stays in view (it spans the row).
      await t.page.locator('.fx-sheet-scroll').evaluate(e => { e.scrollLeft = e.scrollWidth })
      await t.idle(150)
      const [name, scroll] = await t.page.evaluate(() => [
        document.querySelector('.fx-content-theme-name').getBoundingClientRect().toJSON(),
        document.querySelector('.fx-sheet-scroll').getBoundingClientRect().toJSON(),
      ])
      t.assert(scroll.width < (await t.page.locator('.fx-sheet-scroll').evaluate(e => e.scrollWidth)), 'the grid is wider than its box')
      t.assert(name.left >= scroll.left && name.right <= scroll.left + 400, `the theme name stays at the start (${Math.round(name.left - scroll.left)}px)`)
    },
  },
]
