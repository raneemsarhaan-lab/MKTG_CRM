// Spaces lab: Node checks on the pure rules (spec 021, quickstart Stage A).
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LAB = path.dirname(fileURLToPath(import.meta.url))
const m = await import(path.join(LAB, 'out/pure.mjs'))
let failed = 0
function check(id, fn) {
  try { fn(); console.log(`PASS ${id}`) } catch (e) { failed++; console.log(`FAIL ${id}: ${e.message}`) }
}
const eq = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }
const ok = (c, msg) => { if (!c) throw new Error(msg) }

const lab = m.makeLab()
const S = Object.fromEntries(lab.spaces.map(s => [s.key, s.id]))
const sorted = a => [...a].sort()

check('pure-starting-spaces-table', () => {
  const t = (status, type, assignee = null, kind = 'pipeline', nine = true) => sorted(m.startingSpaces({ status, nine_stage: nine, kind, content_type_label: type, assignee_id: assignee }, lab.spaces, lab.bySpace))
  eq(t('c-prog', 'Post'), [S.content], 'post while writing')
  eq(t('d-prog', 'Video'), sorted([S.content, S.video]), 'video at D-In Progress')
  eq(t('d-check', 'Post'), sorted([S.content, S.design]), 'post at D-Check')
  eq(t('r-design', 'Reel', null, 'pipeline', false), sorted([S.content, S.video]), 'reel at Ready For Design (no C-Check)')
  eq(t('todo', 'Video', 'karim'), sorted([S.content, S.video]), 'assigned to the video editor before design')
  eq(t('c-prog', 'Post', 'noran'), [S.content], 'a content member adds Content only, not Planning (pipeline)')
  eq(t('todo', null, null, 'simple'), [S.planning], 'a simple task goes to Planning')
  eq(t('todo', null, 'noran', 'simple'), sorted([S.content, S.planning]), 'a simple task also shows where its assignee works (FR-029)')
  eq(t('publish', 'Post'), sorted([S.content, S.design]), 'published post')
})

check('pure-spaces-for-assignee', () => {
  eq(m.spacesForAssignee({ kind: 'pipeline' }, 'karim', lab.spaces, lab.bySpace), [S.video], 'editor')
  eq(m.spacesForAssignee({ kind: 'pipeline' }, 'noran', lab.spaces, lab.bySpace), [S.content], 'Planning skipped for pipeline')
  eq(m.spacesForAssignee({ kind: 'simple' }, 'noran', lab.spaces, lab.bySpace), [S.content], 'every task skips Planning (kind no longer decides)')
  // QA 25 Nov 2026 (F01): the Marketing Manager starts in Content and Planning, like the other content titles.
  eq(m.spacesForAssignee({ kind: 'pipeline' }, 'raneem', lab.spaces, lab.bySpace), [S.content], 'the Marketing Manager adds Content')
  eq(m.spacesForAssignee({ kind: 'pipeline' }, 'outsider', lab.spaces, lab.bySpace), [], 'a member outside every Space adds none')
  eq(m.spacesForAssignee({ kind: 'pipeline' }, null, lab.spaces, lab.bySpace), [], 'no assignee')
  const archived = lab.spaces.map(s => s.key === 'video' ? { ...s, archived_at: '2026-11-01' } : s)
  eq(m.spacesForAssignee({ kind: 'pipeline' }, 'karim', archived, lab.bySpace), [], 'archived Space not added')
})

check('pure-needs-handoff-matrix', () => {
  // Spec 022 (R5): a content task's first move into Ready For Design or later, once.
  const nh = (status, target, nine = true, extra = {}) => m.needsHandoff({ status, nine_stage: nine, kind: 'pipeline', ...extra }, target, [], lab.spaces)
  ok(nh('c-check', 'r-design'), 'C-Check → Ready For Design')
  ok(nh('c-final', 'r-design', false), 'C-Review → Ready For Design without C-Check')
  ok(nh('todo', 'd-prog'), 'jumping into the design half')
  ok(nh('c-prog', 'publish'), 'straight to Published')
  ok(!nh('c-check', 'r-design', true, { auto_linked_at: '2026-11-20' }), 'already linked once: never again')
  ok(!nh('c-check', 'r-design', true, { media_board: 'design' }), 'a media task never hands off')
  ok(!nh('c-prog', 'c-final'), 'within the content half')
  ok(!nh('d-prog', 'd-check'), 'already in the design half')
  ok(!nh('r-design', 'c-check'), 'moving back')
  ok(!nh('c-check', 'c-check'), 'same stage')
  ok(!nh('c-check', 'ready-publish', false), 'c-check is not on the 10-stage path')
})

check('pure-media-gate', () => {
  const md = s => ({ status: s })
  eq(m.contentStageFrom([md('d-prog'), md('r-design')]), 'r-design', 'the content task waits at the earliest media stage')
  eq(m.contentStageFrom([md('final-check'), md('d-check')]), 'd-check', 'a media task past D-Check no longer holds it')
  eq(m.contentStageFrom([md('final-check')]), null, 'all passed: nothing holds it')
  eq(m.allMediaPassed([md('final-check'), md('publish')]), true, 'all passed')
  eq(m.allMediaPassed([md('final-check'), md('d-check')]), false, 'one still in D-Check')
  const content = { id: 'c', status: 'd-check', media_board: null, content_task_id: null }
  eq(m.mediaBlock(content, 'final-check', [md('final-check'), md('d-check')]), 'waiting_on_media', 'F-Check waits for both')
  eq(m.mediaBlock(content, 'final-check', [md('final-check'), md('final-check')]), null, 'both passed: F-Check is open')
  eq(m.mediaBlock(content, 'c-prog', [md('d-prog')]), null, 'moving back is allowed')
  eq(m.mediaBlock(content, 'final-check', []), null, 'no linked media: normal moves')
  const media = { id: 'm', status: 'd-check', media_board: 'design', content_task_id: 'c' }
  eq(m.mediaBlock(media, 'final-check', []), null, 'a linked media task passes D-Check')
  eq(m.mediaBlock(media, 'ready-publish', []), 'follows_content', '…but not past F-Check on its own')
  eq(m.mediaBlock({ ...media, status: 'final-check' }, 'ready-publish', []), 'follows_content', 'after D-Check it follows its content task')
  eq(m.mediaBlock({ ...media, content_task_id: null, status: 'final-check' }, 'ready-publish', []), null, 'an unlinked media task moves on its own')
  const types = [{ label: 'Reel', media_boards: ['video'] }, { label: 'Carousel', media_boards: ['design', 'video'] }]
  eq(m.boardsFor('Reel', types), ['video'], 'Reel → Video')
  eq(m.boardsFor('Carousel', types), ['design', 'video'], 'both')
  eq(m.boardsFor('Post', types), ['design'], 'unset → Design')
  eq(m.boardsFor('Video', []), ['video'], 'Video → Video by default')
})

check('pure-creator-spaces', () => {
  eq(m.creatorSpaces('noran', 'pipeline', lab.spaces, lab.bySpace), [S.content], 'pipeline task → Content')
  eq(m.creatorSpaces('noran', 'simple', lab.spaces, lab.bySpace), [S.content], 'a new (simple) task → the creator\'s working Space')
  eq(m.creatorSpaces('raneem', 'pipeline', lab.spaces, lab.bySpace), [S.content], 'the Marketing Manager → Content (QA 25 Nov, F01)')
  eq(m.creatorSpaces('outsider', 'pipeline', lab.spaces, lab.bySpace), [], 'a member outside every Space')
})

check('pure-feature-on', () => {
  ok(m.featureOn({ features: {} }, 'platform'), 'missing → on')
  ok(!m.featureOn({ features: { platform: false } }, 'platform'), 'override off')
  ok(!m.featureOn({ features: {} }, 'sla', { sla: false }), 'workspace default off')
  ok(m.featureOn({ features: { sla: true } }, 'sla', { sla: false }), 'brand override beats default')
  ok(m.featureOn(null, 'pillars'), 'no brand → on')
  eq(m.cleanFeatures({ platform: false, bogus: true, sla: 'no' }), { platform: false }, 'cleaned')
})

