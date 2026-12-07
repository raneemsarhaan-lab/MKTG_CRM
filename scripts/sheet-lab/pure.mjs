// Pure checks for the sheet's helpers (spec 008 T014, T020, T040, T042), run in
// Node before the browser scenarios. Imports the bundle build.sh writes to
// out/pure.mjs; `root` is the repository, for the file checks.
import fs from 'node:fs'
import path from 'node:path'

export async function runPure(bundle, root) {
  const h = await import(bundle)
  const results = []
  const check = (id, fn) => { try { fn(); results.push({ id, ok: true }) } catch (e) { results.push({ id, ok: false, error: e.message }) } }
  const eq = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }

  check('pure-file-names', () => {
    for (const f of h.FILE_NAMES) {
      const p = h.parseClipFileName(f)
      if (!p) throw new Error(`not read: ${f}`)
      if (!(p.out_ms > p.in_ms)) throw new Error(`out before in: ${f}`)
    }
    eq(h.parseClipFileName('04_IMG_0293_2m20.2s-3m49.0s.mp4'), { clip_no: 4, source: 'IMG_0293', in_ms: 140200, out_ms: 229000 }, 'clip 4')
    eq(h.parseClipFileName('30_IMG_0296_6m12.4s-7m20.9s.mp4'), { clip_no: 30, source: 'IMG_0296', in_ms: 372400, out_ms: 440900 }, 'clip 30')
    eq(h.parseClipFileName('7_Cam A_take 2_0m05s-1m00s.MOV'), { clip_no: 7, source: 'Cam A_take 2', in_ms: 5000, out_ms: 60000 }, 'spaces, underscores, capitals')
    eq(h.parseClipFileName('05_IMG_0293_5m06.8s-3m56.1s.mp4'), null, 'out before in is not a clip')
    eq(h.parseClipFileName('05_IMG_0293_3m56.1s-5m06.8s.avi'), null, 'other extensions are not clips')
    eq(h.parseClipFileName('Keeping Strategy on Track'), null, 'a title is not a file name')
    eq(h.fileNameKey(' 04_IMG.MP4 '), '04_img.mp4', 'compared ignoring case and spaces')
  })

  check('pure-allowed-stages', () => {
    // The rule setTaskStage had inline before spec 008, written out independently to check allowedStages, with
    // QA 26 Nov 2026 (owner, F06): someone who isn't an admin or superuser moves back freely, but forward only up
    // to and including the next approval stage (a stage held by a reviewer's role), never past it.
    const old = (task, member, to) => {
      const path = task.nine_stage ? h.NINE_STAGE : h.EIGHT_STAGE
      if (!path.includes(to) || to === task.status) return false
      if (member.access === 'admin' || member.access === 'superuser') return true
      const meta = h.STAGE_META[task.status]
      const own = !meta.owner_role ? task.assignee_id === member.id || task.task_owner_id === member.id : meta.owner_role === member.role
      if (!own) return false
      const at = path.indexOf(task.status), i = path.indexOf(to)
      if (i < at) return true
      return !path.slice(at + 1, i).some(s => h.STAGE_META[s].owner_role)
    }
    const stages = Object.keys(h.STAGE_META)
    let n = 0
    for (const nine of [false, true]) {
      const path = nine ? h.NINE_STAGE : h.EIGHT_STAGE
      for (const status of path) {
        for (const member of h.MEMBERS) {
          for (const assignee of [null, 'lina', member.id]) {
            for (const dropped of [null, '2026-11-01T00:00:00Z']) {
              const task = { status, nine_stage: nine, task_owner_id: 'sara', assignee_id: assignee, dropped_at: dropped }
              const got = h.allowedStages(task, member)
              for (const to of stages) {
                n++
                const want = !dropped && old(task, member, to)
                if (got.includes(to) !== want) throw new Error(`${member.id} ${status}→${to} nine=${nine} assignee=${assignee} dropped=${!!dropped}: ${!want}`)
              }
            }
          }
        }
      }
    }
    if (n < 5000) throw new Error(`only ${n} combinations`)
  })

  check('pure-time', () => {
    eq(h.formatClipTime(140200), '2:20.2', 'm:ss.s')
    eq(h.formatClipTime(5000), '0:05.0', 'pads seconds')
    eq(h.formatClipTime(null), '', 'blank')
    eq(h.formatClipTime(59999), '1:00.0', 'rounds up a minute')
    eq(h.parseClipTime('2:20.2'), 140200, 'm:ss.s')
    eq(h.parseClipTime('02:20'), 140000, 'mm:ss')
    eq(h.parseClipTime('2m20.2s'), 140200, 'XmY.Ys')
    eq(h.parseClipTime('140.2'), 140200, 'seconds')
    eq(h.parseClipTime('1:02:03'), 3723000, 'hours')
    eq(h.parseClipTime('2,5'), 2500, 'decimal comma')
    eq(h.parseClipTime(''), undefined, 'empty clears')
    eq(h.parseClipTime('soon'), null, 'unreadable')
    eq(h.parseClipTime('2:75'), null, 'seconds over 59')
    eq(h.formatLength(940000), '15m 40s', 'summary length')
    eq(h.formatLength(3900000), '1h 05m', 'over an hour')
    eq(h.clipLength(1000, 500), null, 'no negative lengths')
  })

  check('pure-rows', () => {
    const tasks = h.makeTasks()
    const rows = h.buildRows(tasks, { videoId: 'v1', mine: false, showDropped: true, me: 'raneem', collapsed: new Set(), drafts: [] })
    eq(rows[0].key, 'v:v1', 'video first')
    const clips = rows.filter(r => r.kind === 'clip')
    eq(clips.length, 14, 'every child of the video, with or without details')
    const nos = clips.map(r => r.task.clip?.clip_no ?? null)
    eq(nos, [4, 5, 8, 9, 11, 12, 13, 13, 14, 18, 22, 23, 28, null], 'clip order, repeats by when added, no number last')
    eq(clips[6].task.id, 'c07', 'the first 13 before its re-cut')
    eq(rows.at(-1).kind, 'add', '+ Clip ends the group')
    eq(rows.map(r => r.n).filter(Boolean), Array.from({ length: 15 }, (_, i) => i + 1), 'row numbers')
    const noDropped = h.buildRows(tasks, { videoId: 'v1', mine: false, showDropped: false, me: 'raneem', collapsed: new Set(), drafts: [] })
    eq(noDropped.filter(r => r.kind === 'clip').length, 13, 'Show dropped off hides the dropped clip')
    const mine = h.buildRows(tasks, { videoId: 'v1', mine: true, showDropped: true, me: 'lina', collapsed: new Set(), drafts: [] })
    eq(mine[0].kind, 'video', 'the video row stays with Mine')
    eq(mine.filter(r => r.kind === 'clip').map(r => r.task.id), ['c01', 'c02', 'c05', 'c07'], "Mine: Lina's clips")
    const collapsed = h.buildRows(tasks, { videoId: 'v1', mine: false, showDropped: true, me: 'raneem', collapsed: new Set(['v1']), drafts: [] })
    eq(collapsed.map(r => r.kind), ['video'], 'collapsed shows the video row only')
    const all = h.videosWithClips(tasks)
    eq(all.map(g => g.video.id), ['v1', 'v2'], 'videos with clips, most recently worked on first; none without clips')
  })

  check('pure-summary', () => {
    const tasks = h.makeTasks()
    const s = h.summarise(h.clipsOf(tasks, 'v1'))
    // Counted by hand from fixtures.ts: 14 children, 1 dropped.
    eq(s.clips, 13, 'clips (dropped excluded)')
    eq(s.dropped, 1, 'dropped')
    eq(s.published, 3, 'published')
    eq(s.noLink, 1, 'published without a link')
    eq(s.editing, 5, 'r-design, d-prog ×2, d-check, final-check')
    const total = h.clipsOf(tasks, 'v1').filter(c => !c.dropped_at && c.clip).reduce((a, c) => a + (c.clip.out_ms - c.clip.in_ms), 0)
    eq(s.totalMs, total, 'total length')
  })

  check('pure-paste', () => {
    const text = [
      '30_IMG_0296_6m12.4s-7m20.9s.mp4\tStrategy Is a Daily Habit\thttps://drive.google.com/file/d/x',
      '04_IMG_0293_2m20.2s-3m49.0s.mp4\tKeeping Strategy on Track\thttps://drive.google.com/file/d/y',
      'Q&A highlight\tWhat leaders ask first\thttps://drive.google.com/file/d/z',
      '\t\t',
      '30_img_0296_6m12.4s-7m20.9s.MP4\tSame clip again\t',
    ].join('\n')
    const p = h.parseClipRows(h.cellsFromText(text), h.FILE_NAMES)
    eq(p.fresh.map(c => c.clip_no), [30], 'one new')
    eq(p.fresh[0].title, 'Strategy Is a Daily Habit', 'title is the longest other text cell')
    eq(p.fresh[0].link, 'https://drive.google.com/file/d/x', 'the row link')
    eq(p.existing.length, 2, 'already in the sheet, and repeated within the paste (any case)')
    eq(p.unmatched.length, 1, 'one without a clip file name')
    eq(p.unmatched[0].title, 'What leaders ask first', 'unmatched keeps its longest text as the title')
    eq(h.looksLikeRows(h.cellsFromText('https://drive.google.com/x')), false, 'a single link is not rows')
    eq(h.looksLikeRows(h.cellsFromText('04_IMG_0293_2m20.2s-3m49.0s.mp4')), true, 'a single file name is a row')
    const many = Array.from({ length: 210 }, (_, i) => `${String(i).padStart(3, '0')}_S_0m01.0s-0m02.0s.mp4\tT${i}`).join('\n')
    const big = h.parseClipRows(h.cellsFromText(many), [])
    eq([big.fresh.length, big.overflow], [h.MAX_PASTE_ROWS, 10], '200 at a time')
  })

  check('pure-column-sets', () => {
    const want = { raneem: 'full', yosra: 'full', mona: 'full', lina: 'editing', omar: 'editing', hadi: 'editing', sara: 'copy' }
    for (const m of h.MEMBERS) eq(h.defaultColumnSet(m.role), want[m.id], m.role)
    eq(h.defaultColumnSet('Copywriter'), 'copy', 'writer roles')
    eq(h.defaultColumnSet('Graphic Designer'), 'editing', 'design roles')
    eq(h.COLUMN_SETS.copy, ['title', 'clipNo', 'type', 'status', 'editor', 'published'], 'Copy set (FR-050)')
    eq(h.COLUMN_SETS.editing, ['title', 'clipNo', 'status', 'editor', 'source', 'fileName', 'in', 'out', 'length', 'files'], 'Editing set (FR-050)')
  })

  check('pure-business-days', () => {
    for (let wd = 0; wd < 7; wd++) {
      const d = new Date(2026, 10, 2 + wd)   // Mon 2 Nov 2026 + wd
      for (let n = 0; n <= 15; n++) {
        const from = h.subtractBusinessDays(d, n)
        const got = h.businessDaysBetween(from, d)
        if (got !== n) throw new Error(`${d.toDateString()} − ${n}: got ${got}`)
      }
    }
  })

  // ── spec 010: sheet columns ─────────────────────────────────────────────
  const C = h.cols
  check('cols-layout', () => {
    const def = C.applyLayout('content', [], 'all')
    eq(def.map(c => c.key), C.BUILT_INS.content.map(b => b.key), 'no records: built-in defaults')
    // Owner, 25–26 Nov 2026: fields added later (Platform, Owner, Tags, Theme, Pillar) start hidden; the rest show.
    eq(def.filter(c => c.shown).map(c => c.key), C.BUILT_INS.content.filter(b => !b.hidden).map(b => b.key), 'the Content sheet shows every built-in not marked hidden')
    eq(def.some(c => !c.shown), true, 'and some start hidden')
    const vid = C.applyLayout('video', [], 'copy')
    eq(vid.filter(c => c.shown).map(c => c.key), ['title', 'type', 'status', 'editor', 'published', 'clipNo'], 'Copy set defaults (redesign order)')
    const sheet = C.applyLayout('video', [], 'sheet')
    // Owner, 6 Dec 2026 ("follow the Content Space"): In stage starts hidden.
    eq(sheet.filter(c => c.shown).map(c => c.key), ['title', 'type', 'status', 'media', 'editor', 'reviewer', 'due', 'files', 'doc', 'design', 'task', 'post', 'published', 'drop'], "the redesign's set")
    const fx = h.columnFixtures()
    const laid = C.applyLayout('content', fx.records, 'all')
    eq(laid[0].key, 'title', 'Title first')
    eq(laid.find(c => c.key === 'pillar').shown, false, 'a hidden built-in')
    eq(laid.find(c => c.key === 'status').name, 'Copy status', 'a renamed built-in')
    eq(laid.find(c => c.key === 'c:platform').kind, 'choice', 'a custom column')
    // A built-in added to the code later lands after its default predecessor.
    const missing = fx.records.filter(r => !(r.sheet === 'content' && r.key === 'design'))
    const l2 = C.applyLayout('content', missing, 'all').map(c => c.key)
    eq(l2.indexOf('design'), l2.indexOf('doc') + 1, 'new built-in slotted after its predecessor')
    // Only custom records: built-ins keep their default order first.
    const only = [{ ...fx.records.find(r => r.key === 'c:hook'), position: 0 }]
    const l3 = C.applyLayout('content', only, 'all').map(c => c.key)
    eq(l3.slice(0, 2), ['title', 'type'], 'built-ins first')
    eq(l3.at(-1), 'c:hook', 'custom after')
    const v = C.applyLayout('video', fx.records, 'copy')
    eq(v.find(c => c.key === 'c:music').shown, false, 'custom hidden in Copy')
    eq(C.applyLayout('video', fx.records, 'editing').find(c => c.key === 'c:music').shown, true, 'shown in Editing')
  })
  // Spec 026 (§6): task fields of the library as columns of a sheet of rows.
  check('cols-task-fields', () => {
    const A = 'f:11111111-1111-1111-1111-111111111111', B = 'f:22222222-2222-2222-2222-222222222222'
    const fields = [{ key: A, shown: true, width: 220 }, { key: B, shown: false }]
    const def = C.applyLayout('content', [], 'all', fields)
    eq(def.slice(-2).map(c => c.key), [A, B], 'fields follow the built-ins, in the library order')
    eq([def.at(-2).shown, def.at(-1).shown], [true, false], 'a field a type in use carries shows; another waits to be switched on')
    eq(def.at(-2).field && def.at(-2).builtIn && def.at(-2).kind === null && def.at(-2).width === 220, true, 'a field column is renamed and moved like a built-in')
    eq(C.isFieldKey(A) && !C.isFieldKey('f:nope') && !C.isCustomKey(A), true, 'field keys')
    const who = { id: 'samaa', name: 'Samaa' }
    // With records (as the server writes them): place, name and switch are the sheet's.
    const base = C.applyOp('content', [], { op: 'width', key: 'type', width: 200 }, who)
    const rec = (key, position, extra = {}) => ({ id: `r-${position}`, sheet: 'content', key, name: null, position, width: null, shownDefault: true, shownIn: [], kind: null, options: [], updatedBy: 'samaa', updatedByName: 'Samaa', updatedAt: '2026-11-25T00:00:00Z', ...extra })
    let r = [...base, rec(A, 50), rec(B, 51)]
    r = C.applyOp('content', r, { op: 'shown', key: B, set: 'all', shown: true }, who)
    eq(C.applyLayout('content', r, 'all', fields).find(c => c.key === B).shown, true, 'switched on')
    r = C.applyOp('content', r, { op: 'shown', key: A, set: 'all', shown: false }, who)
    eq(C.applyLayout('content', r, 'all', fields).find(c => c.key === A).shown, false, 'switched off, though a type carries it')
    r = C.applyOp('content', r, { op: 'rename', key: B, name: 'Hook line' }, who)
    r = C.applyOp('content', r, { op: 'move', key: B, before: 'type' }, who)
    const laid = C.applyLayout('content', r, 'all', fields)
    eq([laid[1].key, laid[1].name], [B, 'Hook line'], 'moved and renamed on this sheet')
    // Another column's change keeps the field's record (the optimistic layer has no field list).
    const r2 = C.applyOp('content', r, { op: 'width', key: 'status', width: 180 }, who)
    eq(C.applyLayout('content', r2, 'all', fields)[1].key, B, "a change elsewhere doesn't move it")
  })
  check('cols-ops', () => {
    const who = { id: 'samaa', name: 'Samaa' }
    let r = C.applyOp('content', [], { op: 'rename', key: 'status', name: 'Stage' }, who)
    eq(r.filter(x => x.sheet === 'content').length, C.BUILT_INS.content.length, 'first change writes every built-in')
    eq(C.applyLayout('content', r, 'all').find(c => c.key === 'status').name, 'Stage', 'renamed')
    r = C.applyOp('content', r, { op: 'move', key: 'assignee', before: 'type' }, who)
    eq(C.applyLayout('content', r, 'all').map(c => c.key).slice(0, 3), ['title', 'assignee', 'type'], 'moved')
    eq(C.applyOp('content', r, { op: 'move', key: 'type', before: 'title' }, who), r, 'nothing before Title')
    r = C.applyOp('video', [], { op: 'shown', key: 'source', set: 'editing', shown: false }, who)
    eq(C.applyLayout('video', r, 'editing').find(c => c.key === 'source').shown, false, 'hidden in Editing')
    eq(C.applyLayout('video', r, 'full').find(c => c.key === 'source').shown, true, 'still in Full')
    r = C.applyOp('content', r, { op: 'width', key: 'type', width: 9999 }, who)
    eq(C.applyLayout('content', r, 'all').find(c => c.key === 'type').width, 600, 'width clamped')
  })
  check('cols-parse', () => {
    const m = [{ id: 'samaa', name: 'Samaa Ali' }, { id: 'noran', name: 'Noran' }]
    const o = [{ id: 'li', name: 'LinkedIn', color: '#1D4ED8' }]
    eq(C.parseValue('number', '1,240'), { ok: true, value: '1240' }, 'number')
    eq(C.parseValue('number', 'abc'), { ok: false, code: 'number' }, 'not a number')
    eq(C.parseValue('date', '20/11/2026'), { ok: true, value: '2026-11-20' }, 'DD/MM/YYYY')
    eq(C.parseValue('date', '2026-02-30'), { ok: false, code: 'date' }, 'no 30 February')
    eq(C.parseValue('link', 'docs.google.com/x'), { ok: false, code: 'link' }, 'a link needs https')
    eq(C.parseValue('person', 'samaa', { members: m }), { ok: true, value: 'samaa' }, 'person by first name')
    eq(C.parseValue('choice', 'linkedin', { options: o }), { ok: true, value: 'li' }, 'choice by name, any case')
    eq(C.parseValue('checkbox', 'Yes'), { ok: true, value: '1' }, 'yes')
    eq(C.parseValue('checkbox', 'no'), { ok: true, value: '' }, 'no clears')
    eq(C.parseValue('text', ''), { ok: true, value: '' }, 'empty clears')
    const conv = C.convertValues('text', 'number', { a: '12', b: 'twelve' }, {}, {})
    eq([conv.kept, conv.cleared], [{ a: '12' }, ['b']], 'kind change keeps what fits')
  })
  check('cols-names', () => {
    const others = [['Copy status', 'Status'], ['Hook']]
    eq(C.checkName('  ', others), 'empty', 'empty')
    eq(C.checkName('x'.repeat(41), others), 'long', 'too long')
    eq(C.checkName('status', others), 'taken', 'a default name stays its column’s')
    eq(C.checkName('hook ', others), 'taken', 'case and spaces ignored')
    eq(C.checkName('Angle', others), null, 'free')
    eq(C.headingKey('copy  status', [{ key: 'status', names: ['Copy status', 'Status'] }]), 'status', 'paste heading by current name')
    eq(C.cleanOptions([{ name: 'A' }, { name: 'a' }, { name: '' }], () => 'id').length, 1, 'options unique and named')
  })

  check('cols-paste', () => {
    const fx = h.columnFixtures()
    const recs = fx.records.filter(r => r.sheet === 'content')
    const laid = C.applyLayout('content', recs, 'all')
    const name = c => c.name ?? C.builtInOf('content', c.key)?.en ?? ''
    const targets = laid.map(c => ({ key: c.key, names: [name(c), C.builtInOf('content', c.key)?.en ?? ''].filter(Boolean) }))
    const values = laid.filter(c => c.key.startsWith('c:')).map(c => ({ id: c.key.slice(2), key: c.key, name: name(c), kind: c.kind, ctx: { members: h.CONTENT_MEMBERS, options: c.options } }))
    const read = h.readPlan(h.cellsFromText(h.customPlanText({ notes: true })), targets)
    eq(read.rows.length, 18, '18 pieces')
    eq(read.matched, ['c:hook', 'c:words', 'c:golive'], 'three custom columns matched by name')
    eq(read.unknown, ['Notes'], 'Notes is not imported')
    const { themes, tasks } = h.makeContent()
    const admin = h.CONTENT_MEMBERS.find(m => m.id === 'raneem')
    const cl = h.classifyPlan(read.rows, { tasks, themes, members: h.CONTENT_MEMBERS, me: admin, columns: values })
    eq(cl.reduce((n, r) => n + Object.keys(r.values).length, 0), 54, '54 values (SC-006)')
    eq(cl[2].values, { hook: 'Hook 3', words: '103', golive: '2026-12-03' }, 'normalised by kind')
    const bad = h.classifyPlan(h.readPlan(h.cellsFromText(h.customPlanText({ bad: true })), targets).rows, { tasks, themes, members: h.CONTENT_MEMBERS, me: admin, columns: values })
    const p3 = bad[0].problems.find(p => p.code === 'badValue')
    eq([p3?.column, p3?.reason, p3?.text, bad[0].values.words, bad[0].values.hook], ['Words', 'number', 'many', undefined, 'Hook 1'], 'a bad value is a problem, never a value (FR-051)')
    eq(h.isWarning(p3), true, 'and only a warning: the row still goes, the cell stays empty')
    // A renamed built-in is found by its new name.
    const renamed = h.readPlan([[{ text: 'Piece Title', href: null }, { text: 'Copy status', href: null }], [{ text: 'X', href: null }, { text: 'Published', href: null }]], targets)
    eq(renamed.rows[0].status?.stage, 'publish', 'Copy status read as Status')
    // Clips: a heading row with custom names fills them and stays out of the title.
    const vrecs = fx.records.filter(r => r.sheet === 'video')
    const vlaid = C.applyLayout('video', vrecs, 'full')
    const vt = vlaid.map(c => ({ key: c.key, names: [c.name ?? C.builtInOf('video', c.key)?.en ?? ''].filter(Boolean) }))
    const pv = h.parseClipRows(h.cellsFromText(h.customClipText()), [], vt)
    eq([pv.fresh.length, pv.unmatched.length, pv.unknown, pv.matched], [3, 0, ['Notes'], ['c:vhook', 'c:music']], 'clips: heading row read, Notes not imported')
    eq([pv.fresh[0].title, pv.fresh[0].custom['c:vhook'].text, pv.fresh[0].custom['c:music'].text], ['Pasted clip 1', 'Clip hook 1', 'yes'], 'the hook is a value, not the title')
    const plain = h.parseClipRows(h.cellsFromText(h.customClipText()), [])
    eq(plain.unmatched.length, 1, 'without columns, the heading row is an unmatched row as before')
  })

  check('tokens-only', () => {
    const bad = []
    for (const d of ['src/components/sheet', 'src/components/content']) {
      const dir = path.join(root, d)
      for (const f of fs.readdirSync(dir)) {
        const src = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
        for (const m of src.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g)) bad.push(`${f}: ${m[0]}`)
      }
    }
    if (bad.length) throw new Error(bad.slice(0, 5).join(', '))
  })

  check('messages-parity', () => {
    for (const ns of ['sheet', 'content']) {
    const en = JSON.parse(fs.readFileSync(path.join(root, 'messages/en.json'), 'utf8'))[ns]
    const ar = JSON.parse(fs.readFileSync(path.join(root, 'messages/ar.json'), 'utf8'))[ns]
    const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]))
    const E = Object.fromEntries(flat(en)), A = Object.fromEntries(flat(ar))
    const missing = Object.keys(E).filter(k => !(k in A)), extra = Object.keys(A).filter(k => !(k in E))
    if (missing.length || extra.length) throw new Error(`missing in ar: ${missing.join(', ')}; only in ar: ${extra.join(', ')}`)
    const same = ['stageTitle', 'files.drive', 'paste.fileHint', 'col.clipNo']
    // A string with no words outside its placeholders ("+ {name}") is the same in both languages.
    const words = v => /\p{L}/u.test(String(v).replace(/\{[^}]*\}/g, ''))
    const untranslated = Object.keys(E).filter(k => E[k] === A[k] && words(E[k]) && !same.includes(k))
    if (untranslated.length) throw new Error(`${ns} untranslated: ${untranslated.join(', ')}`)
    const stages = Object.keys(h.STAGE_META)
    for (const s of stages) if (!E[`stage.${s}`]) throw new Error(`${ns}: no stage name for ${s}`)
    }
  })


  // ── Content sheet (spec 009) ─────────────────────────────────────────────
  check('content-readers', () => {
    eq(h.readStatus('Initial Design'), { stage: 'd-prog', archived: false }, 'Initial Design')
    eq(h.readStatus(' final design '), { stage: 'd-check', archived: false }, 'Final Design, any case')
    eq(h.readStatus('Ready to publish'), { stage: 'ready-publish', archived: false }, 'Ready to Publish')
    eq(h.readStatus('D-Check'), { stage: 'd-check', archived: false }, 'real stage name')
    eq(h.readStatus('Editing'), { stage: 'd-prog', archived: false }, 'video name')
    eq(h.readStatus(''), { stage: 'todo', archived: false }, 'blank is To Do')
    eq(h.readStatus('Archived'), { stage: 'todo', archived: true }, 'Archived')
    eq(h.readStatus('Waiting on legal'), null, 'unknown')
    eq(h.readType('Social Media'), 'Post', 'Social Media is a Post')
    eq(h.readType('Framework/Model'), 'Framework/Model', 'framework')
    eq(h.readType('report'), 'Report', 'report')
    eq(h.readType('Podcast'), 'Other', 'unknown type')
    eq(h.readFrequency('2 per week'), { count: 2, period: 'week' }, '2 per week')
    eq(h.readFrequency('1/month'), { count: 1, period: 'month' }, '1/month')
    eq(h.readFrequency('often'), null, 'unreadable')
    eq(h.readAudience('C-Level of large companies, Strategy Heads, Top Management "Heads, Directors.."'), ['c-level', 'strategy-heads', 'top-management'], 'audience')
    eq(h.readAudience('Strategy Heads, Top Management, 2nd Line manager, CEO Med Size companies'), ['strategy-heads', 'top-management', 'second-line', 'ceo-mid'], 'audience 2')
    eq(h.taskIdFromLink('https://mktg-crm-ef1r6x.cranl.net/board?task=3BE798DC-ba7a-4742-a1df-d48722c2b039'), '3be798dc-ba7a-4742-a1df-d48722c2b039', 'task link')
    eq(h.taskIdFromLink('AI Pillar Funnel'), null, 'not a task link')
    eq(h.isWebLink('Link error'), false, 'Link error is not a link')
    eq(h.isWebLink('Egypt Businesses Face Prolonged Uncertainty | Forefront'), false, 'a post title is not a link')
    eq(h.isWebLink('https://www.linkedin.com/posts/x'), true, 'a link')
    eq(h.siteName('https://docs.google.com/document/d/1'), 'Google Docs', 'site name')
  })
  check('content-parse-tsv', () => {
    const { rows } = h.readPlan(h.cellsFromText(h.referenceText()))
    eq(rows.length, 18, '18 pieces')
    eq(rows.filter(r => r.theme === 'Strategy').length, 8, 'Strategy carried down')
    eq([...new Set(rows.map(r => `${r.theme}|${r.owner}|${r.frequency?.count}/${r.frequency?.period}`))], ['Strategy|Samaa|2/week', 'Newsjacking|Noran|1/week'], 'owner and frequency carried down')
    eq(rows.filter(r => r.pillar === 'AI').length, 6, 'pillar AI carried down')
    eq(rows.filter(r => r.pillar === 'Decision Making').length, 2, 'pillar Decision Making')
    eq(rows.filter(r => r.theme === 'Newsjacking' && r.pillar).length, 0, 'no pillar carried into the next theme')
    eq(rows.filter(r => r.taskId).length, 7, 'seven Task Links')
    eq(rows.find(r => r.title === 'iPhone 18 Report').status, { stage: 'todo', archived: true }, 'archived')
    eq(rows.find(r => r.title === 'Suez Canal Report').status.stage, 'd-check', 'Final Design')
    eq(rows.find(r => r.title === 'A CEO Guide to Say No').status.stage, 'todo', 'blank status')
    const fifa = rows.find(r => r.title === 'FIFA World Cup Movement Report')
    eq([fifa.links.published, fifa.badLinks.published], [null, 'Link error'], '"Link error" is never a link')
    const fed = rows.find(r => r.title === 'Federal Reserve Decision Report')
    eq(fed.links.post, null, 'a post title is never a link')
    eq(rows.filter(r => r.links.doc).length, 0, 'working-doc names are not links')
    eq(rows.find(r => r.title === 'AI Pillar Article').type, 'Article', 'type')
    eq(rows.find(r => r.title === 'AI Pillar SM Campaign - Post 2').type, 'Post', 'Social Media → Post')
  })
  check('content-classify', () => {
    const { rows } = h.readPlan(h.cellsFromText(h.referenceText()))
    const { tasks, themes } = h.makeContent()
    const admin = h.CONTENT_MEMBERS.find(m => m.id === 'raneem')
    const c = h.classifyPlan(rows, { tasks, themes, members: h.CONTENT_MEMBERS, me: admin })
    const count = k => c.filter(r => r.kind === k).length
    eq([count('fresh'), count('linked'), count('existing'), count('problem')], [11, 7, 0, 0], 'SC-001: 11 new, 7 matched')
    eq(c.filter(r => r.themeIsNew).map(r => r.theme).filter((v, i, a) => a.indexOf(v) === i), ['Newsjacking'], 'Newsjacking is new')
    eq(c.filter(r => r.problems.some(p => p.code === 'badLink')).length > 0, true, 'non-links are flagged')
    eq(c.filter(r => r.ownerId === 'samaa').length, 8, 'owner matched by name')
    const samaa = h.CONTENT_MEMBERS.find(m => m.id === 'samaa')
    const cs = h.classifyPlan(rows, { tasks, themes, members: h.CONTENT_MEMBERS, me: samaa })
    eq(cs.filter(r => r.theme === 'Newsjacking').every(r => r.kind === 'problem'), true, 'a user can\'t add a new theme')
    eq(cs.filter(r => r.theme === 'Strategy' && r.kind === 'problem').length, 0, 'but can add to the theme she owns')
  })
  check('content-cadence-summary', () => {
    const now = new Date(2026, 10, 4, 12)      // Wednesday 4 Nov 2026
    eq(h.periodStart('week', now).getDate(), 2, 'week starts Monday')
    eq(h.periodStart('month', now).getDate(), 1, 'month starts on the 1st')
    const th = { frequency_count: 2, frequency_period: 'week' }
    const p = (s, d, dropped = null) => ({ status: s, stage_date: d, dropped_at: dropped })
    eq(h.cadence(th, [p('publish', '2026-11-03'), p('publish', '2026-10-30'), p('d-prog', '2026-11-04')], now), { done: 1, target: 2, met: false, period: 'week' }, '1 of 2')
    eq(h.cadence(th, [p('publish', '2026-11-03'), p('publish', '2026-11-04')], now).met, true, '2 of 2 ✓')
    eq(h.cadence(th, [p('publish', '2026-11-03', 'x'), p('publish', '2026-11-04')], now).done, 1, 'archived pieces don\'t count')
    eq(h.cadence({ frequency_count: null, frequency_period: null }, [], now), null, 'no frequency')
    const s = h.summariseContent([{ status: 'publish', published_url: null }, { status: 'publish', published_url: 'x' }, { status: 'd-prog' }, { status: 'todo', dropped_at: 'x' }])
    eq(s, { pieces: 3, published: 2, design: 1, noLink: 1, archived: 1 }, 'summary')
    const { tasks, themes } = h.makeContent()
    eq(h.piecesOf(tasks, 'th-strategy').map(t => t.id).sort(), ['f51f43c9-069d-46af-95c0-04cba2f72efa', 'v1'], 'clips are not pieces')
  })
  // Spec 032 (B4): fitHeight counts rotated text. A fake measure: 7 px per character.
  check('fit-rotation', () => {
    const m = s => s.length * 7, f = (text, st, w = 120) => h.fitHeightWith(m, text, st, w)
    const plain = f('Hello', {})
    eq(f('Hello', { rot: 0 }), plain, '0° unchanged')
    eq(f('Retreat 26 Carousel', { rot: 45 }) > plain, true, '45° with a long word is taller than one line')
    eq(f('Retreat', { rot: 90 }), 49 + 19 + 10, '90°: the text width and one line, plus padding')
    eq(f('Abc', { rot: 'vertical' }), 3 * 19 + 10, 'vertical: characters × line')
    const wrapped = f('one two three four five six seven', { wrap: true })
    eq(f('one two three four five six seven', { wrap: true, rot: 45 }) > wrapped, true, 'wrapped + 45° is taller than the wrapped block')
  })
  // Spec 031: where each task property shows in the panel, and when.
  check('task-props', () => {
    const P = h.tp.TASK_PROPS, all = new Set()
    for (const p of P) { if (all.has(p.key)) throw new Error(`key twice: ${p.key}`); all.add(p.key) }
    const ctx = { canEdit: true }
    const empty = {}
    const full = { brand_id: 'b', priority: 'High', due_date: '2026-12-01', content_type_label: 'Post', project_id: 'th', pillar_id: 'pl',
      plan_step: { name: 'Design' }, cover_image_url: 'https://x', publish_date: '2026-12-05', start_date: '2026-11-30', repeat_rule_id: 'r',
      tag_ids: ['t'], hours_estimate: 3, platform: 'IG' }
    eq(h.tp.listRows(P, empty, ctx), ['people'], 'an empty task lists People only')
    eq(h.tp.listRows(P, full, { ...ctx, hasPillars: true }), ['people', 'type', 'project', 'pillar', 'planstep', 'cover', 'publish', 'start', 'repeat', 'tags'], 'a full task, in order')
    for (const t of [empty, full]) {
      for (const k of ['hours', 'platform', 'brand', 'priority', 'due', 'stage', 'spaces']) {
        if (h.tp.listRows(P, t, ctx).includes(k) || h.tp.addable(P, t, ctx).includes(k)) throw new Error(`${k} must not be a list row or addable`)
      }
    }
    const add = h.tp.addable(P, empty, ctx)
    eq(add.includes('publish') && add.includes('type') && !add.includes('planstep') && !add.includes('pillar'), true, 'empty fields are addable; plan step and a pillar without a theme are not')
    eq(h.tp.addable(P, { project_id: 'th' }, { ...ctx, hasPillars: true }).includes('pillar'), true, 'a theme with pillars offers Pillar')
    eq(h.tp.addable(P, full, ctx).filter(k => k !== 'pillar'), [], 'nothing to add on a full task')
    const just = new Set(['publish'])
    eq(h.tp.listRows(P, empty, ctx, just), ['people', 'publish'], 'a just-added row shows while empty')
    eq(h.tp.addable(P, empty, ctx, just).includes('publish'), false, 'and leaves the menu')
    eq(h.tp.addable(P, empty, { canEdit: false }), [], 'a viewer adds nothing')
    const off = { canEdit: true, on: { priorities: false, tags: false, start: false, covers: false, type: false } }
    eq(h.tp.shows('priority', full, off), false, 'priorities off hides the flag')
    for (const k of ['tags', 'start', 'cover', 'type']) {
      if (h.tp.listRows(P, full, off).includes(k) || h.tp.addable(P, empty, off).includes(k)) throw new Error(`${k} switched off must not show`)
    }
    const cf = h.tp.spaceFieldProps([{ id: 'ch', filled: true }, { id: 'x', filled: false }])
    eq(h.tp.listRows([...P, ...cf], { type: null }, ctx), ['people', 'cf:ch'], 'a filled Space field joins after the built-ins')
    eq(h.tp.addable([...P, ...cf], empty, ctx, new Set(), new Set(['cf:x']))[0], 'cf:x', 'a needed field comes first in the menu')
  })
  // Spec 031 (R4): the needed-next note names required fields only.
  check('task-needed-next', () => {
    const e = [
      { id: 'cap', name: 'Caption', requiredFrom: 'c-final', empty: true },
      { id: 'tov', name: 'TOV', requiredFrom: 'c-final', empty: true },
      { id: 'cover', name: 'Cover image', requiredFrom: null, empty: true },
      { id: 'late', name: 'Link', requiredFrom: 'publish', empty: true },
    ]
    eq(h.tp.neededFor(e, 'c-prog', false).fields.map(x => x.id), ['cap', 'tov'], 'Writing → Content Review needs Caption and TOV')
    eq(h.tp.neededFor(e, 'c-prog', false).next, 'c-final', 'the next stage')
    eq(h.tp.neededFor(e, 'todo', false).fields.map(x => x.id), [], 'two stages early: nothing yet')
    eq(h.tp.neededFor(e.map(x => ({ ...x, empty: false })), 'c-prog', false).fields, [], 'filled: no note')
    eq(h.tp.neededFor(e, 'scheduled', false).fields.map(x => x.id), ['cap', 'tov', 'late'], 'still empty later: still needed')
    eq(h.tp.neededFor(e, 'publish', false).fields, [], 'the last stage has no next')
    eq(h.tp.neededFor(e, 'c-prog', false).fields.some(x => x.id === 'cover'), false, 'Cover image is optional, never needed')
  })
  // Spec 033: the stage owner joins a task while it's in their stage.
  check('stage-owner-sync', () => {
    const plan = (a, to, ownerId) => h.so.syncPlan({ assignees: a, to, ownerId })
    const lead = { id: 'noran', via_stage: null }
    eq(plan([lead], 'c-final', 'mm'), { add: { id: 'mm', via_stage: 'c-final' }, remove: [], retag: null }, 'entering C-Review adds its owner')
    eq(plan([lead, { id: 'mm', via_stage: 'c-final' }], 'c-final', 'mm'), { add: null, remove: [], retag: null }, 'running again changes nothing')
    eq(plan([lead, { id: 'mm', via_stage: null }], 'c-final', 'mm'), { add: null, remove: [], retag: null }, 'already assigned by hand: nothing')
    eq(plan([lead, { id: 'mm', via_stage: 'c-final' }], 'r-design', null), { add: null, remove: ['mm'], retag: null }, 'leaving removes who the stage added')
    eq(plan([lead, { id: 'mm', via_stage: null }], 'r-design', null), { add: null, remove: [], retag: null }, 'a hand-added person stays')
    eq(plan([{ id: 'mm', via_stage: 'c-final' }], 'r-design', null), { add: null, remove: [], retag: null }, 'the lead is never removed')
    eq(plan([lead], 'd-prog', null), { add: null, remove: [], retag: null }, 'a stage with no owner changes nothing')
    eq(plan([lead, { id: 'bd', via_stage: 'd-check' }], 'c-final', 'mm'), { add: { id: 'mm', via_stage: 'c-final' }, remove: ['bd'], retag: null }, 'moving back swaps owners')
    eq(plan([lead, { id: 'mm', via_stage: 'c-final' }], 'final-check', 'mm'), { add: null, remove: [], retag: 'mm' }, 'the same owner on the next stage stays, re-marked')
    eq(h.so.ownerRoleFor('c-final', null), 'Marketing Manager', 'default owner of C-Review')
    eq(h.so.ownerRoleFor('d-check', null), 'Brand Director', 'default owner of D-Check')
    eq(h.so.ownerRoleFor('c-prog', null), null, 'C-In Progress has no owner')
    const settings = { flow: { start: 'todo', end: 'publish', handoff: null }, rules: { owners: { 'c-final': 'Brand Director' }, approvers: {}, sla: {}, notify: { enter: [], overdue: [], back: [] } } }
    eq(h.so.ownerRoleFor('c-final', settings), 'Brand Director', 'a Space rule wins')
    const members = [{ id: 'a', name: 'Zed', role: 'Marketing Manager' }, { id: 'b', name: 'Amy', role: 'Marketing Manager' }]
    eq(h.so.holderOf('Marketing Manager', members), 'b', 'by name when no Space member')
    eq(h.so.holderOf('Marketing Manager', members, ['a']), 'a', 'a Space member first')
    eq(h.so.holderOf('Video Editor', members), null, 'nobody holds the role')
  })
  // Spec 038: a person owns a stage per Space; the owner changes; existing tasks are add-only.
  check('stage-owner-person', () => {
    const plan = (a, to, ownerId, addOnly) => h.so.syncPlan({ assignees: a, to, ownerId, addOnly })
    const lead = { id: 'noran', via_stage: null }
    eq(plan([lead, { id: 'sara', via_stage: 'r-design' }], 'r-design', 'omar'), { add: { id: 'omar', via_stage: 'r-design' }, remove: ['sara'], retag: null }, 'a new owner of the same stage replaces the old one')
    eq(plan([lead, { id: 'sara', via_stage: null }], 'r-design', 'omar'), { add: { id: 'omar', via_stage: 'r-design' }, remove: [], retag: null }, 'someone added by hand stays')
    eq(plan([{ id: 'sara', via_stage: 'r-design' }], 'r-design', 'omar'), { add: { id: 'omar', via_stage: 'r-design' }, remove: [], retag: null }, 'the lead stays')
    eq(plan([lead, { id: 'bd', via_stage: 'd-check' }], 'r-design', 'sara', true), { add: { id: 'sara', via_stage: 'r-design' }, remove: [], retag: null }, 'add-only never removes')
    const flow = { start: 'todo', end: 'publish', handoff: null }
    const S = (people, extra = {}) => ({ flow, rules: { owners: {}, approvers: {}, people, sla: {}, notify: { enter: [], overdue: [], back: [] }, ...extra } })
    const team = [
      { id: 'sara', name: 'Sara', role: 'Graphic Designer', access: 'user' },
      { id: 'mm', name: 'Mona', role: 'Marketing Manager', access: 'user' },
      { id: 'boss', name: 'Ali', role: 'Admin', access: 'admin' },
    ]
    const inSpace = { spaceMemberIds: ['sara', 'mm'], everyone: false }
    eq(h.so.ownerFor('r-design', S({ 'r-design': 'sara' }), team, inSpace), 'sara', 'the Space\'s person owns the stage')
    eq(h.so.ownerFor('r-design', S({}), team, inSpace), null, 'no person and no role: nobody')
    eq(h.so.ownerFor('r-design', S({ 'r-design': 'gone' }), team, inSpace), null, 'a person no longer on the team: the rule falls back')
    eq(h.so.ownerFor('r-design', S({ 'r-design': 'sara' }), team, { spaceMemberIds: [], everyone: false }), null, 'not in a members-only Space: falls back')
    eq(h.so.ownerFor('r-design', S({ 'r-design': 'sara' }), team, { spaceMemberIds: [], everyone: true }), 'sara', 'a Space open to everyone: fine')
    eq(h.so.ownerFor('c-final', S({ 'c-final': 'sara' }), team, inSpace), 'mm', 'a review stage: a non-approver falls back to the role')
    eq(h.so.ownerFor('c-final', S({ 'c-final': 'boss' }), team, inSpace), 'boss', 'an admin may own a review stage')
    eq(h.so.personOwnerOk('sara', 'c-final', S({}), team, inSpace), false, 'the picker leaves non-approvers out of review stages')
    eq(h.so.personOwnerOk('mm', 'c-final', S({}), team, inSpace), true, 'the approver role is offered')
    const content = { id: 'c', settings: { flow: { start: 'todo', handoff: 'r-design', handoff_to: ['design'], return: 'final-check', end: 'publish' } } }
    const design = { id: 'd', settings: { flow: { start: 'r-design', handoff: 'd-check', handoff_to: ['content'], return: null, end: 'd-check' } } }
    eq(h.so.ownerSpaceFor(content, [content, design], 'c-prog')?.id, 'c', 'C-In Progress: the home Space (Content) owns it')
    eq(h.so.ownerSpaceFor(content, [content, design], 'd-prog')?.id, 'd', 'D-In Progress: Design owns it after the hand-off')
    eq(h.so.ownerSpaceFor(content, [content], 'd-prog')?.id, 'c', 'not on Design: back to the home Space')
  })
  check('campaign-colors', () => {
    eq(h.so.CAMPAIGN_COLORS.every(c => h.so.isCampaignColor(c)), true, 'all six are valid')
    eq(['#C8102E', 'campaign-7', '', null].some(c => h.so.isCampaignColor(c)), false, 'anything else is refused')
  })
  // Spec 034 (T009): tasks sent with ids only get their brand and people back by reference.
  check('board-hydrate', () => {
    const brand = { id: 'b1', name: 'Forefront' }, own = { id: 'm1', name: 'Raneem' }, lead = { id: 'm2', name: 'Noran' }
    const kept = { id: 'b2', name: 'Kept' }
    const data = { brands: [brand], members: [own, lead], initialTasks: [
      { id: 't1', brand_id: 'b1', task_owner_id: 'm1', assignee_id: 'm2' },
      { id: 't2', brand_id: 'b1', brand: kept, task_owner_id: null, assignee_id: null },
    ] }
    const out = h.hy.hydrateBoard(data)
    eq(out.initialTasks[0].brand === brand && out.initialTasks[0].task_owner === own && out.initialTasks[0].assignee === lead, true, 'brand, owner and lead come from the lists, by reference')
    eq(out.initialTasks[1].brand === kept, true, 'a brand already on the task is left alone')
    eq(h.hy.hydrateBoard(data) === out, true, 'the same data gives the same result (memoised)')
    const whole = Object.fromEntries(Object.entries(h.hy.TASK_BLANKS).map(([k, b]) => [k, b === 'array' ? [] : b === 'object' ? {} : b]))
    const full = { brands: [brand], members: [own], initialTasks: [{ ...whole, id: 't3', brand_id: 'b1', brand }] }
    eq(h.hy.hydrateBoard(full) === full, true, 'nothing to add: the data comes back as it was')

    // Empty fields stay out of the page data and come back in the browser, as they were.
    const empty = { ...whole, id: 't4', name: 'Empty', status: 'todo', task_owner_id: 'm1', platform: undefined }
    const slim = h.hy.stripBlanks(empty)
    eq(Object.keys(slim).sort().join(','), 'id,name,status,task_owner_id', 'an empty task travels with its id, name, status and owner only')
    const odd = h.hy.stripBlanks({ id: 't5', brand_id: null, due_date: '', tag_ids: ['x'], assignee_hours: { m1: 2 }, nine_stage: true })
    eq(JSON.stringify(odd), JSON.stringify({ id: 't5', brand_id: null, due_date: '', tag_ids: ['x'], assignee_hours: { m1: 2 }, nine_stage: true }), 'a value in another empty form, or a filled one, travels as it is')
    const two = h.hy.hydrateBoard({ brands: [brand], members: [own], initialTasks: [slim, h.hy.stripBlanks({ ...whole, id: 't6', name: 'B', status: 'todo', task_owner_id: 'm1', brand_id: 'b1' })] })
    const back = two.initialTasks[0]
    const { platform: _p, ...expected } = empty
    void _p
    eq(JSON.stringify(Object.fromEntries(Object.keys(expected).map(k => [k, back[k]]))), JSON.stringify(expected), 'hydrate restores every field as it was')
    eq(back.task_owner === own, true, 'the owner still comes from the list')
    eq(back.subtasks !== two.initialTasks[1].subtasks && back.tag_ids !== two.initialTasks[1].tag_ids && back.assignee_hours !== two.initialTasks[1].assignee_hours, true, 'restored arrays and objects are fresh for each task')
    eq(two.initialTasks[1].brand === brand && two.initialTasks[1].brand_id === 'b1', true, 'a kept brand id brings its brand from the list')
    eq(back.brand === undefined && back.brand_id === '', true, 'an empty brand stays empty')

    // Attachments travel without their task id and empty fields, and come back whole.
    const file = { id: 'a1', task_id: 't7', filename: 'cover.png', url: 'https://x/cover.png', data: undefined, size_bytes: null, content_type: null, link_role: null, uploaded_by: undefined, uploaded_at: '2026-12-01T10:00:00.000Z' }
    const doc = { id: 'a2', task_id: 't7', filename: 'Brief', url: 'https://docs/x', size_bytes: 120, content_type: 'text/uri-list', link_role: 'working_doc', uploaded_by: 'm1', uploaded_at: '2026-12-02T10:00:00.000Z' }
    const withFiles = h.hy.stripBlanks({ id: 't7', name: 'F', status: 'todo', task_owner_id: 'm1', attachments: [file, doc] })
    eq(JSON.stringify(withFiles.attachments), JSON.stringify([{ id: 'a1', filename: 'cover.png', url: 'https://x/cover.png', uploaded_at: file.uploaded_at }, { id: 'a2', filename: 'Brief', url: 'https://docs/x', size_bytes: 120, content_type: 'text/uri-list', link_role: 'working_doc', uploaded_by: 'm1', uploaded_at: doc.uploaded_at }]), 'an attachment travels without its task id and empty fields')
    const files = h.hy.hydrateBoard({ brands: [], members: [own], initialTasks: [withFiles] }).initialTasks[0].attachments
    const { data: _d, uploaded_by: _u, ...fileBack } = file
    void _d; void _u
    eq(JSON.stringify(files.map(a => Object.fromEntries(Object.keys(a).sort().map(k => [k, a[k]])))), JSON.stringify([fileBack, doc].map(a => Object.fromEntries(Object.keys(a).sort().map(k => [k, a[k]])))), 'hydrate gives each attachment back its task id and empty fields')
    const other = h.hy.stripBlanks({ id: 't8', name: 'G', status: 'todo', task_owner_id: 'm1', attachments: [{ ...doc, task_id: 't9' }] })
    eq(other.attachments[0].task_id, 't9', "an attachment carrying another task's id keeps it")

    // Shows in rows travel packed and come back as the same rows, in the same order.
    const rows = [
      { task_id: 't1', space_id: 'sB', added_via: 'migration' }, { task_id: 't1', space_id: 'sA', added_via: 'created' },
      { task_id: 't2', space_id: 'sB', added_via: 'manual' }, { task_id: 't3', space_id: 'sA', added_via: 'migration' },
    ]
    const packed = h.hy.packTaskSpaces(rows)
    eq(JSON.stringify(h.hy.unpackTaskSpaces(packed)), JSON.stringify(rows), 'packed Space rows unpack to the same rows, in order')
    eq(JSON.stringify(packed).length < JSON.stringify(rows).length, true, 'packed rows are shorter')
    eq(h.hy.unpackTaskSpaces(packed) === h.hy.unpackTaskSpaces(packed), true, 'unpacking the same data gives the same list (memoised)')
    eq(h.hy.unpackTaskSpaces(rows) === rows, true, 'rows already unpacked come back as they are')
    eq(JSON.stringify(h.hy.unpackTaskSpaces(h.hy.packTaskSpaces([]))), '[]', 'no rows stay no rows')
    const board = h.hy.hydrateBoard({ brands: [], members: [], initialTasks: [], taskSpaces: packed })
    eq(board.taskSpaces === h.hy.unpackTaskSpaces(packed), true, 'hydrateBoard unpacks the Space rows')
  })
  return results
}
