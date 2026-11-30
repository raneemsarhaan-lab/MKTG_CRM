'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Member } from '@/types/index'
import { COLORS, ACCESS_BADGE } from '@/lib/tokens'
import { initials, avatarColor } from '@/lib/utils'
import { ImageWithFallback } from '@/components/shared/ImageWithFallback'
import { ImageUpload } from '@/components/shared/ImageUpload'
import { updateMember, addMember, removeMember, resetMemberPassword } from '@/actions/members'
import { setMemberSpaces } from '@/actions/spaces'
import { ROLE_SPACES, startingSpacesFor } from '@/lib/spaces'
import { STAGE_META } from '@/lib/stage-meta'

const REVIEW_STAGES = ['c-final', 'c-check', 'd-check', 'final-check'] as const

const ACCESS_OPTS = [
  { value: 'admin',     label: 'Admin' },
  { value: 'superuser', label: 'Super User' },
  { value: 'user',      label: 'User' },
] as const

interface TeamSettingsProps {
  members: Member[]
  currentUserId: string
  /** Seniority rungs from the database, so a workspace that adds one gets it
   *  here without a code change. Empty hides the control entirely. */
  seniorityLevels?: { key: string; label: string }[]
  /** Owner, 30 Nov 2026: live Spaces and their members — each person's Spaces are set on their card. */
  spaces?: SpaceChoice[]
}

type SpaceChoice = { id: string; key: string; name: string; color: string | null; memberIds: string[] }

interface RemoveWarning {
  memberId:   string
  memberName: string
  ownedTasks: number
  activeTasks: number
  comments:   number
}