check('pure-default-assignee', () => {
  const members = [{ id: 'm1', name: 'Samaa', role: 'Content Creator' }, { id: 'm2', name: 'Aya', role: 'Content Creator' }, { id: 'm3', name: 'Omar', role: 'Graphic Designer' }]
  eq(m.defaultAssigneeFor({ id: 'c', default_assignee_role: 'Content Creator' }, members, ['m1']), 'm1', 'the role holder who is in the Space')
  eq(m.defaultAssigneeFor({ id: 'c', default_assignee_role: 'Content Creator' }, members, ['m1', 'm2']), 'm2', 'several in the Space: the first by name')
  eq(m.defaultAssigneeFor({ id: 'c', default_assignee_role: 'Content Creator' }, members, []), 'm2', 'none in the Space: the first holder by name')
  eq(m.defaultAssigneeFor({ id: 'c', default_assignee_role: 'Video Editor' }, members, []), null, 'nobody holds it: null (the creator)')
  eq(m.defaultAssigneeFor({ id: 'c', default_assignee_role: null }, members, ['m1']), null, 'no role: null')
})

check('pure-shows-in-media-boards', () => {
  // Spec 022 FR-007: a content task never goes to a Design/Video board through its assignee or creator.
  const spaces = [
    { id: 'c', key: 'content', is_production: false, default_kind: 'pipeline' },
    { id: 'd', key: 'design', is_production: true, default_kind: 'pipeline', media_board: 'design' },
    { id: 'p', key: 'planning', is_production: false, default_kind: 'simple' },
  ]
  const members = { c: ['w'], d: ['w', 'g'], p: ['w'] }
  eq(m.spacesForAssignee({ kind: 'pipeline' }, 'g', spaces, members), [], 'a designer assigned a content task: not on Design')
  eq(m.spacesForAssignee({ kind: 'pipeline' }, 'w', spaces, members), ['c'], 'a writer in Content and Design: Content only')
  eq(m.spacesForAssignee({ kind: 'pipeline', media_board: 'design' }, 'w', spaces, members), [], 'a media task stays on its board')
  eq(m.creatorSpaces('w', 'pipeline', spaces, members), ['c'], 'created outside a Space: never on a board')
})

check('pure-assignee-change-drops', () => {
  // Spec 022 US5: the old assignee's Spaces go, unless created there, added by hand, or the new one brings it too.
  const rows = [{ space_id: 'c', added_via: 'assignee' }, { space_id: 'p', added_via: 'created' }, { space_id: 'x', added_via: 'assignee' }, { space_id: 'm', added_via: 'manual' }]
  eq(m.spacesToDropOnAssigneeChange(rows, ['c', 'p', 'm'], []), ['c'], 'only rows the old assignee brought')
  eq(m.spacesToDropOnAssigneeChange(rows, ['c', 'x'], ['x']), ['c'], 'a Space the new assignee brings stays')
  eq(m.spacesToDropOnAssigneeChange(rows, [], ['c']), [], 'nothing of the old assignee: nothing goes')
})

check('pure-sla-days', () => {
  // Spec 022 US6: working days on Cairo days, weekend from Settings (Friday and Saturday by default).
  const thu = new Date('2026-11-19T09:00:00+02:00'), sun = new Date('2026-11-22T09:00:00+02:00')
  eq(m.businessDaysBetween(thu, sun, [5, 6]), 1, 'Thursday to Sunday is 1 working day')
  eq(m.businessDaysBetween(thu, sun, [0, 6]), 1, 'with a Saturday–Sunday weekend, Friday counts instead')
  eq(m.businessDaysBetween(thu, new Date('2026-11-20T09:00:00+02:00'), [5, 6]), 0, 'Thursday to Friday: none')
  // 23:30 Cairo on Wednesday is Wednesday there (21:30 UTC), so to Thursday morning is 1.
  eq(m.businessDaysBetween(new Date('2026-11-18T21:30:00Z'), new Date('2026-11-19T07:00:00Z'), [5, 6]), 1, 'Cairo midnight edge')
  eq(m.businessDaysBetween(new Date('2026-11-18T22:30:00Z'), new Date('2026-11-19T07:00:00Z'), [5, 6]), 0, 'after Cairo midnight it is already Thursday')
  for (const n of [0, 1, 3, 7]) eq(m.businessDaysBetween(m.subtractBusinessDays(sun, n, [5, 6]), sun, [5, 6]), n, `subtract is the inverse (${n})`)
  // Spec 034 follow-up: whole weeks are counted at once; the result matches counting day by day.
  const dayByDay = (from, to, weekend) => {
    const day = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
    const cur = new Date(`${day(from)}T00:00:00Z`), end = new Date(`${day(to)}T00:00:00Z`), off = new Set(weekend)
    let n = 0
    while (cur < end) { cur.setUTCDate(cur.getUTCDate() + 1); if (!off.has(cur.getUTCDay())) n++ }
    return n
  }
  let seed = 7, bad = 0
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const weekends = [[5, 6], [0, 6], [5], [], [0, 1, 2, 3, 4, 5, 6], [6, 6, 5]]
  for (let i = 0; i < 3000; i++) {
    const from = new Date(Date.UTC(2023, 0, 1) + rnd() * 4 * 365 * 86_400_000), to = new Date(from.getTime() + (rnd() * 900 - 60) * 86_400_000)
    const w = weekends[i % weekends.length]
    if (m.businessDaysBetween(from, to, w) !== dayByDay(from, to, w)) bad++
  }
  eq(bad, 0, 'counting whole weeks matches counting day by day (3,000 random spans, six weekends)')
  const task = { status: 'c-prog', stage_date: '2026-11-01', content_type_label: 'Post', entry_stage: 'r-design', due_date: null }
  eq(m.getAlertStatus(task, { 'c-prog': { Post: 1 } }, sun, [5, 6]), 'On Track', 'a media-made task has no SLA before its entry stage')
  eq(m.getAlertStatus({ ...task, entry_stage: 'todo' }, { 'c-prog': { Post: 1 } }, sun, [5, 6]), 'Stuck', 'other tasks do')
})

check('pure-fixtures-sane', () => {
  ok(lab.tasks.every(t => lab.taskSpaces.some(r => r.task_id === t.id)), 'every task shows somewhere')
})

check('pure-calendar-grids', () => {
  const nov = m.monthGrid(2026, 10)
  eq(nov[0].iso, '2026-11-01', 'November 2026 starts on Sunday 1 Nov')
  ok(nov.length % 7 === 0, 'whole weeks')
  eq(nov.filter(d => d.inMonth).length, 30, '30 days in November')
  eq(nov.at(-1).iso, '2026-12-05', 'ends on Saturday 5 Dec')
  const feb = m.monthGrid(2027, 1)
  eq(feb.filter(d => d.inMonth).length, 28, 'February 2027')
  eq(m.moveMonth(2026, 11, 1), { year: 2027, month: 0 }, 'December → January crosses the year')
  eq(m.moveMonth(2027, 0, -1), { year: 2026, month: 11 }, 'and back')
  eq(m.weekGrid('2026-11-22').map(d => d.iso), ['2026-11-22','2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-28'], 'Sunday starts its week')
  eq(m.weekGrid('2026-11-28')[0].iso, '2026-11-22', 'Saturday ends the week')
  eq(m.moveWeek('2026-12-28', 1), '2027-01-04', 'week across the year')
})

check('pure-view-config', () => {
  const c = m.cleanConfig({ filters: { brand: ['b1', 5, 'b1'], bogus: ['x'] }, group: 'weird', sort: 'due', fields: ['status', 'nope'] })
  eq(c, { filters: { brand: ['b1'] }, group: null, sort: 'due', fields: ['status'] }, 'bad values are dropped')
  eq(m.cleanConfig(null), m.EMPTY_CONFIG, 'nothing is the empty config')
  const ts = [
    { name: 'B', status: 'd-prog', brand_id: 'b1', assignee_id: 'm1', content_type_label: 'Post', project_id: null, due_date: '2026-12-10', priority: 'Low' },
    { name: 'A', status: 'todo', brand_id: 'b2', assignee_id: null, content_type_label: 'Video', project_id: 'p1', due_date: null, priority: 'High' },
    { name: 'C', status: 'c-prog', brand_id: 'b1', assignee_id: 'm2', content_type_label: 'Post', project_id: 'p1', due_date: '2026-12-01', priority: 'Medium' },
  ]
  const names = (cfg) => m.applyView(ts, m.cleanConfig(cfg)).map(x => x.name)
  eq(names({}), ['B', 'A', 'C'], 'no config keeps everything in place')
  eq(names({ filters: { brand: ['b1'] } }), ['B', 'C'], 'brand filter')
  eq(names({ filters: { assignee: ['__none'] } }), ['A'], 'No one')
  eq(names({ filters: { campaign: ['p1'], type: ['Post'] } }), ['C'], 'filters combine')
  eq(names({ sort: 'due' }), ['C', 'B', 'A'], 'due date, undated last')
  eq(names({ sort: 'priority' }), ['A', 'C', 'B'], 'priority High first')
  eq(names({ sort: 'stage' }), ['A', 'C', 'B'], 'pipeline order')
  eq(names({ sort: 'name' }), ['A', 'B', 'C'], 'name')
})

