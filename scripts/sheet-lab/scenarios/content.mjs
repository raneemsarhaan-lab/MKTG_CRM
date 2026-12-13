// The Content sheet (spec 009): one or more scenarios per acceptance scenario,
// plus keyboard, Arabic, phone width, axe and the 20-row check.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const h = await import(path.join(path.dirname(fileURLToPath(import.meta.url)), '../out/pure.mjs'))

const C = 'view=content'
const P2 = '3be798dc-ba7a-4742-a1df-d48722c2b039'
const SUEZ = '76fd7193-0db7-4564-946d-1fcf2bc72e13'
const POST1 = 'f51f43c9-069d-46af-95c0-04cba2f72efa'
// Sheet look (25 Nov 2026): the desktop summary line is gone. The counts it gave are worked out from the sheet's
// pieces as the sheet does (summariseContent); on a phone, Published, Missing link and Archived show as chip counts.
const tally = async t => {
  const { tasks, themes } = await t.page.evaluate(() => ({ tasks: window.__sheet.tasks, themes: window.__sheet.themes }))
  return h.summariseContent(themes.flatMap(th => h.piecesOf(tasks, th.id)))
}
const chip = (t, name) => t.page.locator(`[data-chip-${name}] .fx-pc-chip-n`).allInnerTexts().then(n => n.join('').trim())
const themeTip = t => t.page.getAttribute('[data-cell="t:th-strategy|title"] .fx-content-theme', 'title').then(x => x ?? '')
const stageText = async (t, key) => (await t.page.locator(`[data-cell="${key}|status"] .fx-sheet-ellipsis`).first().innerText()).trim()

async function pastePlan(t, kind = 'html') {
  // The toolbar keeps + Column and + Theme only; Paste plan is a command of the workbook's Data menu.
  await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:rows-command', { detail: 'pastePlan' })))
  await t.page.waitForSelector('[data-plan-preview] textarea')
  await t.page.locator('[data-plan-preview] textarea').focus()
  if (kind === 'html') {
    const html = await t.page.evaluate(() => window.__sheet.referenceHtml())
    await t.paste({ html, text: 'x\ty' })
  } else {
    const text = await t.page.evaluate(() => window.__sheet.referenceText())
    await t.page.locator('[data-plan-preview] textarea').fill(text)
  }
  await t.page.waitForSelector('[data-plan-counts]')
}
const counts = t => t.page.locator('[data-plan-counts]').innerText().then(s => s.trim())
async function addPlan(t) {
  await t.page.locator('[data-plan-add]').click()
  await t.page.waitForSelector('[data-plan-preview]', { state: 'detached' })
  await t.idle(150)
}