export function TeamSettings({ members, currentUserId, seniorityLevels = [], spaces = [] }: TeamSettingsProps) {
  // Titles to choose from: those that bring Spaces, then any other title someone already has.
  const titles = [...new Set([...Object.keys(ROLE_SPACES), ...members.map(x => x.role).filter(Boolean)])].sort((a, b) => a.localeCompare(b))
  const [draft, setDraft] = useState<{ name: string; email: string; role: string; access: 'admin' | 'superuser' | 'user'; password: string }>({ name: '', email: '', role: '', access: 'user', password: '' })
  const [addError, setAddError] = useState<string | null>(null)
  const [removeWarning, setRemoveWarning] = useState<RemoveWarning | null>(null)
  const [reassignTo, setReassignTo]       = useState('')
  const [removeError, setRemoveError]     = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  function handleAdd() {
    setAddError(null)
    if (!draft.name.trim() || !draft.email.trim()) return
    startTransition(async () => {
      const result = await addMember({
        name: draft.name,
        email: draft.email,
        role: draft.role,
        access: draft.access,
        password: draft.password,
      })
      if (!result.success) {
        setAddError(result.error ?? 'Failed to add member')
      } else {
        setDraft({ name: '', email: '', role: '', access: 'user', password: '' })
      }
    })
  }

  function handleRemove(member: Member) {
    setRemoveError(null)
    startTransition(async () => {
      const result = await removeMember(member.id)
      if (result.success) { router.refresh(); return }
      if (result.needsReassign) {
        setReassignTo('')
        setRemoveWarning({
          memberId:    member.id,
          memberName:  member.name,
          ownedTasks:  result.ownedTasks ?? 0,
          activeTasks: result.activeTasks ?? 0,
          comments:    result.comments ?? 0,
        })
        return
      }
      setRemoveError(result.error ?? 'Could not remove that member')
    })
  }

  function confirmRemove() {
    if (!removeWarning || !reassignTo) return
    setRemoveError(null)
    startTransition(async () => {
      const res = await removeMember(removeWarning.memberId, reassignTo)
      if (res.success) { setRemoveWarning(null); router.refresh() }
      else setRemoveError(res.error ?? 'Could not remove that member')
    })
  }

  const inputStyle: React.CSSProperties = {
    fontSize: '0.8rem', padding: '7px 10px', borderRadius: 8,
    border: '1px solid var(--line)', background: '#F6F6F4',
    color: 'var(--ink)', outline: 'none', fontFamily: 'inherit',
  }

  return (
    <div>
      <p style={{ fontSize: '0.82rem', color: 'var(--muted)', margin: '0 0 18px', maxWidth: 680 }}>
        Manage team access and capacity.{' '}
        <strong style={{ color: 'var(--ink)' }}>Admin</strong> sees everything,{' '}
        <strong style={{ color: 'var(--ink)' }}>Super User</strong> can advance any task,{' '}
        <strong style={{ color: 'var(--ink)' }}>User</strong> moves only their own.
      </p>

      {/* Member list */}
      <div style={{
        borderRadius: 16, overflow: 'hidden',
        background: '#fff', border: '1px solid var(--line)',
        boxShadow: '0 1px 3px rgba(16,16,11,.05)', marginBottom: 14,
      }}>
        {members.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--muted)', fontSize: '0.82rem' }}>
            No members yet.
          </div>
        ) : (
          members.map((m, i) => (
            <MemberRow
              key={m.id}
              member={m}
              isYou={m.id === currentUserId}
              first={i === 0}
              seniorityLevels={seniorityLevels}
              spaces={spaces}
              titles={titles}
              onRemove={() => handleRemove(m)}
            />
          ))
        )}
      </div>

      {/* Add member form */}
      <div style={{
        borderRadius: 14, padding: 18,
        background: '#F1F1EF', border: '1px dashed #C7CFE0',
        marginBottom: 20,
      }}>
        <div style={{ fontSize: '0.65rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--muted)', marginBottom: 12 }}>
          Add member
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input
            placeholder="Full name"
            value={draft.name}
            onChange={e => setDraft(d => ({ ...d, name: e.target.value }))}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
            style={{ ...inputStyle, flex: '2 1 160px' }}
          />
          <input
            placeholder="name@forefront.consulting"
            value={draft.email}
            onChange={e => setDraft(d => ({ ...d, email: e.target.value }))}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
            style={{ ...inputStyle, flex: '2 1 200px' }}
          />
          <input
            placeholder="Role"
            value={draft.role}
            onChange={e => setDraft(d => ({ ...d, role: e.target.value }))}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
            style={{ ...inputStyle, flex: '2 1 140px' }}
          />
          <select
            value={draft.access}
            onChange={e => setDraft(d => ({ ...d, access: e.target.value as 'admin' | 'superuser' | 'user' }))}
            style={{ ...inputStyle, flex: '1 1 120px', cursor: 'pointer' }}
          >
            {ACCESS_OPTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <input
            type="password"
            placeholder="Password (min 6 chars)"
            value={draft.password}
            onChange={e => setDraft(d => ({ ...d, password: e.target.value }))}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
            style={{ ...inputStyle, flex: '2 1 160px' }}
          />
          <button
            onClick={handleAdd}
            disabled={isPending || !draft.name.trim() || !draft.email.trim() || !draft.password.trim()}
            style={{
              ...inputStyle,
              background: 'var(--ink)', color: COLORS.lime, border: 'none',
              fontWeight: 700, cursor: (draft.name.trim() && draft.email.trim()) ? 'pointer' : 'default',
              opacity: (draft.name.trim() && draft.email.trim() && !isPending) ? 1 : 0.4,
              paddingInline: 20, fontSize: '0.82rem',
            }}
          >
            + Add
          </button>
        </div>
        {addError && (
          <div style={{ marginTop: 8, fontSize: '0.75rem', color: COLORS.coral }}>
            {addError}
          </div>
        )}
      </div>

      {/* Stage ownership info */}
      <div style={{
        borderRadius: 14, padding: 20,
        background: '#fff', border: '1px solid var(--line)',
        boxShadow: '0 1px 3px rgba(16,16,11,.05)',
      }}>
        <div style={{ fontSize: '0.65rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--muted)', marginBottom: 14 }}>
          Review stage owners
        </div>
        <p style={{ fontSize: '0.75rem', color: 'var(--muted)', margin: '0 0 14px' }}>
          Review stages are owned by role. The first member matching each role is the designated reviewer.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {REVIEW_STAGES.map(stageId => {
            const meta = STAGE_META[stageId]
            const owner = members.find(m => m.role === meta.owner_role)
            return (
              <div key={stageId} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 14px', borderRadius: 10, background: '#F6F6F4',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: meta.color, display: 'inline-block', flexShrink: 0 }} />
                  <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink)' }}>{meta.label_en}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {owner && (
                    <div style={{
                      width: 24, height: 24, borderRadius: '50%',
                      background: avatarColor(owner.name), color: '#fff',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '0.6rem', fontWeight: 700,
                    }}>
                      {initials(owner.name)}
                    </div>
                  )}
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: owner ? 'var(--ink)' : 'var(--muted)' }}>
                    {owner ? owner.name : `Role: ${meta.owner_role ?? '—'}`}
                  </span>
                  {meta.owner_role && (
                    <span style={{ fontSize: '0.65rem', color: 'var(--muted)', background: '#EBEBEB', borderRadius: 4, padding: '2px 6px' }}>
                      {meta.owner_role}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Reassign-then-remove dialog */}
      {removeWarning && (
        <div
          onClick={() => setRemoveWarning(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 60,
            background: 'rgba(16,16,11,.45)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Remove ${removeWarning.memberName}`}
            style={{
              width: '100%', maxWidth: 420, background: '#fff',
              borderRadius: 18, padding: 24,
              boxShadow: '0 24px 60px rgba(0,0,0,.2)',
            }}
          >
            <h3 style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--ink)', margin: '0 0 12px' }}>
              Remove {removeWarning.memberName}
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--muted)', margin: '0 0 16px', lineHeight: 1.55 }}>
              They hold{' '}
              <strong style={{ color: 'var(--ink)' }}>
                {removeWarning.ownedTasks} task{removeWarning.ownedTasks === 1 ? '' : 's'}
              </strong>
              {removeWarning.activeTasks > 0 && ` (${removeWarning.activeTasks} still unfinished)`}
              {removeWarning.comments > 0 && ` and ${removeWarning.comments} comment${removeWarning.comments === 1 ? '' : 's'}`}
              . Choose who takes them over — nothing is deleted, it all moves across.
            </p>

            <label style={{
              display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)',
              textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6,
            }}>
              Reassign to
            </label>
            <select
              value={reassignTo}
              onChange={e => setReassignTo(e.target.value)}
              style={{
                width: '100%', fontSize: '0.82rem', padding: '9px 10px', borderRadius: 9,
                border: '1px solid var(--line)', background: '#F6F6F4',
                color: 'var(--ink)', fontFamily: 'inherit', cursor: 'pointer',
              }}
            >
              <option value="">Select a member…</option>
              {members.filter(m => m.id !== removeWarning.memberId).map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>

            {removeError && (
              <p role="alert" style={{ fontSize: '0.75rem', color: COLORS.coral, margin: '10px 0 0' }}>
                {removeError}
              </p>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
              <button
                onClick={confirmRemove}
                disabled={!reassignTo || isPending}
                style={{
                  flex: 1, padding: '0.65rem', borderRadius: 10,
                  background: COLORS.coral, color: '#fff', border: 'none',
                  fontSize: '0.82rem', fontWeight: 700, fontFamily: 'inherit',
                  cursor: reassignTo ? 'pointer' : 'default', opacity: reassignTo && !isPending ? 1 : 0.5,
                }}
              >
                {isPending ? 'Working…' : 'Reassign and remove'}
              </button>
              <button
                onClick={() => setRemoveWarning(null)}
                style={{
                  padding: '0.65rem 1rem', borderRadius: 10,
                  background: '#fff', color: 'var(--muted)', border: '1px solid var(--line)',
                  fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {removeError && !removeWarning && (
        <p role="alert" style={{ fontSize: '0.78rem', color: COLORS.coral, marginTop: 12 }}>
          {removeError}
        </p>
      )}

    </div>
  )
}

interface MemberRowProps {
  member: Member
  isYou: boolean
  first: boolean
  seniorityLevels: { key: string; label: string }[]
  spaces: SpaceChoice[]
  titles: string[]
  onRemove: () => void
}

/** The editable fields of a member row, as held while being edited. */
interface Draft {
  name:            string
  role:            string
  capacity_hrs_wk: number
  access:          'admin' | 'superuser' | 'user'
  avatar_url:      string | null
  seniority:       string
  /** The live Spaces this person is in. */
  spaces:          string[]
}

const draftOf = (m: Member, spaceIds: string[]): Draft => ({
  name:            m.name,
  role:            m.role,
  capacity_hrs_wk: m.capacity_hrs_wk,
  access:          m.access as Draft['access'],
  avatar_url:      m.avatar_url ?? null,
  seniority:       m.seniority ?? 'mid',
  spaces:          spaceIds,
})

function MemberRow({ member: m, isYou, first, seniorityLevels, spaces, titles, onRemove }: MemberRowProps) {
  const memberSpaces = spaces.filter(sp => sp.memberIds.includes(m.id)).map(sp => sp.id)
  const spacesKey = memberSpaces.join(',')
  const [isPending, startTransition] = useTransition()
  const [newPwd, setNewPwd] = useState('')
  const [pwdMsg, setPwdMsg] = useState('')
  const [issued, setIssued] = useState('')
  const pwdRef = useRef<HTMLInputElement>(null)
  const ac = ACCESS_BADGE[m.access] as { bg: string; text: string }

  /**
   * Edits are held here until Save.
   *
   * These fields used to write on blur. That is fine while everything
   * succeeds, but `updateMember` can refuse — a duplicate email, an empty
   * name — and a blur handler has nowhere to put the refusal, so the box kept
   * showing a value the database had rejected. Tabbing between three fields
   * also fired three separate writes. One button, one write, one answer.
   */
  const [draft, setDraft] = useState<Draft>(() => draftOf(m, memberSpaces))
  const [saveMsg, setSaveMsg] = useState('')
  const [saveErr, setSaveErr] = useState('')

  // Re-sync when the server sends a new value for this row — after a save, or
  // after someone else changed it. Keyed on the values themselves so an edit
  // in progress is not thrown away by an unrelated re-render.
  useEffect(() => {
    setDraft(draftOf(m, memberSpaces))
  }, [m.name, m.role, m.capacity_hrs_wk, m.access, m.avatar_url, m.seniority, spacesKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const spacesChanged = [...draft.spaces].sort().join(',') !== [...memberSpaces].sort().join(',')
  const dirty =
    draft.name !== m.name ||
    draft.role !== m.role ||
    draft.capacity_hrs_wk !== m.capacity_hrs_wk ||
    draft.access !== m.access ||
    (draft.avatar_url ?? null) !== (m.avatar_url ?? null) ||
    draft.seniority !== (m.seniority ?? 'mid') ||
    spacesChanged

  function handleSave() {
    if (!dirty) return
    setSaveErr(''); setSaveMsg('')
    if (!draft.name.trim()) { setSaveErr('Name cannot be empty'); return }
    if (!(draft.capacity_hrs_wk > 0)) { setSaveErr('Capacity must be at least 1 hour'); return }

    startTransition(async () => {
      if (spacesChanged) {
        const sr = await setMemberSpaces(m.id, draft.spaces)
        if (!sr.success) { setSaveErr(sr.error ?? 'Could not save the Spaces'); return }
      }
      const r = await updateMember(m.id, {
        name:            draft.name.trim(),
        role:            draft.role.trim(),
        capacity_hrs_wk: draft.capacity_hrs_wk,
        access:          draft.access,
        avatar_url:      draft.avatar_url,
        seniority:       draft.seniority,
      })
      if (r.success) {
        setSaveMsg('Saved')
        setTimeout(() => setSaveMsg(''), 3000)
      } else {
        setSaveErr(r.error ?? 'Could not save those changes')
      }
    })
  }

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setSaveErr(''); setSaveMsg('')
    setDraft(d => ({ ...d, [key]: value }))
  }

  /**
   * The value is read from the element, not from React state.
   *
   * These are `type=password` inputs on a page with sixteen of them, and a
   * browser password manager will autofill them without firing React's
   * onChange. State then stays empty while the box visibly holds a value, the
   * button sits disabled, and clicking it does nothing at all — which looks
   * exactly like "I reset the password and it didn't work".
   */
  function handleResetPassword() {
    const value = pwdRef.current?.value ?? newPwd
    if (!value || value.length < 6) { setPwdMsg('Min 6 characters'); return }
    startTransition(async () => {
      const r = await resetMemberPassword(m.id, value)
      if (r.success) {
        setNewPwd('')
        if (pwdRef.current) pwdRef.current.value = ''
        setPwdMsg(`Password set for ${m.name}`)
      } else {
        setPwdMsg(r.error ?? 'Failed')
      }
      setTimeout(() => setPwdMsg(''), 6000)
    })
  }

  /**
   * Set a generated password and show it once.
   *
   * Typing a temporary password into the box and then re-typing it into a
   * message is where the other half of "it still doesn't work" lives: a
   * trailing space picked up on the way, an l/1 or O/0 read wrong, and the
   * two no longer match. Generated from an alphabet with those characters
   * removed, set, then displayed for the admin to copy verbatim.
   */
  function handleGenerate() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
    const bytes = new Uint32Array(14)
    crypto.getRandomValues(bytes)
    const value = Array.from(bytes, n => alphabet[n % alphabet.length]).join('')

    setPwdMsg('')
    startTransition(async () => {
      const r = await resetMemberPassword(m.id, value)
      if (r.success) {
        setIssued(value)
        setPwdMsg(`Password set for ${m.name}`)
      } else {
        setPwdMsg(r.error ?? 'Failed')
        setTimeout(() => setPwdMsg(''), 6000)
      }
    })
  }

  const ownedStages = REVIEW_STAGES.filter(s => STAGE_META[s].owner_role === draft.role)
  const [more, setMore] = useState(false)
  const known = titles.includes(draft.role)
  const [custom, setCustom] = useState(!known && !!draft.role)
  /** Owner, 30 Nov 2026: a title brings its Spaces (ticked here; Save applies them, and any can be unticked). */
  function pickTitle(v: string) {
    if (v === '__other') { setCustom(true); return }
    setCustom(false)
    const add = startingSpacesFor(v).map(k => spaces.find(sp => sp.key === k)?.id).filter((x): x is string => !!x)
    setSaveErr(''); setSaveMsg('')
    setDraft(d => ({ ...d, role: v, spaces: [...new Set([...d.spaces, ...add])] }))
  }
  const toggleSpace = (id: string) => set('spaces', draft.spaces.includes(id) ? draft.spaces.filter(x => x !== id) : [...draft.spaces, id])
  const label: React.CSSProperties = { fontSize: '0.62rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--muted)' }
  const control: React.CSSProperties = {
    width: '100%', fontSize: '0.8rem', padding: '7px 9px', borderRadius: 8, border: '1px solid var(--line)',
    background: '#F6F6F4', color: 'var(--ink)', fontFamily: 'inherit', fontWeight: 600, minHeight: 36, boxSizing: 'border-box',
  }

  return (
    <div className="fx-mem" data-member-card={m.id} style={{
      padding: '16px 18px',
      borderTop: first ? 'none' : '1px solid #EFEFEC',
      opacity: isPending ? 0.6 : 1,
      background: dirty ? '#FDFCF3' : 'transparent',
    }}>
      {/* Who: photo, name, and their access at a glance. */}
      <div className="fx-mem-head" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{
          width: 40, height: 40, borderRadius: '50%', overflow: 'hidden',
          background: avatarColor(m.name), color: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '0.75rem', fontWeight: 700, flexShrink: 0,
        }}>
          <ImageWithFallback src={draft.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            fallback={<>{initials(draft.name || m.name)}</>} />
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            value={draft.name}
            aria-label={`Name of ${m.name}`}
            onChange={e => set('name', e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSave()}
            style={{
              fontWeight: 700, fontSize: '0.95rem', color: 'var(--ink)', background: 'transparent',
              border: '1px solid transparent', borderRadius: 6, padding: '2px 4px', margin: '-2px -4px',
              outline: 'none', fontFamily: 'inherit', minWidth: 0, flex: 1,
            }}
            onFocus={e => (e.target.style.borderColor = 'var(--line)')}
            onBlur={e => (e.target.style.borderColor = 'transparent')}
          />
          {isYou && <span style={{ fontWeight: 400, fontSize: '0.72rem', color: 'var(--muted)' }}>(you)</span>}
        </div>
        {m.has_password === false && (
          <span title="This account has no password yet and cannot sign in. Set one under Password & photo."
            style={{ fontSize: '0.65rem', fontWeight: 700, padding: '3px 9px', borderRadius: 99, background: '#FCEFD9', color: '#B9821A', whiteSpace: 'nowrap', flexShrink: 0 }}>
            No sign-in
          </span>
        )}
        <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '3px 9px', borderRadius: 99, background: ac.bg, color: ac.text, whiteSpace: 'nowrap', flexShrink: 0 }}>
          {m.access === 'admin' ? 'Admin' : m.access === 'superuser' ? 'Super User' : 'User'}
        </span>
      </div>

      {/* What: title, access, seniority, hours — labelled, in a grid that is two columns on a phone. */}
      <div className="fx-mem-grid">
        <label className="fx-mem-field fx-mem-title">
          <span style={label}>Title</span>
          {custom ? (
            <span style={{ display: 'flex', gap: 6 }}>
              <input value={draft.role} placeholder="Title" aria-label={`Title of ${m.name}`} data-member-title-input=""
                onChange={e => set('role', e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSave()} style={{ ...control, fontWeight: 500 }} />
              <button type="button" onClick={() => setCustom(false)} title="Choose from the list"
                style={{ ...control, width: 'auto', background: '#fff', cursor: 'pointer' }}>▾</button>
            </span>
          ) : (
            <select value={known ? draft.role : ''} aria-label={`Title of ${m.name}`} data-member-title="" onChange={e => pickTitle(e.target.value)} style={{ ...control, cursor: 'pointer' }}>
              {!known && <option value="" disabled>Choose a title</option>}
              {titles.map(x => <option key={x} value={x}>{x}</option>)}
              <option value="__other">Other…</option>
            </select>
          )}
        </label>
        <label className="fx-mem-field">
          <span style={label}>Access</span>
          <select value={draft.access} aria-label={`Access level of ${m.name}`} onChange={e => set('access', e.target.value as Draft['access'])} style={{ ...control, cursor: 'pointer' }}>
            {ACCESS_OPTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {seniorityLevels.length > 0 && (
          <label className="fx-mem-field" title="Changes what this person's complex work is estimated to cost">
            <span style={label}>Seniority</span>
            <select value={draft.seniority} aria-label={`Seniority of ${m.name}`} onChange={e => set('seniority', e.target.value)} style={{ ...control, cursor: 'pointer' }}>
              {seniorityLevels.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
            </select>
          </label>
        )}
        <label className="fx-mem-field">
          <span style={label}>Hours / week</span>
          <input type="number" min={1} max={168} inputMode="numeric" value={draft.capacity_hrs_wk}
            aria-label={`Weekly capacity of ${m.name} in hours`}
            onChange={e => set('capacity_hrs_wk', parseInt(e.target.value, 10) || 0)}
            onKeyDown={e => e.key === 'Enter' && handleSave()}
            style={{ ...control, textAlign: 'center' }} />
        </label>
      </div>

      {/* Where: the Spaces this person is in. Their boards and sheets are these Spaces'. */}
      {spaces.length > 0 && (
        <div className="fx-mem-spaces" data-member-spaces="">
          <span style={label}>Spaces</span>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {spaces.map(sp => {
              const on = draft.spaces.includes(sp.id)
              return (
                <button key={sp.id} type="button" aria-pressed={on} data-member-space={sp.id} onClick={() => toggleSpace(sp.id)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 32, padding: '0 12px', borderRadius: 999,
                    border: `1px solid ${on ? '#1B1A13' : 'var(--line)'}`, background: on ? '#1B1A13' : '#fff',
                    color: on ? '#fff' : 'var(--ink)', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                  }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: sp.color ?? '#9CA3AF' }} />
                  {sp.name}{on && <span aria-hidden="true"> ✓</span>}
                </button>
              )
            })}
          </span>
        </div>
      )}

      {ownedStages.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
          <span style={label}>Owns review</span>
          {ownedStages.map(stageId => {
            const meta = STAGE_META[stageId]
            return <span key={stageId} style={{ fontSize: '0.7rem', fontWeight: 600, padding: '3px 9px', borderRadius: 99, background: meta.color, color: '#fff' }}>{meta.label_en}</span>
          })}
        </div>
      )}

      {/* Save, and the rest tucked away: password and photo, and Remove. */}
      <div className="fx-mem-actions" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button
          onClick={handleSave}
          disabled={!dirty || isPending}
          aria-label={`Save changes to ${m.name}`}
          title={dirty ? `Save changes to ${m.name}` : 'No unsaved changes'}
          data-member-save=""
          style={{
            fontSize: '0.78rem', padding: '0 16px', minHeight: 36, borderRadius: 8,
            background: dirty ? '#4B7A12' : '#EFEFEC', color: dirty ? '#fff' : 'var(--muted)', border: 'none',
            cursor: dirty && !isPending ? 'pointer' : 'default', fontFamily: 'inherit', fontWeight: 700,
            whiteSpace: 'nowrap', opacity: isPending ? 0.5 : 1,
          }}
        >
          {isPending ? 'Saving…' : 'Save'}
        </button>
        {dirty && (
          <button onClick={() => { setDraft(draftOf(m, memberSpaces)); setCustom(false); setSaveErr(''); setSaveMsg('') }} disabled={isPending}
            aria-label={`Discard unsaved changes to ${m.name}`}
            style={{ fontSize: '0.78rem', padding: '0 12px', minHeight: 36, borderRadius: 8, background: 'transparent', color: 'var(--muted)', border: '1px solid var(--line)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600, whiteSpace: 'nowrap' }}>
            Discard
          </button>
        )}
        {(saveErr || saveMsg || dirty) && (
          <span role={saveErr ? 'alert' : undefined} style={{ fontSize: '0.72rem', fontWeight: 700, color: saveErr ? COLORS.coral : saveMsg ? '#4B7A12' : '#8A6414' }}>
            {saveErr || (saveMsg ? `✓ ${saveMsg}` : 'Unsaved changes')}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <button type="button" onClick={() => setMore(v => !v)} aria-expanded={more} data-member-more=""
          style={{ fontSize: '0.75rem', padding: '0 12px', minHeight: 36, borderRadius: 8, background: '#fff', color: 'var(--ink)', border: '1px solid var(--line)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600, whiteSpace: 'nowrap' }}>
          Password &amp; photo {more ? '▴' : '▾'}
        </button>
        <button
          onClick={isYou ? undefined : onRemove}
          disabled={isYou}
          aria-label={isYou ? "Can't remove yourself" : `Remove ${m.name}`}
          title={isYou ? "Can't remove yourself" : `Remove ${m.name}`}
          style={{ fontSize: '0.75rem', padding: '0 12px', minHeight: 36, borderRadius: 8, background: 'transparent', color: COLORS.coral, border: 'none', cursor: isYou ? 'default' : 'pointer', fontFamily: 'inherit', fontWeight: 700, opacity: isYou ? 0.3 : 1, whiteSpace: 'nowrap' }}
        >
          Remove
        </button>
      </div>

      {more && (
        <div className="fx-mem-more" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10, padding: 12, borderRadius: 10, background: '#F9F9F7', border: '1px solid #EFEFEC' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <input
              ref={pwdRef}
              type="password"
              name={`new-password-${m.id}`}
              autoComplete="new-password"
              placeholder={m.has_password === false ? 'Set a password' : 'New password'}
              defaultValue=""
              onChange={e => setNewPwd(e.target.value)}
              style={{ fontSize: '0.78rem', padding: '0 10px', minHeight: 36, borderRadius: 8, border: '1px solid var(--line)', background: '#fff', color: 'var(--ink)', outline: 'none', fontFamily: 'inherit', width: 160 }}
            />
            <button onClick={handleResetPassword} disabled={isPending}
              style={{ fontSize: '0.75rem', padding: '0 12px', minHeight: 36, borderRadius: 8, background: 'var(--ink)', color: '#fff', border: 'none', cursor: 'pointer', opacity: isPending ? 0.5 : 1, fontFamily: 'inherit', fontWeight: 600 }}>
              {m.has_password === false ? 'Set' : 'Reset'}
            </button>
            <button onClick={handleGenerate} disabled={isPending} title={`Generate a password for ${m.name} and show it once`}
              style={{ fontSize: '0.75rem', padding: '0 12px', minHeight: 36, borderRadius: 8, background: '#fff', color: 'var(--ink)', border: '1px solid var(--line)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600, opacity: isPending ? 0.5 : 1, whiteSpace: 'nowrap' }}>
              Generate
            </button>
            {pwdMsg && (
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: pwdMsg.startsWith('Password set') ? '#4B7A12' : COLORS.coral }}>
                {pwdMsg.startsWith('Password set') ? `✓ ${pwdMsg}` : pwdMsg}
              </span>
            )}
          </span>
          <div className="fx-member-photo" style={{ width: 230, maxWidth: '100%', minWidth: 0 }}>
            <ImageUpload value={draft.avatar_url} max={192} round disabled={isPending} onChange={v => set('avatar_url', v)} />
          </div>
        </div>
      )}

      {/* The generated password, shown once. It is not stored anywhere in
          readable form — closing this is the only chance to copy it. */}
      {issued && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, padding: '8px 10px', borderRadius: 9, background: '#FCEFD9', border: '1px solid #F0DCB4', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#8A6414' }}>Send this to {m.name} — it is not shown again:</span>
          <code style={{ fontSize: '0.82rem', fontWeight: 700, letterSpacing: '.03em', background: '#fff', border: '1px solid #F0DCB4', borderRadius: 6, padding: '4px 8px', color: 'var(--ink)', userSelect: 'all' }}>{issued}</code>
          <button onClick={() => { void navigator.clipboard?.writeText(issued) }}
            style={{ fontSize: '0.72rem', padding: '4px 10px', borderRadius: 6, background: 'var(--ink)', color: '#fff', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>Copy</button>
          <button onClick={() => { setIssued(''); setPwdMsg('') }}
            style={{ fontSize: '0.72rem', padding: '4px 8px', borderRadius: 6, background: 'transparent', color: '#8A6414', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>Done</button>
        </div>
      )}
    </div>
  )
}