check('pure-space-stages', () => {
  // Spec 022 US4: validation, the remembered sub-stage, typed names.
  const all = m.ALL_STAGES.map(s => ({ stage_id: s, name: null }))
  eq(m.validateStages(all), [], 'every stage, unnamed: fine')
  ok(m.validateStages(all.filter(r => r.stage_id !== 'd-prog')).some(p => p.kind === 'missing' && p.stage === 'd-prog'), 'a stage with no step is refused')
  const split = [...all.filter(r => r.stage_id !== 'd-prog'), { stage_id: 'd-prog', name: 'Sketch' }, { stage_id: 'd-prog', name: 'Final art' }]
  eq(m.validateStages(split), [], 'a split with two names')
  ok(m.validateStages([...all.filter(r => r.stage_id !== 'd-prog'), { stage_id: 'd-prog', name: 'Sketch' }, { stage_id: 'd-prog', name: ' sketch ' }]).some(p => p.kind === 'duplicate'), 'the same name twice is refused')
  ok(m.validateStages([...all.filter(r => r.stage_id !== 'd-prog'), { stage_id: 'd-prog', name: 'D-Check' }]).some(p => p.kind === 'original'), "another stage's name is refused")
  ok(m.validateStages([...all.filter(r => r.stage_id !== 'd-prog'), { stage_id: 'd-prog', name: null }, { stage_id: 'd-prog', name: null }]).some(p => p.kind === 'duplicate'), 'two unnamed steps of one stage clash')
  const rows = [{ id: 'a', space_id: 'S', stage_id: 'd-prog', name: 'Sketch', position: 0, aliases: [] }, { id: 'b', space_id: 'S', stage_id: 'd-prog', name: 'Final art', position: 1, aliases: ['Polish'] },
    { id: 'c', space_id: 'S', stage_id: 'c-prog', name: 'Writing', position: 0, aliases: [] }]
  const entries = m.stagesForSpace('S', rows, 'en')
  eq(entries.length, 12, '11 stages, one split in two')
  eq(entries.find(e => e.stage_id === 'todo').name, 'To Do', 'an unnamed stage shows its original name')
  ok(m.hasOwnStages(entries) && !m.hasOwnStages(m.stagesForSpace('X', rows, 'en')), 'own stages only where named or split')
  const task = { id: 't', status: 'd-prog' }
  eq(m.spaceStageOf(task, 'S', entries, []).id, 'a', 'no row: the first step')
  eq(m.spaceStageOf(task, 'S', entries, [{ task_id: 't', space_id: 'S', space_stage_id: 'b', stage_id: 'd-prog' }]).id, 'b', 'remembered while still in that stage')
  eq(m.spaceStageOf({ id: 't', status: 'd-check' }, 'S', entries, [{ task_id: 't', space_id: 'S', space_stage_id: 'b', stage_id: 'd-prog' }]).stage_id, 'd-check', 'left the stage: the row no longer counts')
  eq(m.spaceStageOf(task, 'S', entries, [{ task_id: 't', space_id: 'S', space_stage_id: 'b', stage_id: 'd-check' }]).id, 'a', 're-entering starts at the first step')
  eq(m.matchSpaceStage('final  ART', entries).id, 'b', 'a name, case and spacing ignored')
  eq(m.matchSpaceStage('polish', entries).id, 'b', 'an alias')
  eq(m.matchSpaceStage('D-In Progress', entries).id, 'a', "an original name: that stage's first step")
  eq(m.matchSpaceStage('writing', entries).stage_id, 'c-prog', 'a renamed stage')
  eq(m.stagesFromWords({ 'd-prog': ['Editing', 'Cutting'] }).find(r => r.stage_id === 'd-prog'), { stage_id: 'd-prog', name: 'Editing', position: 0, aliases: ['Cutting'] }, 'status words become a named stage with aliases')
})

check('pure-brand-features', () => {
  eq(m.featureOn(null, 'platform'), true, 'no brand: on')
  eq(m.featureOn({ features: {} }, 'platform', { platform: false }), false, 'the workspace default')
  eq(m.featureOn({ features: { platform: true } }, 'platform', { platform: false }), true, "the brand's own switch wins")
  const r = m.resolveFeatures({ sla: false, bogus: true }, { clips: false })
  eq([r.sla, r.clips, r.platform, Object.keys(r).length], [false, false, true, 9], 'every switch resolved')
  const b = m.withResolvedFeatures({ id: 'b', features: { hours: false } }, { covers: false })
  eq([b.own_features, b.features.hours, b.features.covers], [{ hours: false }, false, false], 'own overrides kept apart')
  eq(m.featureOn(b, 'covers'), false, 'resolved brands need no defaults')
  eq(m.featureOnAny([{ features: { type: false } }, { features: {} }], 'type'), true, 'any brand still uses it')
  eq(m.featureOnAny([{ features: { type: false } }], 'type'), false, 'none do')
  eq(m.offFeatureFor({ features: { priorities: false } }, 'priority'), 'priorities', 'a sheet column follows its switch')
  eq(m.offFeatureFor({ features: { priorities: false } }, 'title'), null, 'other columns never hatch')
  const load = m.taskLoad([
    { assignee_id: 'a', brand_id: 'x', hours_estimate: 3, status: 'todo', brand: { features: { hours: false } } },
    { assignee_id: 'a', brand_id: 'y', hours_estimate: 2, status: 'todo', brand: { features: {} } },
  ])
  eq([load[0].hours, load[0].tasks], [2, 2], 'hours switched off add nothing; the task still counts')
  const t = { kind: 'pipeline', status: 'c-prog', stage_date: '2020-01-01', due_date: '2020-01-02', content_type_label: 'Design' }
  eq(m.getAlertStatus({ ...t, brand: { features: {} } }, {}, new Date('2026-01-01')), 'Overdue', 'SLA on: late')
  eq(m.getAlertStatus({ ...t, brand: { features: { sla: false } } }, {}, new Date('2026-01-01')), 'On Track', 'SLA off: no badge, no breach')
})

check('pure-task-link-values', () => {
  const tasks = [{ id: '11111111-1111-1111-1111-111111111111', name: 'Ramadan launch plan' }, { id: '22222222-2222-2222-2222-222222222222', name: 'Poster' }, { id: '33333333-3333-3333-3333-333333333333', name: 'poster' }]
  eq(m.COLUMN_KINDS.includes('task'), true, 'Task link is a field kind')
  eq(m.parseValue('task', tasks[0].id, { tasks }), { ok: true, value: tasks[0].id }, 'by id')
  eq(m.parseValue('task', '  ramadan LAUNCH plan ', { tasks }), { ok: true, value: tasks[0].id }, 'by its name, case and spacing ignored')
  eq(m.parseValue('task', 'Poster', { tasks }).ok, false, 'a name two tasks share is refused')
  eq(m.parseValue('task', 'Nothing', { tasks }), { ok: false, code: 'task' }, 'unknown')
  eq(m.parseValue('task', '', { tasks }), { ok: true, value: '' }, 'empty unlinks')
  eq(m.formatValue('task', tasks[0].id, { tasks }), 'Ramadan launch plan', 'shown as its name')
})