export const content = [
  // ── bulk editing (design/content-sheet-bulk-bar.html) ──
  {
    id: 'cbulk', hash: C,
    async run(t) {
      const bar = () => t.page.locator('[data-bulk-bar]').count()
      await t.page.locator(`[data-cell="k:${POST1}|title"]`).click()
      t.eq(await bar(), 0, 'one piece: no bar')
      await t.page.locator('[data-cell="k:v1|title"]').click({ modifiers: ['Shift'] })
      await t.idle(150)
      t.eq((await t.page.locator('[data-bulk-count]').innerText()).trim(), '2 pieces selected', 'two pieces (the pillar row between is not counted)')
      t.eq(await t.page.$$eval('[data-bulk-bar] [data-bulk]', bs => bs.map(b => b.dataset.bulk)), ['stage', 'assignee', 'type', 'pillar', 'due'], 'Stage, Assignee, Type, Pillar, Date')
      await t.page.locator('[data-bulk="stage"]').click()
      const st = async id => (await t.page.locator(`[data-bulk-stage="${id}"]`).innerText()).replace(/\s+/g, ' ').trim()
      t.eq([await st('todo'), await st('d-prog'), await st('r-design')], ['Planned To Do', 'Initial Design D-In Progress', 'Ready for Design'], "the Content sheet's stage names; no hint when it's the same")
      await t.page.mouse.click(4, 4)
      // Type → Article, then Undo.
      const types = () => Promise.all([POST1, 'v1'].map(async id => (await t.task(id)).content_type_label))
      const was = await types()
      await t.page.locator('[data-bulk="type"]').click()
      await t.page.locator('[data-bulk-bar] [role="menuitem"]', { hasText: 'Article' }).click()
      await t.idle(250)
      t.eq(await types(), ['Article', 'Article'], 'Type → Article for both')
      t.assert((await t.page.locator('[data-sheet-toast]').innerText()).includes('2 pieces changed'), 'the message says so')
      await t.page.locator('[data-sheet-toast] button').click()
      await t.idle(300)
      t.eq(await types(), was, 'Undo puts each one back')
      // Pillar: one theme, so its pillars and "No pillar".
      await t.page.locator('[data-bulk="pillar"]').click()
      t.eq(await t.page.$$eval('[data-bulk-bar] [role="menuitem"]', is => is.map(i => i.textContent.trim())), ['AI', 'No pillar'], "the theme's pillars")
      await t.page.locator('[data-bulk-bar] [role="menuitem"]', { hasText: 'AI' }).click()
      await t.idle(300)
      t.eq(await Promise.all([POST1, 'v1'].map(async id => (await t.task(id)).pillar_id)), ['pl-ai', 'pl-ai'], 'Pillar → AI for both')
      // Archive and Delete.
      await t.page.locator('[data-cell="k:v1|title"]').click({ modifiers: ['Shift'] })
      await t.idle(150)
      if (!(await bar())) {
        await t.page.locator(`[data-cell="k:${POST1}|title"]`).click()
        await t.page.locator('[data-cell="k:v1|title"]').click({ modifiers: ['Shift'] })
        await t.idle(150)
      }
      // Delete asks first; Cancel leaves both pieces as they are.
      await t.page.locator('[data-bulk-remove]').click()
      t.assert((await t.page.locator('[data-bulk-confirm]').innerText()).includes('Delete 2 tasks'), 'Delete asks first')
      await t.page.locator('[data-bulk-bar] button', { hasText: 'Cancel' }).click()
      t.eq(await t.page.locator('[data-bulk-confirm]').count(), 0, 'Cancel closes the question')
      // Archive acts at once, and its message offers Undo.
      await t.page.locator('[data-bulk-archive]').click()
      await t.idle(300)
      t.eq(await Promise.all([POST1, 'v1'].map(async id => !!(await t.task(id)).dropped_at)), [true, true], 'Archive archives both')
      await t.page.locator('[data-sheet-toast] button').click()
      await t.idle(300)
      t.eq(await Promise.all([POST1, 'v1'].map(async id => !!(await t.task(id)).dropped_at)), [false, false], 'Undo restores them')
    },
  },
  // ── US1 ──
  {
    id: 'cus1-1', hash: C,
    async run(t) {
      const rows = await t.rows()
      t.eq(rows.slice(0, 2), ['t:th-strategy', 'p:pl-ai'], 'theme, then its pillar')
      const line = (await t.text('t:th-strategy', 'title')).replace(/\s+/g, ' ').trim()
      // Google look (2 Dec 2026): the fold is the − / + box in the row-number gutter, not a ▾ in the cell.
      t.eq(line, 'Strategy · 2', 'the theme row is simple: name and pieces')
      t.eq((await t.page.locator('[data-cell="t:th-strategy|rowNo"] [data-theme-fold]').innerText()).trim(), '−', 'its − box folds it')
      const tip = await themeTip(t)
      for (const s of ['Samaa', '2 per week', 'this week 1 of 2', 'C-Level of large companies', 'Strategy Heads', 'Top Management']) t.assert(tip.includes(s), `its tooltip has ${s}: ${tip}`)
      t.assert((await t.text('p:pl-ai', 'title')).includes('AI'), 'pillar row')
      t.eq(rows.indexOf(`k:${POST1}`) < rows.indexOf('k:v1'), true, 'pillar pieces, then pieces without a pillar')
      t.eq(rows.at(-1), 'a:th-strategy', '+ Piece ends the theme')
    },
  },
  {
    id: 'cus1-2', hash: C,
    async run(t) {
      const heads = await t.page.$$eval('[role="columnheader"]:not([data-tail-head])', hs => hs.slice(1).map(h => h.textContent || h.getAttribute('aria-label')))
      t.eq(heads, ['Title', 'Type', 'Status', 'Link task', 'Assignee', 'Working Doc', 'Design Link', 'Task', 'LinkedIn Link', 'Published Link', 'Pillar', 'Publishing date', 'Archive or restore'], 'piece columns')
      t.eq(await t.page.getAttribute('[data-cell="t:th-strategy|title"]', 'class').then(c => c.includes('is-span')), true, 'the theme row spans the columns')
    },
  },
  {
    id: 'cus1-3', hash: C,
    async run(t) {
      const x = () => t.page.$eval(`[data-cell="k:${POST1}|title"]`, e => Math.round(e.getBoundingClientRect().left))
      const before = await x()
      await t.page.locator('.fx-sheet-scroll').evaluate(e => { e.scrollLeft = 600 })
      t.eq(await x(), before, 'the title column stays in place')
      t.eq(await t.page.$eval('[role="columnheader"].is-title', e => getComputedStyle(e.parentElement).position), 'sticky', 'the header row is frozen')
    },
  },
  {
    id: 'cus1-4', hash: C,
    viewport: { width: 390, height: 844 },
    storage: { 'momentum.sheet.phoneView': 'cards' },
    async run(t) {
      t.eq(await tally(t), { pieces: 2, published: 1, design: 1, noLink: 1, archived: 0 }, 'the sheet\'s counts')
      t.eq([await chip(t, 'published'), await chip(t, 'missing'), await chip(t, 'archived')], ['1', '1', ''], 'a phone\'s chips: 1 published, 1 missing its link, none archived')
    },
  },
  {
    id: 'cus1-5', hash: C,
    async run(t) {
      await t.page.locator('[data-cell="t:th-strategy|rowNo"] [data-theme-fold]').click()
      t.eq(await t.rows(), ['t:th-strategy'], 'collapsed')
      t.assert((await t.text('t:th-strategy', 'title')).replace(/\s+/g, ' ').includes('Strategy · 2'), 'says how many')
      await t.focusCell('t:th-strategy', 'rowNo')
      await t.page.keyboard.press('Escape')
      await t.page.keyboard.press('Space')
      t.assert((await t.rows()).length > 3, 'Space expands it')
    },
  },
  // ── US2 ──
  {
    id: 'cus2-1', hash: C,
    async run(t) {
      await pastePlan(t, 'html')
      t.eq(await counts(t), '11 new · 7 matched by Task Link · 0 already in the sheet · 0 with problems', 'merged cells read (SC-001)')
      const themes = await t.page.locator('[data-plan-themes]').innerText()
      t.assert(themes.includes('Strategy · existing') && themes.includes('Newsjacking · new'), themes)
      const pillars = await t.page.locator('[data-plan-pillars]').innerText()
      t.assert(pillars.includes('Strategy · AI · existing') && pillars.includes('Strategy · Decision Making · new'), pillars)
    },
  },
  {
    id: 'cus2-2', hash: C,
    async run(t) {
      await pastePlan(t, 'html')
      await addPlan(t)
      const call = (await t.lab()).calls.find(c => c.fn === 'addPlan')
      t.eq(call.args[0].length, 18, 'all 18 rows sent')
      t.assert(call.args[0].every(r => !r.published || /^https?:/.test(r.published)) && call.args[0].every(r => !r.post || /^https?:/.test(r.post)), 'no non-link sent as a link (SC-005)')
      const tasks = await t.tasks()
      t.eq(tasks.filter(x => x.project_id === 'th-newsjacking').length, 10, 'Newsjacking pieces')
      t.eq(tasks.find(x => x.id === SUEZ).project_id, 'th-newsjacking', 'a matched task joins its theme')
      t.assert((await t.rows()).includes('t:th-newsjacking'), 'the new theme shows')
      t.assert((await t.toast()).includes('11 added · 7 updated'), await t.toast())
      await pastePlan(t, 'html')
      t.eq(await counts(t), '0 new · 7 matched by Task Link · 11 already in the sheet · 0 with problems', 'a second paste adds nothing new (FR-035)')
    },
  },
  {
    id: 'cus2-3', hash: C,
    async run(t) {
      await pastePlan(t, 'html')
      const warn = await t.page.locator('[data-plan-warnings]').innerText()
      t.assert(warn.includes('FIFA World Cup Movement Report') && warn.includes('Link error'), 'Link error listed')
      t.assert(warn.includes('Federal Reserve Decision Report'), 'the post title listed')
      await t.page.locator('[data-plan-warnings] tr', { hasText: 'FIFA' }).getByLabel('Published').fill('https://www.forefront.consulting/pdf/fifa.pdf')
      await addPlan(t)
      const row = (await t.lab()).calls.find(c => c.fn === 'addPlan').args[0].find(r => r.title.startsWith('FIFA'))
      t.eq(row.published, 'https://www.forefront.consulting/pdf/fifa.pdf', 'fixed in place')
    },
  },
  {
    id: 'cus2-4', hash: C,
    async run(t) {
      await pastePlan(t, 'html')
      await t.page.locator('[data-use-sheet]').check()
      await addPlan(t)
      t.eq((await t.task(SUEZ)).status, 'd-check', 'Final Design → D-Check')
      t.eq((await t.lab()).calls.find(c => c.fn === 'addPlan').args[1], { useSheetTitleStatus: true }, 'the choice is sent')
      t.assert((await t.tasks()).some(x => x.name === 'iPhone 18 Report' && x.dropped_at), 'Archived pieces are archived')
    },
  },
  {
    id: 'cus2-5', hash: C,
    async run(t) {
      await pastePlan(t, 'text')
      t.eq(await counts(t), '11 new · 7 matched by Task Link · 0 already in the sheet · 0 with problems', 'plain text with blanks under merged cells')
    },
  },
  {
    id: 'cus2-6', hash: `${C}&me=samaa`,
    async run(t) {
      await pastePlan(t, 'html')
      t.eq(await counts(t), '4 new · 4 matched by Task Link · 0 already in the sheet · 10 with problems', 'a user adds to her own theme only')
      t.assert((await t.page.locator('[data-plan-problems]').innerText()).includes('Only an admin can add the new theme Newsjacking'), 'says why')
    },
  },
  // ── US3 ──
  {
    id: 'cus3-1', hash: C,
    async run(t) {
      t.eq(await stageText(t, 'k:v1'), 'Initial Design', 'content name')
      await t.cell('k:v1', 'status').hover()
      t.eq((await t.page.locator('[data-cell="k:v1|status"] .fx-sheet-tip').innerText()).trim(), 'Initial Design · D-In Progress', 'real name on hover')
    },
  },
  ...['raneem', 'samaa', 'noran', 'omar'].map(me => ({
    id: `cus3-2-${me}`, hash: `${C}&me=${me}`,
    async run(t) {
      const member = h.CONTENT_MEMBERS.find(m => m.id === me)
      for (const id of [POST1, 'v1']) {
        const task = (await t.tasks()).find(x => x.id === id)
        await t.cell(`k:${id}`, 'status').click()
        await t.idle(60)
        const got = (await t.menuOpen()) ? await t.menuItems() : []
        await t.page.keyboard.press('Escape')
        t.eq([...got].sort(), [...h.allowedStages(task, member)].sort(), `${me} on ${id}: exactly the board's moves`)
      }
    },
  })),
  {
    id: 'cus3-3', hash: `${C}&me=omar`,
    async run(t) {
      await t.cell('k:v1', 'status').click()
      await t.page.locator('[data-menu-item="d-check"]').click()
      await t.idle(200)
      t.eq((await t.task('v1')).status, 'd-check', 'moved')
      t.eq(await stageText(t, 'k:v1'), 'Final Design', 'shown in content words')
      t.eq((await t.lab()).celebrations.length, 1, 'own stage, forward: celebration')
    },
  },
  {
    id: 'cus3-4', hash: C,
    async run(t) {
      await pastePlan(t, 'html'); await addPlan(t)
      await t.cell(`k:${P2}`, 'status').click()
      await t.page.locator('[data-menu-item="publish"]').click()
      await t.page.waitForSelector('[data-sheet-pop] input')
      t.assert((await t.page.locator('[data-sheet-pop]').innerText()).includes('Published! Paste the published link'), 'asks for the published link')
      await t.page.locator('[data-sheet-pop] input').fill('https://www.forefront.consulting/p2')
      await t.page.keyboard.press('Enter')
      await t.page.waitForFunction(() => /LinkedIn link/.test(document.querySelector('[data-sheet-pop]')?.textContent ?? ''))
      await t.page.locator('[data-sheet-pop] input').fill('https://www.linkedin.com/posts/p2')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      const task = await t.task(P2)
      t.eq([task.published_url, task.post_url], ['https://www.forefront.consulting/p2', 'https://www.linkedin.com/posts/p2'], 'both links, for a Post')
    },
  },
  // ── US4 ──
  {
    id: 'cus4-1', hash: C,
    async run(t) {
      await t.cell(`k:${POST1}`, 'doc').click()
      await t.page.locator('[data-sheet-pop] input').fill('https://docs.google.com/document/d/abc')
      await t.page.keyboard.press('Enter')
      await t.idle(150)
      t.eq((await t.text(`k:${POST1}`, 'doc')).trim(), 'Google Docs', 'saved and shown as the site')
      t.eq(await t.page.$eval(`[data-cell="k:${POST1}|doc"] a`, a => a.target), '_blank', 'opens in a new tab')
      t.eq((await t.task(POST1)).attachments.filter(a => a.link_role === 'working_doc').length, 1, 'a working-doc link attachment (FR-041)')
    },
  },
  {
    id: 'cus4-2', hash: C,
    async run(t) {
      await t.focusCell(`k:${POST1}`, 'post')
      await t.page.keyboard.press('Escape')
      await t.paste({ text: 'Link error' })
      t.assert((await t.text(`k:${POST1}`, 'post')).includes('Not a link'), 'refused with a note')
      t.eq((await t.lab()).calls.filter(c => c.fn === 'updatePiece').length, 0, 'nothing saved (SC-005)')
      await t.cell(`k:${POST1}`, 'post').click()
      await t.page.locator('[data-sheet-pop] input').fill('not a link')
      await t.page.keyboard.press('Enter')
      t.assert((await t.page.locator('[data-sheet-pop]').innerText()).includes("That isn't a web address."), 'the prompt refuses it too')
    },
  },
  {
    id: 'cus4-3', hash: C,
    async run(t) {
      t.eq((await t.text(`k:${POST1}`, 'published')).trim(), 'Missing link', 'a published piece without a published link')
      await t.cell(`k:${POST1}`, 'published').click()
      await t.page.locator('[data-sheet-pop] input').fill('https://www.forefront.consulting/post1')
      await t.page.keyboard.press('Enter')
      await t.idle(150)
      t.eq((await t.text(`k:${POST1}`, 'published')).trim(), 'forefront.consulting', 'fixed')
      t.eq((await tally(t)).noLink, 0, 'no longer counted as missing its link')
    },
  },
  {
    id: 'cus4-4', hash: C,
    async run(t) {
      await t.cell(`k:${POST1}`, 'design').click()
      await t.page.locator('[data-sheet-pop] input').fill('https://claude.ai/design/p/x')
      await t.page.keyboard.press('Enter'); await t.idle(150)
      // With a link in it, a click opens the link; Enter edits.
      await t.cell(`k:${POST1}`, 'design').focus()
      await t.page.keyboard.press('Enter')
      await t.page.locator('[data-sheet-pop] input').fill('')
      await t.page.keyboard.press('Enter'); await t.idle(150)
      t.eq((await t.text(`k:${POST1}`, 'design')).trim(), '+ link', 'removed')
    },
  },
  // ── US5 ──
  {
    id: 'cus5-1', hash: C,
    async run(t) {
      await t.cell('k:v1', 'status').click()
      await t.page.locator('[data-menu-item="publish"]').click()
      await t.idle(200)
      await t.page.keyboard.press('Escape')
      t.assert((await themeTip(t)).includes('this week 2 of 2'), 'cadence met')
    },
  },
  {
    id: 'cus5-2', hash: C,
    async run(t) {
      await t.focusCell('t:th-strategy', 'rowNo')
      await t.page.keyboard.press('Escape')
      await t.page.keyboard.press('Enter')
      await t.page.locator('[data-menu-item="edit"]').click()
      const ed = t.page.locator('[data-theme-editor]')
      await ed.locator('input[type="number"]').fill('3')
      await ed.getByLabel('2nd Line Management').check()
      await ed.getByRole('button', { name: 'Save' }).click()
      await t.idle(150)
      const call = (await t.lab()).calls.find(c => c.fn === 'saveTheme')
      t.eq(call.args[1].frequency_count, 3, 'frequency saved')
      t.eq(call.args[1].audience, ['c-level', 'strategy-heads', 'top-management', 'second-line'], 'audience, in list order')
      t.assert((await themeTip(t)).includes('3 per week'), 'shown')
    },
  },
  {
    id: 'cus5-3', hash: `${C}&me=noran`,
    async run(t) {
      await t.cell('t:th-strategy', 'title').click()
      const items = await t.menuItems()
      t.assert(!items.includes('edit') && !items.includes('pillar'), `no editing for a non-owner: ${items}`)
    },
  },
  // ── US6 ──
  {
    id: 'cus6-1', hash: C,
    async run(t) {
      t.eq(await t.page.getAttribute('[data-row="k:v1"]', 'aria-expanded'), 'false', 'a video piece can expand')
      await t.page.locator('[data-cell="k:v1|title"] .fx-sheet-caret').click()
      const rows = await t.rows()
      t.assert(rows.includes('q:c01') && rows.includes('q:c07'), 'its clips show')
      t.eq(await stageText(t, 'q:c07'), 'Editing', 'clips keep video names')
    },
  },
  {
    id: 'cus6-2', hash: C,
    async run(t) {
      await t.cell('k:v1', 'rowNo').click()
      await t.page.locator('[data-menu-item="video"]').click()
      t.eq((await t.lab()).opened, [{ id: 'v1', opts: { videoSheet: true } }], 'Open in video sheet')
    },
  },
  {
    id: 'cus6-3', hash: C,
    async run(t) {
      await t.page.locator('[data-cell="k:v1|title"] .fx-sheet-caret').click()
      t.eq((await tally(t)).pieces, 2, 'clips are not pieces')
    },
  },
  // ── US7 ──
  {
    id: 'cus7-1', hash: `${C}&me=samaa`,
    async run(t) {
      await t.cell('a:th-strategy', 'title').click()
      await t.page.keyboard.type('Strategy in 90 seconds')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await t.lab()).calls.filter(c => c.fn === 'addPiece').map(c => c.args), [['th-strategy', { title: 'Strategy in 90 seconds', pillarId: null }]], 'added')
      const added = (await t.tasks()).find(x => x.name === 'Strategy in 90 seconds')
      t.eq([added.task_owner_id, added.status, added.project_id], ['samaa', 'todo', 'th-strategy'], 'owned by her, Planned, in the theme')
    },
  },
  {
    id: 'cus7-owner', hash: `${C}&me=raneem`,
    async run(t) {
      // An admin adding to Samaa's theme: Samaa owns it, nobody is assigned.
      await t.cell('a:th-strategy', 'title').click()
      await t.page.keyboard.type('Board brief')
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      const added = (await t.tasks()).find(x => x.name === 'Board brief')
      t.eq([added.task_owner_id, added.assignee_id], ['samaa', null], "the theme's owner owns new pieces")
    },
  },
  {
    id: 'cus-columns', hash: C,
    async run(t) {
      // Task Link: every piece links to its task; activating it opens the task.
      // Spec 026: a linked row's Task cell is the task's name as a link, with its Space and stage.
      t.eq((await t.text(`k:${POST1}`, 'task')).includes('↗ '), true, 'the Task cell names the task')
      t.eq(await t.page.getAttribute(`[data-cell="k:${POST1}|task"] a`, 'href'), `/board?task=${POST1}`, 'a link to the task')
      await t.cell(`k:${POST1}`, 'task').click()
      await t.idle(100)
      t.eq((await t.lab()).opened.map(o => o.id), [POST1], 'opens the task')
      // Type: a filled pill, one colour per type.
      const bg = key => t.page.$eval(`[data-cell="${key}|type"] .fx-content-type`, e => getComputedStyle(e).backgroundColor)
      t.eq((await t.text(`k:${POST1}`, 'type')).trim(), 'Post', 'type text')
      t.assert((await bg(`k:${POST1}`)) !== (await bg('k:v1')), 'Post and Video have different colours')
      t.eq(await t.page.$$eval('[role="columnheader"]', hs => hs.some(h => h.textContent === 'Owner')), false, 'no Owner column')
    },
  },
  {
    id: 'cus7-2', hash: `${C}&me=noran`,
    async run(t) {
      await t.cell('a:th-strategy', 'title').click()
      await t.idle(100)
      t.eq((await t.rows()).filter(r => r.startsWith('d:')).length, 0, 'no draft')
      t.assert((await t.toast()).includes("You can't add pieces to this theme."), 'says why (SC-009)')
    },
  },
  {
    id: 'cus7-3', hash: C,
    async run(t) {
      await t.cell(`k:${POST1}`, 'archive').click()
      await t.page.locator('[data-archive-confirm]').getByRole('button', { name: 'Archive' }).click()
      await t.idle(200)
      t.assert(await t.page.locator(`[data-row="k:${POST1}"].is-dropped`).count() === 1, 'greyed')
      t.eq((await tally(t)).archived, 1, 'counted as archived')
      await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:rows-command', { detail: 'archived' })))
      t.assert(!(await t.rows()).includes(`k:${POST1}`), 'Show archived off hides it')
      await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:rows-command', { detail: 'archived' })))
      await t.cell(`k:${POST1}`, 'archive').click()
      await t.idle(200)
      t.eq((await t.task(POST1)).dropped_at, null, 'restored')
    },
  },
  {
    id: 'cus7-4', hash: C,
    async run(t) {
      await t.focusCell('k:v1', 'date')
      await t.page.keyboard.press('Escape')
      await t.page.keyboard.press('Enter')
      await t.page.locator('[data-cell="k:v1|date"] input').fill('20/11/2026')
      await t.page.keyboard.press('Enter')
      await t.idle(150)
      // The Date column is the publishing date (its due date is worked out on the server).
      t.eq((await t.task('v1')).publish_date, '2026-11-20', 'publishing date')
      // Sheet look (user, 25 Nov 2026): dates in full, "Nov 20, 2026".
      t.assert((await t.text('k:v1', 'date')).includes('Nov 20, 2026'), 'shown in full')
      await t.cell('k:v1', 'pillar').click()
      await t.page.locator('[data-menu-item="pl-ai"]').click()
      await t.idle(150)
      t.eq((await t.task('v1')).pillar_id, 'pl-ai', 'pillar set')
    },
  },
  // ── cross-cutting ──
  {
    id: 'content-kbd', hash: `${C}&me=omar`,
    async run(t) {
      for (let i = 0; i < 14 && !(await t.active())?.includes('|'); i++) await t.page.keyboard.press('Tab')
      t.assert((await t.active())?.includes('|'), 'Tab reaches the grid')
      await t.page.keyboard.press('Control+Home')
      for (let i = 0; i < 3; i++) await t.page.keyboard.press('ArrowDown')
      t.eq(await t.active(), 'k:v1|rowNo', 'down to the video')
      for (let i = 0; i < 3; i++) await t.page.keyboard.press('ArrowRight')
      t.eq(await t.active(), 'k:v1|status', 'across to its status')
      await t.page.keyboard.press('Enter')
      await t.page.waitForFunction(() => document.activeElement?.matches('[data-sheet-menu] [role="menuitem"]'))
      await t.page.keyboard.press('Enter')
      await t.idle(200)
      t.eq((await t.task('v1')).status, 'd-check', 'moved by keyboard')
    },
  },
  {
    id: 'content-rtl', hash: `${C}&locale=ar`,
    async run(t) {
      t.eq(await t.page.$eval('[data-sheet-grid]', g => getComputedStyle(g).direction), 'rtl', 'right to left')
      t.eq(await stageText(t, 'k:v1'), 'تصميم أولي', 'Arabic content name')
      t.assert(/\d/.test(await t.text('t:th-strategy', 'title')), 'Western digits')
    },
  },
  {
    id: 'content-phone-cards', hash: C, viewport: { width: 390, height: 844 },
    async run(t) {
      t.assert(await t.page.locator('[data-content-cards] .fx-pc-card').count() > 0, 'pieces show as cards')
      const m = await t.page.evaluate(() => ({ page: document.scrollingElement.scrollWidth, vw: innerWidth }))
      t.assert(m.page <= m.vw, JSON.stringify(m))
      await t.page.locator('[data-content-cards] .fx-pc-card-main').first().click()
      await t.page.waitForSelector('[data-card-drawer]')
      for (const f of ['status', 'assignee', 'type', 'date', 'doc', 'design', 'published']) {
        t.eq(await t.page.locator(`[data-card-drawer] [data-field="${f}"]`).count(), 1, `the drawer has ${f}`)
      }
      await t.page.locator('[data-drawer-close]').click()
      await t.page.waitForTimeout(100)
      t.eq(await t.page.locator('[data-card-drawer]').count(), 0, 'Done closes the drawer')
    },
  },
  {
    id: 'content-phone', hash: C, viewport: { width: 390, height: 844 },
    storage: { 'momentum.sheet.phoneView': 'grid' },
    async run(t) {
      const m = await t.page.evaluate(() => ({ page: document.scrollingElement.scrollWidth, vw: innerWidth, grid: document.querySelector('.fx-sheet-scroll').scrollWidth, box: document.querySelector('.fx-sheet-scroll').clientWidth }))
      t.assert(m.page <= m.vw && m.grid > m.box, JSON.stringify(m))
    },
  },
  {
    id: 'content-rows', hash: C,
    async run(t) {
      await t.page.evaluate(() => window.__sheet.setTasks(ts => {
        const base = ts.find(x => x.id === 'f51f43c9-069d-46af-95c0-04cba2f72efa')
        return [...ts, ...Array.from({ length: 30 }, (_, i) => ({ ...base, id: `extra${i}`, name: `Extra piece ${i}`, pillar_id: null }))]
      }))
      await t.idle()
      const n = await t.page.evaluate(() => {
        const box = document.querySelector('.fx-sheet-scroll').getBoundingClientRect()
        const head = document.querySelector('.fx-sheet-tr.is-head').getBoundingClientRect()
        return [...document.querySelectorAll('[data-row]')].filter(r => { const b = r.getBoundingClientRect(); return b.top >= head.bottom - 1 && b.bottom <= box.bottom + 1 }).length
      })
      t.assert(n >= 20, `at least 20 rows at 1366×657 (SC-006): ${n}`)
    },
  },
  {
    id: 'content-axe', hash: C,
    async run(t) {
      t.eq(await t.axe('[data-content-sheet]'), [], 'grid')
      await t.cell('t:th-strategy', 'title').click()
      await t.page.locator('[data-menu-item="edit"]').click()
      t.eq(await t.axe('[data-sheet-pop]'), [], 'theme editor')
      await t.page.keyboard.press('Escape')
      await pastePlan(t, 'html')
      t.eq(await t.axe('[data-plan-preview]'), [], 'plan preview')
    },
  },
  // design/stage-note-list.html (owner, 6 Dec 2026): a word that is no stage is refused with the stages listed.
  {
    id: 'cus-stage-word', hash: C,
    async run(t) {
      // A click on Stage opens its menu; typed words reach it from the keyboard.
      await t.focusCell('k:v1', 'type')
      await t.page.keyboard.press('Escape')
      await t.page.keyboard.press('ArrowRight')
      await t.page.keyboard.type('Qwzx')
      await t.page.keyboard.press('Enter')
      await t.idle(300)
      const note = (await t.page.locator('[data-cell="k:v1|status"] .fx-sheet-cellnote').innerText()).trim()
      t.assert(note.startsWith('“Qwzx” isn’t a stage on this sheet. Use '), `the note lists the stages: ${note}`)
      t.assert(/ or [^,]+, or add it in ⚙ Fields → Stage → Values\.$/.test(note), `joined with a last "or": ${note}`)
      t.eq((await t.task('v1')).status, 'd-prog', 'the piece stays where it was')
      const w = await t.page.locator('[data-cell="k:v1|status"] .fx-sheet-cellnote').evaluate(e => [e.classList.contains('is-long'), e.getBoundingClientRect().width])
      t.assert(w[0] && w[1] > 280 && w[1] <= 360, `a long note grows to 360px: ${w}`)
    },
  },
  {
    // Owner, 13 Dec 2026: "sort publishing date A to Z failed". The sheet already lists a theme's pieces by
    // publishing date, so A to Z keeps that order; Z to A turns it round; both only inside the theme.
    id: 'cus-sort-date', hash: `${C}&sv=1`,
    async run(t) {
      const ids = await t.page.evaluate(() => {
        const ts = window.__sheet.tasks, a = ts.find(x => x.id === 'f51f43c9-069d-46af-95c0-04cba2f72efa')
        const more = ts.filter(x => ['3be798dc', '495e46ab', '855bc9a3', '76fd7193'].includes(x.id.slice(0, 8))).map(x => x.id)
        const dates = ['2026-12-20', '2027-01-10', '2026-12-01', '2027-02-14']
        window.__sheet.setTasks(all => all.map(x => (more.includes(x.id) ? { ...x, project_id: a.project_id, project: a.project, pillar_id: a.pillar_id, dropped_at: null, publish_date: dates[more.indexOf(x.id)] } : x)))
        return more
      })
      await t.idle(300)
      const order = async () => (await t.rows()).filter(k => ids.includes(k.slice(2))).map(k => k.slice(2, 10))
      const byDate = ['855bc9a3', '3be798dc', '495e46ab', '76fd7193']
      t.eq(await order(), byDate, 'a theme lists its pieces by publishing date')
      const sort = async (col, dir) => {
        await t.page.locator(`[data-col-head="${col}"]`).click({ button: 'right' })
        await t.page.locator('[role="menuitem"]', { hasText: dir }).first().click()
        await t.idle(300)
      }
      await sort('date', 'Z to A')
      t.eq(await order(), [...byDate].reverse(), 'Z to A: the latest date first')
      await sort('date', 'A to Z')
      t.eq(await order(), byDate, 'A to Z: the earliest date first')
      t.assert((await t.page.locator('[role="status"]').allInnerTexts()).some(x => x.includes('Sorted within each group')), 'the sheet says it sorted inside each group')
    },
  },
  {
    // Owner, 13 Dec 2026 (screenshot): with Group by None, A to Z left the dates in two runs, one per hidden
    // group. The sort now runs across the list the sheet shows, with empty dates last.
    id: 'cus-sort-date-none', hash: `${C}&sv=1`,
    async run(t) {
      const ids = await t.page.evaluate(() => {
        const ts = window.__sheet.tasks, a = ts.find(x => x.id === 'f51f43c9-069d-46af-95c0-04cba2f72efa')
        const more = ts.filter(x => ['3be798dc', '495e46ab', '855bc9a3', '76fd7193'].includes(x.id.slice(0, 8))).map(x => x.id)
        // Two themes, as in the owner's sheet (Quotes, Recaps); one piece without a date in each.
        window.__sheet.setThemes(th => [...th, { ...th[0], id: 'th-recap', name: 'Recaps', pillars: [] }])
        const set = { [more[0]]: ['th-strategy', '2026-12-28'], [more[1]]: ['th-strategy', null], [more[2]]: ['th-recap', '2026-12-07'], [more[3]]: ['th-recap', null] }
        window.__sheet.setTasks(all => all.map(x => (set[x.id] ? { ...x, project_id: set[x.id][0], project: { ...a.project, id: set[x.id][0] }, pillar_id: null, dropped_at: null, publish_date: set[x.id][1] } : x)))
        return more
      })
      await t.idle(300)
      t.assert((await t.rows()).includes('t:th-recap'), 'the second theme shows')
      const dates = async () => {
        const out = []
        for (const k of (await t.rows()).filter(k => ids.includes(k.slice(2)))) out.push((await t.text(k, 'date')).trim())
        return out
      }
      // The workbook's Fields button sends this; the lab has no workbook around the sheet.
      await t.page.evaluate(() => document.dispatchEvent(new CustomEvent('momentum:fields-open')))
      await t.page.locator('[data-fields-drawer] select').first().selectOption('none')
      await t.idle(200)
      await t.page.keyboard.press('Escape')
      await t.idle(100)
      await t.page.locator('[data-col-head="date"]').click({ button: 'right' })
      await t.page.locator('[role="menuitem"]', { hasText: 'A to Z' }).first().click()
      await t.idle(300)
      t.eq(await dates(), ['Dec 7, 2026', 'Dec 28, 2026', '', ''], 'A to Z across the whole list, empty dates last')
      const nums = await t.page.$$eval('[data-row]', rs => rs.map(r => r.querySelector('[data-cell$="|rowNo"]')?.textContent?.trim()).filter(Boolean))
      t.eq(nums.map(Number), nums.map((_, i) => i + 1), `rows numbered in their new order: ${nums}`)
    },
  },
  {
    // Owner, 13 Dec 2026 (design/sheet-sort-button.html): the Board's Sort button on the sheet. Its rules are the
    // sheet's own sort: set here, it sorts and marks the heading; a column-menu sort shows up in it; Clear removes it.
    id: 'cus-sort-button', hash: `${C}&sv=1`,
    async run(t) {
      const ids = await t.page.evaluate(() => {
        const ts = window.__sheet.tasks, a = ts.find(x => x.id === 'f51f43c9-069d-46af-95c0-04cba2f72efa')
        const more = ts.filter(x => ['3be798dc', '495e46ab', '855bc9a3', '76fd7193'].includes(x.id.slice(0, 8))).map(x => x.id)
        const dates = ['2026-12-20', '2027-01-10', '2026-12-01', '2027-02-14']
        window.__sheet.setTasks(all => all.map(x => (more.includes(x.id) ? { ...x, project_id: a.project_id, project: a.project, pillar_id: a.pillar_id, dropped_at: null, publish_date: dates[more.indexOf(x.id)] } : x)))
        return more
      })
      await t.idle(300)
      const order = async () => (await t.rows()).filter(k => ids.includes(k.slice(2))).map(k => k.slice(2, 10))
      const byDate = ['855bc9a3', '3be798dc', '495e46ab', '76fd7193']
      const btn = t.page.locator('[data-sheet-sort]')
      const label = async () => (await t.page.locator('[data-sheet-sort-label]').innerText()).trim()
      t.eq(await btn.count(), 1, 'the sheet has one Sort button')
      t.eq(await label(), 'Sort', 'not sorted, it just says Sort')
      await btn.click()
      const panel = t.page.locator('[data-sheet-sort-panel]')
      t.assert(await panel.isVisible(), 'the button opens the sort panel')
      await panel.locator('[data-sort-add]').click()
      await t.idle(200)
      const opts = await panel.locator('[data-sort-by="0"] option').evaluateAll(os => os.map(o => o.value))
      t.assert(opts.includes('date') && !opts.includes('rowNo'), `the list is the sheet's columns: ${opts}`)
      await panel.locator('[data-sort-by="0"]').selectOption('date')
      await t.idle(200)
      await panel.locator('[data-sort-dir="0"]').selectOption('desc')
      await t.idle(300)
      t.eq(await order(), [...byDate].reverse(), 'Descending on the date column: the latest first')
      t.assert((await label()).endsWith('↓'), `closed, it says what the sheet is sorted by: ${await label()}`)
      t.eq(await t.page.locator('[data-col-head="date"] [data-sort-arrow]').getAttribute('data-sort-arrow'), 'desc', 'the date heading shows ↓')
      t.eq(await t.page.locator('[data-sort-arrow]').count(), 1, 'only the sorted heading has an arrow')
      await panel.locator('[data-sort-add]').click()
      await t.idle(300)
      t.eq(await panel.locator('[data-sort-rule]').count(), 2, '+ Add sort adds a second rule')
      t.assert((await label()).endsWith('+1'), `two rules: ${await label()}`)
      await panel.locator('[data-sort-remove="1"]').click()
      await t.idle(300)
      await btn.click()
      await t.idle(100)
      t.assert(!(await panel.isVisible()), 'the button closes the panel again')
      // A column-menu sort is the same sort.
      await t.page.locator('[data-col-head="date"]').click({ button: 'right' })
      await t.page.locator('[role="menuitem"]', { hasText: 'A to Z' }).first().click()
      await t.idle(300)
      t.eq(await order(), byDate, 'the column menu sorts A to Z')
      t.assert((await label()).endsWith('↑'), `the button follows the column menu: ${await label()}`)
      await btn.click()
      t.eq(await panel.locator('[data-sort-dir="0"]').inputValue(), 'asc', 'the rule shows Ascending')
      await panel.locator('[data-sort-clear]').click()
      await t.idle(300)
      t.eq(await label(), 'Sort', 'Clear removes the sort')
      t.eq(await t.page.locator('[data-sort-arrow]').count(), 0, 'no heading arrow once cleared')
    },
  },
  {
    id: 'cus-stage-word-ar', hash: `${C}&locale=ar`,
    async run(t) {
      // A click on Stage opens its menu; typed words reach it from the keyboard.
      await t.focusCell('k:v1', 'type')
      await t.page.keyboard.press('Escape')
      await t.page.keyboard.press('ArrowLeft')
      await t.page.keyboard.type('Qwzx')
      await t.page.keyboard.press('Enter')
      await t.idle(300)
      const note = (await t.page.locator('[data-cell="k:v1|status"] .fx-sheet-cellnote').innerText()).trim()
      t.assert(note.startsWith('«Qwzx» ليست مرحلة في هذه الورقة. استخدم ') && note.includes(' أو '), `the Arabic note lists the stages: ${note}`)
    },
  },
]