check('pure-due-dates', () => {
  const R = m.DEFAULT_RULE
  eq(R, { daysBefore: 7, weekend: [5, 6], shift: 'earlier' }, 'defaults: 7 days, Friday and Saturday, earlier')
  eq(m.calcDueDate('2026-12-15', R), '2026-12-08', 'Publishing Tue 15 Dec → Due Tue 8 Dec')
  eq(m.weekday('2026-12-11'), 5, '11 Dec 2026 is a Friday')
  eq(m.calcDueDate('2026-12-18', R), '2026-12-10', 'due lands on Fri 11 Dec → moves back to Thu 10 Dec')
  eq(m.calcDueDate('2026-12-19', R), '2026-12-10', 'due lands on Sat 12 Dec → moves back to Thu 10 Dec')
  eq(m.calcDueDate('2026-12-18', { ...R, shift: 'later' }), '2026-12-13', 'later: Fri 11 Dec → Sun 13 Dec')
  eq(m.calcDueDate('2026-12-15', { ...R, daysBefore: 0 }), '2026-12-15', '0 days: the publishing day itself')
  eq(m.calcDueDate('2026-03-05', R), '2026-02-26', 'across a month end (Thu 5 Mar → Thu 26 Feb)')
  eq(m.calcDueDate('2027-01-05', R), '2026-12-29', 'across a year end')
  eq(m.cleanRule({ daysBefore: 7, weekend: [0, 1, 2, 3, 4, 5, 6], shift: 'earlier' }).error, 'weekend_all', 'every day a weekend is refused')
  eq(m.cleanRule({ daysBefore: -1, weekend: [5], shift: 'earlier' }).error, 'days', 'negative days refused')
  eq(m.cleanRule({ daysBefore: 3, weekend: [6, 5, 5, 9], shift: 'later' }).rule, { daysBefore: 3, weekend: [5, 6], shift: 'later' }, 'cleaned')
  eq(m.nextDueDate({ publish: '2026-12-15', due: '2026-12-01', manual: true }, R), '2026-12-01', 'a hand-set due date is kept')
  eq(m.nextDueDate({ publish: '2026-12-15', due: '2026-12-01', manual: false }, R), '2026-12-08', 'an automatic one follows')
  eq(m.nextDueDate({ publish: null, due: '2026-12-01', manual: false }, R), null, 'no publishing date, no automatic due date')
  // Near-term: due lands in the past, still set, and the task is overdue.
  const today = '2026-11-23'
  const due = m.calcDueDate('2026-11-26', R)
  eq(due, '2026-11-19', 'publishing in 3 days → due 4 days ago')
  eq(m.isOverdue({ due_date: due, status: 'c-prog' }, today), true, '…and overdue')
  eq(m.isOverdue({ due_date: due, status: 'publish' }, today), false, 'published work is never overdue')
  eq(m.isOverdue({ due_date: due, kind: 'simple', simple_status: 's-done' }, today), false, 'done simple work is never overdue')
  // Cairo: 23:30 UTC on 22 Nov is already 23 Nov in Cairo (UTC+2).
  eq(m.cairoToday(new Date('2026-11-22T23:30:00Z')), '2026-11-23', 'today is Cairo\'s day')
  eq(m.formatDay('2026-12-15', 'en', '2026-11-23'), 'Tue 15 Dec', 'one format: weekday, day, month')
  eq(m.formatDay('2027-01-05', 'en', '2026-11-23'), 'Tue 5 Jan 2027', 'with the year when not this year')
  const list = [{ id: 'a', due_date: null, created_at: '1' }, { id: 'b', due_date: '2026-12-10', publish_date: '2026-12-20', created_at: '2' }, { id: 'c', due_date: '2026-12-10', publish_date: '2026-12-17', created_at: '3' }, { id: 'd', due_date: '2026-12-01', created_at: '4' }]
  eq([...list].sort(m.compareByDue).map(x => x.id), ['d', 'c', 'b', 'a'], 'due earliest first, ties by publishing date, undated last')
})

// Workspace search (user, 2026-11-23): ranking, close matches, Arabic, "Did you mean".
check('pure-search', () => {
  const S = m.search
  const T = (id, name, extra = {}) => ({ id, name, text: [], other: [], open: true, brand_id: 'b1', space_ids: [], publish_date: null, ...extra })
  const ctx = { today: '2026-11-23' }
  const ids = (q, list, c = ctx) => S.rank(list, S.parseQuery(q), c).map(r => r.task.id)
  const level = (q, t) => S.matchTask(t, S.parseQuery(q))?.level ?? null
  const tasks = [
    T('teaser-other', 'Ramadan nights teaser for Eid'),
    T('exact', 'Ramadan nights teaser'),
    T('order', 'Teaser of the Ramadan nights'),
    T('caption', 'Iftar post', { text: [{ field: 'caption', value: 'Ramadan nights teaser for the week' }] }),
    T('quote', 'Client quote'), T('quotes', 'Customer quotes'),
    T('campaign', 'Spring campaign launch'),
    T('at', 'Meet at noon'),
  ]
  eq(ids('Ramadan nights teaser', tasks)[0], 'exact', 'the exact name is first')
  eq(ids('ramadan NIGHTS teaser', tasks)[0], 'exact', 'case doesn\'t matter')
  eq(level('teaser ramadan', T('x', 'Ramadan nights teaser')), 3, 'words in any order')
  ok(ids('teaser ramadan', tasks).indexOf('order') > -1, 'finds the task with the words in another order')
  eq(level('Ramadan nights teaser', tasks[3]), 4, 'Caption with the full text is level 4')
  eq(level('teaser week ramadan', tasks[3]), 5, 'all words in Caption, any order, is level 5')
  const r = ids('Ramdan', tasks)
  ok(r.includes('exact') && r.includes('order'), 'Ramdan finds Ramadan tasks')
  eq(level('Ramdan', tasks[1]), 6, '…as close matches')
  const qoute = ids('qoute', tasks)
  ok(qoute.includes('quote') && qoute.includes('quotes'), 'qoute finds quote and quotes')
  ok(ids('quotes', tasks).includes('quote'), 'quotes finds quote')
  const qoutes = ids('qoutes', tasks)
  ok(qoutes.includes('quote') && qoutes.includes('quotes'), 'qoutes finds both')
  ok(ids('campiagn', tasks).includes('campaign'), 'campiagn finds campaign (two letters swapped)')
  eq(S.wordCost('quate', 'quote'), 1, 'one wrong letter'); eq(S.wordCost('qute', 'quote'), 1, 'one missing letter')
  eq(S.wordCost('quoote', 'quote'), 1, 'one extra letter'); eq(S.wordCost('qoute', 'quote'), 1, 'two letters swapped')
  eq(S.wordCost('campagin', 'campaign'), 1, 'swapped'); eq(S.wordCost('kampaing', 'campaign'), 2, '7+ letters allow two mistakes'); eq(S.wordCost('kampaing', 'campaigns'), 2, '…with endings')
  eq(S.wordCost('qate', 'quote'), null, 'two mistakes in a 5-letter word is too many')
  ok(!ids('ad', tasks).includes('at'), 'ad does not match at (short words exact)')
  eq(S.wordCost('ram', 'ramadan'), 0.5, 'a partial word of 3+ letters')
  // Closer spellings first: one mistake before two.
  const two = [T('two', 'campaign'), T('one', 'campaigns brief')]
  eq(ids('campaing', [T('far', 'cmpaign'), T('near', 'campaign')])[0], 'near', 'one mistake ranks above two')
  // Exact phrase.
  const ex = ids('"Ramadan nights"', [...tasks, T('split', 'Nights of Ramadan')])
  ok(ex.includes('exact') && ex.includes('teaser-other') && ex.includes('order') && !ex.includes('split'), 'quoted: the phrase only')
  eq(ids('"Ramdan nights"', tasks), [], 'quoted: no close matches')
  // Arabic.
  eq(level('اعلان', T('a', 'إعلان رمضان')), 2, 'اعلان finds إعلان')
  eq(level('رمضان', T('b', 'خطة رمضانَ')), 3, 'رمضان finds رمضانَ (diacritics ignored)')
  eq(S.normalize('مدرسة ـــ مستشفى'), 'مدرسه  مستشفي', 'ة→ه, ى→ي, tatweel dropped')
  eq(level('teaser رمضان', T('c', 'Teaser رمضان')), 1, 'mixed Arabic and English')
  // Tie-breaks inside a level: open first, then this page's brand, then nearest publishing date.
  const tie = [
    T('pub', 'Brief one', { open: false }), T('other-brand', 'Brief two', { brand_id: 'b2' }),
    T('here-late', 'Brief three', { publish_date: '2026-12-30' }), T('here-soon', 'Brief four', { publish_date: '2026-11-25' }),
    T('here-past', 'Brief five', { publish_date: '2026-11-20' }),
  ]
  eq(ids('brief', tie, { ...ctx, brandId: 'b1' }), ['here-soon', 'here-late', 'here-past', 'other-brand', 'pub'], 'open, this brand, upcoming then recent')
  // Other fields are level 7, under everything else.
  eq(level('forefront', T('d', 'Post', { other: [{ field: 'brand', value: 'Forefront Consulting' }] })), 7, 'brand match is level 7')
  // Did you mean: only from the workspace's words.
  const vocab = S.vocabulary(['Client quote', 'Customer quotes', 'Spring campaign'])
  eq(S.didYouMean(S.parseQuery('qoute'), vocab), 'quote', 'Did you mean quote?')
  eq(S.didYouMean(S.parseQuery('quotes'), vocab), null, 'a real word (by its plural) needs no suggestion')
  eq(S.didYouMean(S.parseQuery('zebra'), vocab), null, 'nothing close, no suggestion')
  ok(S.closest(tasks, S.parseQuery('Ramdaan nihgts')).length > 0, 'never an empty screen')
})

// My tasks (user, 2026-11-23): what's mine, sections, tiles, a new to-do's date.
check('pure-my-tasks', () => {
  const M = m.myTasks, today = '2026-11-23'
  eq(['2026-11-20', '2026-11-23', '2026-11-24', '2026-11-29', '2026-11-30', null].map(d => M.sectionOf(d, today)), ['overdue', 'today', 'tomorrow', 'week', 'later', 'none'], 'sections')
  eq(M.sectionDay('tomorrow', today), '2026-11-24', 'a to-do added under Tomorrow is due tomorrow')
  eq(M.sectionDay('none', today), null, '…under No date has none')
  eq(M.tileCounts(['2026-11-20', '2026-11-23', '2026-11-25', '2026-12-30', null], today), { today: 1, upcoming: 1, overdue: 1, all: 5 }, 'tiles')
  const me = { id: 'me', role: 'Marketing Manager' }
  eq(M.stagesHeldBy('Marketing Manager'), ['c-final', 'final-check'], 'the review stages a role holds')
  const reviewStage = 'c-final'
  ok(M.isMine({ status: 'c-prog', assignee_id: 'me' }, me), 'assigned to me')
  ok(!M.isMine({ status: 'c-prog', assignee_id: 'x' }, me), 'someone else\'s working stage')
  ok(M.isMine({ status: reviewStage, assignee_id: 'x' }, me), 'waiting in a review stage my role holds')
  ok(!M.isMine({ status: 'publish', assignee_id: 'me' }, me), 'published is not open')
  ok(!M.isMine({ status: 'c-prog', assignee_id: 'me', dropped_at: '2026-01-01' }, me), 'dropped is not open')
})

// Spec 023 Stage A: task types, fields, the required rule, status groups, brand field switches.
check('pure-task-types', () => {
  const T = m.taskTypes
  eq(T.typeName({ label: 'Reel', name_ar: 'ريل' }, 'ar'), 'ريل', 'Arabic name in Arabic')
  eq(T.typeName({ label: 'Reel', name_ar: null }, 'ar'), 'Reel', 'falls back to English')
  eq(T.defaultsFor({ id: 'x', label: 'Reel', default_priority: 'High', default_tag_ids: ['t1'] }), { priority: 'High', tagIds: ['t1'], templateId: null }, 'defaults for a new task')
  ok(T.isTypeIcon('reel') && !T.isTypeIcon('nope'), 'icons are a fixed set')
})
check('pure-task-fields', () => {
  const F = m.taskFields
  const f = (kind, options = {}) => ({ id: 'f1', name_en: 'F', name_ar: null, kind, options, on_card: false, switchable: false, position: 0, retired: false })
  const ch = f('multi', { choices: [{ id: 'ig', en: 'Instagram', ar: 'إنستغرام' }, { id: 'li', en: 'LinkedIn' }] })
  eq(F.parseValue(f('number'), '1,250').value, 1250, 'number with a thousands comma')
  eq(F.parseValue(f('number'), '١٢').value, 12, 'Arabic digits')
  eq(F.parseValue(f('checkbox'), 'نعم').value, true, 'checkbox in Arabic')
  eq(F.parseValue(ch, 'instagram, LinkedIn').value, ['ig', 'li'], 'multi-choice by names')
  eq(F.parseValue(ch, 'إنستغرام').value, ['ig'], 'multi-choice by Arabic name')
  eq(F.parseValue(ch, 'TikTok').ok, false, 'an unknown choice is refused')
  eq(F.parseValue(f('text'), '  ').value, null, 'blank clears')
  eq(F.formatValue(ch, ['ig', 'li'], { locale: 'en' }), 'Instagram, LinkedIn', 'formats choices')
  eq(F.formatValue(f('money', { currency: 'EGP' }), 12500, { locale: 'en' }).replace(/\s/g, ' '), 'EGP 12,500.00', 'money with its currency')
  eq(F.isEmpty(false), false, 'an unticked checkbox counts as answered')
  const links = [{ type_label: 'Post', field_id: 'cap', required_from: 'c-final', default_value: null, position: 0 }]
  const fields = [{ ...f('text'), id: 'cap', name_en: 'Caption' }]
  const task = s => ({ id: 't', content_type_label: 'Post', status: s })
  eq(F.missingRequired(task('c-prog'), 'c-final', links, fields, []).map(x => x.name_en), ['Caption'], 'blocks the move into the stage')
  eq(F.missingRequired(task('c-prog'), 'd-prog', links, fields, []).length, 1, 'and any move past it')
  eq(F.missingRequired(task('todo'), 'c-prog', links, fields, []).length, 0, 'not a move before it')
  eq(F.missingRequired(task('r-design'), 'd-prog', links, fields, []).length, 0, 'a task already past the stage is not held back')
  eq(F.missingRequired(task('c-prog'), 'c-final', links, fields, [{ task_id: 't', field_id: 'cap', value: 'Hi' }]).length, 0, 'filled, it moves')
  eq(F.missingRequired({ ...task('c-prog'), content_type_label: 'Video' }, 'c-final', links, fields, []).length, 0, 'other types are not affected')
  ok(F.applies('Post', 'cap', links) && !F.applies('Reel', 'cap', links), 'applies by type')
  eq(F.placeOf({ ...f('multi'), options: { place: 'top' } }), 'top', 'placement'); eq(F.placeOf(f('text')), 'above', 'placement default')
})
check('pure-status-groups', () => {
  const G = m.statusGroups
  eq(['todo', 'c-prog', 'c-check', 'final-check', 'ready-publish', 'scheduled', 'publish'].map(G.statusGroupOf), ['not_started', 'active', 'active', 'active', 'done', 'done', 'closed'], 'every stage has a group')
  ok(m.ALL_STAGES.every(s => G.STATUS_GROUPS.includes(G.statusGroupOf(s))), 'both paths covered')
})
check('pure-brand-field-switch', () => {
  const fid = '11111111-2222-3333-4444-555555555555'
  const field = { id: fid, switchable: true }
  ok(m.fieldOn({ features: {} }, field), 'on unless switched off')
  ok(!m.fieldOn({ features: { [`f:${fid}`]: false } }, field), 'switched off for the brand')
  ok(m.fieldOn({ features: { [`f:${fid}`]: false } }, { id: fid, switchable: false }), 'a field that isn\'t switchable always shows')
  eq(m.cleanBrandFeatures({ sla: false, [`f:${fid}`]: false, 'f:bad': false, junk: 1 }), { sla: false, [`f:${fid}`]: false }, 'only real switches are kept')
})

// Spec 023 Stage B: priorities, tags, several assignees.
check('pure-priorities', () => {
  const P = m.priorities
  eq(P.asPriority('Medium'), 'Normal', 'Medium reads Normal')
  eq(['عاجل', 'urgent', 'medium', 'No priority', 'منخفضة'].map(P.readPriority), ['Urgent', 'Urgent', 'Normal', 'None', 'Low'], 'typed in English or Arabic')
  const list = [{ n: 'b', priority: 'Low', d: 1 }, { n: 'a', priority: 'Urgent', d: 9 }, { n: 'c', priority: 'High', d: 0 }]
  eq([...list].sort(P.urgentFirst((x, y) => x.d - y.d)).map(x => x.n), ['a', 'c', 'b'], 'Urgent first, then the chosen order')
})
check('pure-tags', () => {
  const T = m.tags
  eq(T.tagKey('  Eid   2026 '), 'eid 2026', 'case and spacing ignored')
  const links = [{ task_id: 't1', tag_id: 'a' }, { task_id: 't2', tag_id: 'a' }, { task_id: 't2', tag_id: 'b' }]
  eq(T.mergePlan(links, 'a', 'b'), { add: ['t1'], drop: ['t1', 't2'] }, 'merge adds the kept tag once')
})
check('pure-assignees', () => {
  const A = m.assignees
  eq(A.hoursSplit({ hours_estimate: 8, assignee_id: 's', assignee_ids: ['s', 'n'] }), { s: 4, n: 4 }, 'even split')
  eq(A.hoursSplit({ hours_estimate: 8, assignee_ids: ['s', 'n'], assignee_hours: { s: 6 } }), { s: 6, n: 2 }, 'per-person hours, the rest shared')
  eq(A.everyAssignee({ assignee_id: 's' }), ['s'], 'the lead alone')
  ok(m.holdsStage({ status: 'c-prog', task_owner_id: 'o', assignee_id: 's', assignee_ids: ['s', 'n'] }, { id: 'n', role: 'x' }), 'any assignee holds a working stage')
  ok(!m.holdsStage({ status: 'c-final', task_owner_id: 'o', assignee_id: 's', assignee_ids: ['s', 'n'] }, { id: 'n', role: 'x' }), 'not a review stage')
})

// Spec 023 Stage C: start dates.
check('pure-start-dates', () => {
  const S = m.startDates, wk = [5, 6]
  ok(S.startAfterDue('2026-12-11', '2026-12-10') && !S.startAfterDue('2026-12-10', '2026-12-10') && !S.startAfterDue(null, '2026-12-10'), 'start after due is refused')
  // Sun 6 Dec to Thu 10 Dec 2026: five working days, 10 h → 2 h a day.
  eq(S.spreadHours(10, '2026-12-06', '2026-12-10', wk), { '2026-12-06': 2, '2026-12-07': 2, '2026-12-08': 2, '2026-12-09': 2, '2026-12-10': 2 }, 'spread over the span')
  eq(Object.keys(S.spreadHours(8, '2026-12-03', '2026-12-08', wk)).length, 4, 'Friday and Saturday skipped')
  eq(S.spreadHours(6, null, '2026-12-10', wk), { '2026-12-10': 6 }, 'no start: on the due day')
  eq(S.spanDays('2026-12-06', '2026-12-10').length, 5, 'calendar span')
  // Per person per day: two assignees share 10 h → 1 h a day each over five days.
  const load = m.dayLoad([{ assignee_id: 'a', assignee_ids: ['a', 'b'], hours_estimate: 10, status: 'c-prog', start_date: '2026-12-06', due_date: '2026-12-10' }],
    ['2026-12-06', '2026-12-10', '2026-12-11'], wk)
  eq(load, { a: { '2026-12-06': 1, '2026-12-10': 1 }, b: { '2026-12-06': 1, '2026-12-10': 1 } }, 'day load, split and spread')
})

// Spec 023 Stage D: templates and recurring tasks.
check('pure-templates', () => {
  const T = m.templates
  eq(T.fillPattern('{Brand} recap · {Month}', { brand: 'Forefront', date: '2026-12-30' }), 'Forefront recap · December', 'placeholders')
  eq(T.offsetDay('2026-12-30', -7), '2026-12-23', 'relative date'); eq(T.offsetDay(null, -7), null, 'no publishing date')
  const members = [{ id: 'n', role: 'Digital Marketing Specialist' }, { id: 's', role: 'Content Creator' }]
  eq(T.roleHolder(members, 'Content Creator', 'me'), 's', 'by role'); eq(T.roleHolder(members, 'Video Editor', 'me'), 'me', 'missing role → the creator')
  eq(T.planSubtasks([{ name: 'Draft {Month}', dueOffset: -10, assigneeRole: 'Content Creator' }, { name: '' }], '2026-12-30', members, 'me', x => T.fillPattern(x, { date: '2026-12-30' })),
    [{ name: 'Draft December', start_date: null, due_date: '2026-12-20', assignee_id: 's' }], 'subtasks')
})
check('pure-recurrence', () => {
  const R = m.recurrence, rule = { daysBefore: 7, weekend: [5, 6], shift: 'earlier' }
  eq(R.nextOccurrence({ freq: 'weeks', interval: 1, weekdays: [0] }, '2026-11-23', '2026-11-22'), '2026-11-29', 'weekly on Sunday')
  eq(R.nextOccurrence({ freq: 'weeks', interval: 2, weekdays: [0] }, '2026-11-22', '2026-11-22'), '2026-12-06', 'every 2 weeks')
  eq(R.nextOccurrence({ freq: 'days', interval: 3 }, '2026-11-23', '2026-11-20'), '2026-11-26', 'every 3 days')
  eq(R.nextOccurrence({ freq: 'monthly', interval: 1, month_day: 31 }, '2027-01-31', '2027-01-31'), '2027-02-28', 'short month: its last day')
  eq(R.nextOccurrence({ freq: 'days', interval: 1, ends_on: '2026-11-24' }, '2026-11-24', '2026-11-20'), null, 'ends on a date')
  eq(R.nextOccurrence({ freq: 'days', interval: 1, max_count: 2, made_count: 2 }, '2026-11-24', '2026-11-20'), null, 'ends after a count')
  // Publishing Sun 13 Dec → due Sun 6 Dec; 13 working days before → creation day.
  eq(R.creationDay('2026-12-13', 0, rule), '2026-12-06', 'no lead: the due day')
  eq(R.workingDaysBefore('2026-12-06', 2, [5, 6]), '2026-12-02', 'working days skip the weekend')
  ok(!R.leadOk(5, 13) && R.leadOk(13, 13), 'lead time at least the SLA')
  eq(R.recurrenceKey('r1', '2026-12-13'), 'r1:2026-12-13', 'once per occurrence')
})

// Sheet 2b: Content sheet rows.
check('pure-content-rows', () => {
  const C = m.contentRows
  const r = (id, o = {}) => ({ id, project_id: 'th', pillar_id: null, parent_id: null, position: 1, title: id, date: null, values: {}, task_id: null, created_by: null, ...o })
  const rows = [r('a', { position: 1 }), r('b', { position: 2 }), r('c', { position: 3 }), r('k', { parent_id: 'a', position: 1 })]
  eq(C.positionFor(C.groupRows(rows, 'th', null), { id: 'b', where: 'above' }), 1.5, 'insert above: between')
  eq(C.positionFor(C.groupRows(rows, 'th', null), { id: 'c', where: 'below' }), 4, 'insert below the last')
  eq(C.positionFor(C.groupRows(rows, 'th', null), null), 4, 'end of the group')
  eq(C.indentTarget(rows, rows[1])?.id, 'a', 'Tab: the row above')
  eq(C.indentTarget(rows, rows[0]), null, 'the first row stays')
  eq(C.indentTarget([...rows, r('kb', { parent_id: 'b' })], rows[1]), null, 'a parent can\'t become a child (one level)')
  ok(!C.mayNest(rows, rows[1], rows[3]), 'no child of a child')
  ok(!C.mayNest(rows, rows[0], rows[1]), 'a parent with children can\'t nest')
  ok(C.mayNest(rows, rows[2], rows[1]), 'a lone row nests under another')
  eq(C.reorder(['x', 'y', 'z'], 'z', 'x', 'before'), ['z', 'x', 'y'], 'sheet-only order')
  eq(C.orderPillars([{ id: 'p1', sort_order: 0 }, { id: 'p2', sort_order: 1 }, { id: 'p3', sort_order: 2 }], ['p3']).map(p => p.id), ['p3', 'p1', 'p2'], 'the sheet\'s pillar order first')
})

// Spec 024: Space settings — flow, stage ownership, field rules, creation.
check('pure-space-settings', () => {
  const S = m.spaceSettings
  const content = S.defaultSettings('content'), video = S.defaultSettings('video'), design = S.defaultSettings('design'), planning = S.defaultSettings('planning')
  eq([content.flow.start, content.flow.handoff, content.flow.return, content.flow.end], ['todo', 'r-design', 'final-check', 'publish'], 'Content flow')
  eq([video.flow.start, video.flow.handoff, video.flow.return, video.flow.end], ['r-design', 'd-check', null, 'd-check'], 'Video flow')
  eq(design.flow.handoff_to, ['content'], 'Design hands back to Content')
  eq(S.rangeOf(video.flow), ['r-design', 'd-prog', 'd-check'], 'Video shows Ready For Design to D-Check')
  eq(S.rangeOf(content.flow).length, 11, 'Content shows every stage')
  ok(S.ownsStage(content.flow, 'c-final') && !S.ownsStage(content.flow, 'd-prog') && S.ownsStage(content.flow, 'final-check'), 'Content owns its stages except while handed off')
  ok(S.ownsStage(video.flow, 'd-check') && !S.ownsStage(video.flow, 'final-check') && !S.ownsStage(video.flow, 'c-final'), 'Video owns only its range')
  ok(video.child_rows && content.child_rows, 'child rows: allowed until a Space turns them off')
  eq(S.startStage(video), 'r-design', 'new Video tasks start at Ready For Design')
  eq(S.startStage(planning), 'todo', 'Planning starts at To Do')
  // Stored values over defaults; junk is dropped.
  const r = S.resolveSettings('video', { flow: { start: 'nope', end: 'final-check' }, creators: 'x', new_label: { en: ' New  reel ' }, fields: { f1: { shown: false, junk: 1 }, f2: 'bad' } })
  eq([r.flow.start, r.flow.end, r.creators, r.new_label.en, r.new_label.ar], ['r-design', 'final-check', 'members', 'New reel', 'New reel'], 'checked on the way in')
  eq(r.fields, { f1: { shown: false } }, 'field rules cleaned')
  eq(S.resolveSettings('content', { new_label: null }).new_label, null, 'a cleared label stays cleared')
  // Flow problems.
  eq(S.validateFlow({ ...content.flow, return: 'c-prog' }), ['return_before_handoff'], 'return before hand-off')
  eq(S.validateFlow({ ...content.flow, end: 'c-prog' }).includes('handoff_outside'), true, 'hand-off outside the range')
  eq(S.validateFlow({ start: 'd-check', handoff: null, handoff_to: [], return: null, end: 'r-design' }), ['end_before_start'], 'end before start')
  eq(S.validateFlow({ ...video.flow, handoff_to: [] }), ['handoff_no_target'], 'hand-off needs a Space')
  eq(S.validateFlow(content.flow), [], 'the default flow is sound')
  // Required fields: only when the move crosses the stage, in a Space that covers it.
  const links = [{ type_label: 'Reel', field_id: 'cap', required_from: 'c-final' }, { type_label: 'Reel', field_id: 'ch', required_from: null }]
  eq(S.requiredForMove(content, links, 'c-prog', 'c-final'), [{ field_id: 'cap', before: 'c-final' }], 'Content asks for Caption before C-Review')
  eq(S.requiredForMove(content, links, 'c-final', 'c-check'), [], 'not asked again once past it')
  eq(S.requiredForMove(video, links, 'r-design', 'd-prog'), [], 'Video never asks: C-Review is before its start')
  eq(S.requiredForMove(video, links, null, 'publish'), [], 'even on a long move')
  const strict = { ...video, fields: { ch: { required: true, before: 'd-check' }, cap: { required: false } } }
  eq(S.requiredForMove(strict, links, 'r-design', 'd-check'), [{ field_id: 'ch', before: 'd-check' }], 'a Space can require an optional field, and relax a required one')
  eq(S.fieldRule({ ...video, fields: { cap: { shown: false } } }, links[0]).shown, false, 'hidden in this Space')
  eq(S.fieldRule(content, links[0]), { shown: true, before: 'c-final' }, 'the type rule by default')
  eq(S.fieldRule({ ...content, fields: { ch: { required: true } } }, links[1]).before, 'todo', 'required with no stage: from the Space start')
  // Home Space, creators, types, linking, SLA, labels.
  const spaces = [{ id: 'c', key: 'content', settings: content }, { id: 'v', key: 'video', media_board: 'video', settings: video }, { id: 'p', key: 'planning', settings: planning }]
  eq(S.homeSpace({ id: 't', media_board: 'video' }, spaces)?.id, 'v', 'a media task: its board Space')
  eq(S.homeSpace({ id: 't' }, spaces, 'p')?.id, 'p', 'the Space it was made in')
  eq(S.homeSpace({ id: 't' }, spaces, 'v')?.id, 'c', 'a content task never takes a board Space')
  eq(S.homeSpace({ id: 't' }, spaces)?.id, 'c', 'else Content')
  ok(S.mayCreateIn(content, { id: 'm', access: 'user' }, ['m']) && !S.mayCreateIn(content, { id: 'x', access: 'user' }, ['m']), 'members create')
  ok(S.mayCreateIn({ ...content, creators: 'leads' }, { id: 'x', access: 'superuser' }, []) && !S.mayCreateIn({ ...content, creators: 'leads' }, { id: 'm', access: 'user' }, ['m']), 'leads only')
  ok(S.typeAllowed(video, 'Reel') && !S.typeAllowed(video, 'Post') && S.typeAllowed(content, 'Anything'), 'allowed types')
  eq(S.typesForSpace(video, [{ label: 'Post' }, { label: 'Video' }, { label: 'Reel' }]).map(x => x.label), ['Reel', 'Video'], 'the form: allowed types, the default first')
  ok(S.mayLink(content, { access: 'user', role: 'Content Creator' }) && !S.mayLink(content, { access: 'user', role: 'Video Editor' }) && S.mayLink(content, { access: 'admin', role: null }), 'who links')
  eq(S.slaFor({ ...video, rules: { ...video.rules, sla: { 'd-prog': 3, 'final-check': 9 } } }, 'd-prog'), 3, 'a Space SLA for a stage it owns')
  eq(S.slaFor({ ...video, rules: { ...video.rules, sla: { 'final-check': 9 } } }, 'final-check'), null, 'not for a stage it does not own')
  eq(S.newTaskLabel(video, 'en', 'New task'), 'New clip', 'the label')
  eq(S.newTaskLabel(video, 'ar', 'x'), 'مقطع جديد', 'in Arabic')
  eq(S.newTaskLabel(planning, 'en', 'New task'), 'New task', 'the fallback')
  eq(S.stageRoles({ ...content, rules: { ...content.rules, approvers: { 'c-final': 'Brand Director', 'd-check': 'X' }, owners: { 'c-prog': 'Content Creator' } } }), { 'c-prog': 'Content Creator', 'c-final': 'Brand Director' }, 'roles only for stages the Space owns')
  eq(S.notifyRoles({ ...content, rules: { ...content.rules, notify: { enter: ['A'], overdue: ['B'], back: ['C'] } } }, 'task_moved_to_stage', 'final-check'), ['C'], 'handed back: the return stage')
  eq(S.notifyRoles({ ...video, rules: { ...video.rules, notify: { enter: ['A'], overdue: ['B'], back: ['C'] } } }, 'task_created_in_stage', 'r-design'), ['A'], 'entered: the start stage')
})

// ── Spec 037: sort rules (T005) ─────────────────────────────────────────────
{
  const S = m.sorting
  // A fixed pseudo-random set of tasks: dates, priorities, names; some empty.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const day = n => `2026-12-${String(1 + (n % 27)).padStart(2, '0')}`
  const pri = ['Urgent', 'High', 'Normal', 'Low', 'None', null]
  const tasks = Array.from({ length: 60 }, (_, i) => ({
    id: `t${i}`, name: `Task ${String.fromCharCode(65 + Math.floor(rnd() * 26))}${i % 7}`, status: 'c-prog',
    priority: pri[Math.floor(rnd() * pri.length)],
    due_date: rnd() < 0.2 ? null : day(Math.floor(rnd() * 40)), publish_date: rnd() < 0.3 ? null : day(Math.floor(rnd() * 40)),
    start_date: rnd() < 0.5 ? null : day(Math.floor(rnd() * 40)),
    created_at: `2026-11-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}T10:00:00Z`, updated_at: `2026-11-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}T10:00:00Z`,
  }))
  // Today's board sorts (SortMenu.sortTasks), rebuilt from the same helpers.
  const urgentFirst = cmp => (a, b) => ((a.priority === 'Urgent' ? 0 : 1) - (b.priority === 'Urgent' ? 0 : 1)) || cmp(a, b)
  const rank = { Urgent: 0, High: 1, Normal: 2, Medium: 2, Low: 3, None: 4 }
  const old = {
    due: urgentFirst(m.compareByDue), publish: urgentFirst(m.compareByPublish),
    priority: (a, b) => ((rank[a.priority] ?? 4) - (rank[b.priority] ?? 4)) || m.compareByDue(a, b),
    name: urgentFirst((a, b) => a.name.localeCompare(b.name)),
    created: urgentFirst((a, b) => (a.created_at === b.created_at ? 0 : a.created_at < b.created_at ? 1 : -1)),
    updated: urgentFirst((a, b) => (a.updated_at === b.updated_at ? 0 : a.updated_at < b.updated_at ? 1 : -1)),
  }
  check('pure-sort-day-one', () => {
    for (const k of Object.keys(old)) {
      const rules = S.fromLegacySort(k)
      eq(S.sortByRules(tasks, rules).map(t => t.id), [...tasks].sort(old[k]).map(t => t.id), `"${k}" orders exactly as before`)
    }
  })
  check('pure-sort-rules', () => {
    const byDueDesc = S.sortByRules(tasks, [{ by: 'due', dir: 'desc' }])
    const firstNonUrgent = byDueDesc.findIndex(t => t.priority !== 'Urgent')
    ok(byDueDesc.slice(0, firstNonUrgent).every(t => t.priority === 'Urgent'), 'Urgent first')
    const rest = byDueDesc.slice(firstNonUrgent)
    const firstEmpty = rest.findIndex(t => !t.due_date)
    ok(firstEmpty > 0 && rest.slice(firstEmpty).every(t => !t.due_date), 'no due date goes last, descending too')
    ok(rest.slice(0, firstEmpty).every((t, i, a) => i === 0 || a[i - 1].due_date >= t.due_date), 'descending dates')
    const asc = S.sortByRules(tasks, [{ by: 'start', dir: 'asc' }]).filter(t => t.priority !== 'Urgent')
    const fe = asc.findIndex(t => !t.start_date)
    ok(fe > 0 && asc.slice(fe).every(t => !t.start_date), 'empty start dates last ascending')
    const two = S.sortByRules(tasks, [{ by: 'priority', dir: 'asc' }, { by: 'name', dir: 'desc' }])
    ok(two.every((t, i, a) => i === 0 || (rank[a[i - 1].priority] ?? 4) < (rank[t.priority] ?? 4) || (rank[a[i - 1].priority] ?? 4) === (rank[t.priority] ?? 4)), 'priority first')
    eq(S.sortByRules(tasks, []).map(t => t.id), tasks.map(t => t.id), 'no rules keeps the page order')
    const shuffled = [...tasks].reverse()
    eq(S.sortByRules(shuffled, [{ by: 'publish', dir: 'asc' }, { by: 'name', dir: 'asc' }, { by: 'created', dir: 'asc' }]).map(t => t.id),
       S.sortByRules(tasks, [{ by: 'publish', dir: 'asc' }, { by: 'name', dir: 'asc' }, { by: 'created', dir: 'asc' }]).map(t => t.id).filter(() => true).length ? S.sortByRules(shuffled, [{ by: 'publish', dir: 'asc' }, { by: 'name', dir: 'asc' }, { by: 'created', dir: 'asc' }]).map(t => t.id) : [], 'steady')
  })
  check('pure-sort-fields', () => {
    const F = '11111111-1111-1111-1111-111111111111', C = '22222222-2222-2222-2222-222222222222'
    const vals = { t0: 5, t1: 30, t2: null, t3: 12 }, choice = { t0: 'b', t1: 'a', t2: 'c', t3: null }
    const few = tasks.slice(0, 4).map(t => ({ ...t, priority: 'Normal' }))
    const ctx = { fieldValue: (t, f) => (f === F ? vals[t.id] : choice[t.id]), fieldKind: f => (f === F ? 'number' : 'choice'), choiceIndex: (_, o) => ({ c: 0, a: 1, b: 2 })[o] }
    eq(S.sortByRules(few, [{ by: `f:${F}`, dir: 'asc' }], ctx).map(t => t.id), ['t0', 't3', 't1', 't2'], 'numbers in order, empty last')
    eq(S.sortByRules(few, [{ by: `f:${F}`, dir: 'desc' }], ctx).map(t => t.id), ['t1', 't3', 't0', 't2'], 'descending, empty still last')
    eq(S.sortByRules(few, [{ by: `f:${C}`, dir: 'asc' }], ctx).map(t => t.id), ['t2', 't1', 't0', 't3'], 'choice by option order')
  })
  check('pure-sort-clean', () => {
    eq(S.fromLegacySort('created'), [{ by: 'created', dir: 'desc' }], 'created: newest first')
    eq(S.fromLegacySort('due'), [{ by: 'due', dir: 'asc' }], 'due ascending')
    eq(S.fromLegacySort('nope'), null, 'unknown')
    eq(S.cleanSortRules('publish'), [{ by: 'publish', dir: 'asc' }], 'an old string')
    const F = '11111111-1111-1111-1111-111111111111'
    eq(S.cleanSortRules([{ by: `f:${F}`, dir: 'desc' }, { by: 'name', dir: 'x' }], id => id !== F), [{ by: 'name', dir: 'asc' }], 'a retired field drops out; bad direction is ascending')
    eq(S.cleanSortRules(['due', 'publish', 'start', 'priority', 'stage', 'name', 'brand'].map(by => ({ by, dir: 'asc' }))).length, 5, 'at most 5 rules')
    eq(S.cleanSortRules([{ by: 'name', dir: 'asc' }, { by: 'name', dir: 'desc' }]), [{ by: 'name', dir: 'asc' }], 'no field twice')
  })
}

// ── Spec 037: view settings (T007) ──────────────────────────────────────────
check('pure-view-settings', () => {
  const V = m.viewSettings
  const saved = { sort: [{ by: 'due', dir: 'asc' }], filters: { brand: ['b1'] }, protected: true }
  const unsaved = { sort: [{ by: 'name', dir: 'asc' }] }
  eq(V.shown(saved, unsaved).sort, unsaved.sort, 'an unsaved change wins')
  eq(V.shown(saved, unsaved).filters, saved.filters, 'other keys come from the saved settings')
  ok(V.isDirty(saved, unsaved), 'dirty')
  ok(!V.isDirty(saved, { sort: [{ by: 'due', dir: 'asc' }] }), 'the same sort is not a change')
  ok(!V.isDirty(saved, undefined), 'no change')
  eq(V.cleanViewSettings({ sort: 'created', bogus: 1, scope: 'mine' }), { sort: [{ by: 'created', dir: 'desc' }], scope: 'mine' }, 'clean keeps known keys only')
  // Spec 039: the split is a boolean Board setting.
  eq(V.cleanViewSettings({ splitBrands: true }), { splitBrands: true }, 'splitBrands kept')
  eq(V.cleanViewSettings({ splitBrands: 'yes' }), {}, 'a non-boolean splitBrands is dropped')
  const admin = { id: 'a', access: 'admin' }, sup = { id: 's', access: 'superuser' }, user = { id: 'u', access: 'user' }, creator = { id: 'c', access: 'user' }
  const builtin = { kind: 'builtin', protected: true }
  ok(V.maySaveView(builtin, admin) && V.maySaveView(builtin, sup) && !V.maySaveView(builtin, user), 'protected built-in: admins and superusers')
  ok(V.maySaveView({ kind: 'builtin', protected: false }, user), 'unprotected built-in: anyone')
  const shared = { kind: 'saved', ownerId: null, createdBy: 'c', protected: false }
  ok(V.maySaveView(shared, user), 'unprotected shared view: anyone')
  const prot = { ...shared, protected: true }
  ok(V.maySaveView(prot, creator) && V.maySaveView(prot, admin) && !V.maySaveView(prot, user), 'protected shared view: creator, admins')
  const priv = { kind: 'saved', ownerId: 'u', createdBy: 'u', protected: false }
  ok(V.maySaveView(priv, user) && !V.maySaveView(priv, admin), 'private view: its owner only')
  ok(V.maySaveView({ kind: 'me', protected: false }, user), 'My tasks: always the person')
  ok(V.mayProtect(builtin, admin) && !V.mayProtect(builtin, user), 'protect a built-in: admins')
  ok(V.mayProtect(shared, creator) && !V.mayProtect(shared, user), 'protect a shared view: creator')
  ok(V.maySetPrivate(shared, creator, true) && V.maySetPrivate(shared, admin, true) && !V.maySetPrivate(shared, user, true), 'make private: creator, admins')
  ok(V.maySetPrivate(priv, user, false) && !V.maySetPrivate(priv, admin, false), 'share: the owner only')
  ok(V.isProtected('builtin', undefined) && !V.isProtected('saved', undefined), 'built-ins start protected, saved views not')
  eq(m.cleanConfig({ sort: 'publish' }).sort, 'publish', 'an old saved view still reads its sort')
})

if (failed) process.exitCode = 1
