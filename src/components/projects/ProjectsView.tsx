'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ContentTheme, Member } from '@/types/index'
import { ThemeEditProvider, useThemeEdit } from '@/components/content/ThemeEditProvider'
import type { ProjectView, StepView, SubstepView } from '@/lib/projects'
import {
  statsOf, portfolioStats, horizon, weeksOf, spanOf, byBrand,
  isLate, todayISO, UNASSIGNED,
} from '@/lib/projects'
import {
  UI, TILE, font, card, control, input,
  trackOf, TRACK_STYLE, personColor, durationTone,
} from '@/lib/board-ui'
import { initials } from '@/lib/utils'
import { looksLikeList, parsePastedList } from '@/lib/paste-list'
import type { MemberInput, LevelRates } from '@/lib/workload'
import { WorkloadPanel } from './WorkloadPanel'
import {
  toggleProjectFocus, updateProject, updateStep, setStepDone,
  convertStepToTask, addStep, addSteps, addSubstep, removeStep, removeProject, createProject,
  createTaskInProject,
} from '@/actions/projects'

/**
 * Portfolio — Aspiring and Focus.
 *
 * Built to "Momentum Portfolio - Design Spec.md". Every measurement here is from
 * that file; where a number looks arbitrary it is because the spec names it.
 *
 * Aspiring is the whole portfolio; Focus is the subset being worked on now.
 * One list with a flag rather than two plans, so a project cannot drift into
 * two versions of itself — the toggle switches which subset is shown and the
 * star moves a project between them.
 */

interface Props {
  projects: ProjectView[]
  brands:   { id: string; name: string; color: string; logo_url?: string | null }[]
  members:  MemberInput[]
  settings: {
    hoursPerStepDay: number
    capacityPeriodEnd: string | null
    complexityThresholdDays: number
    supervisingRole: string
  }
  levels:    Record<string, LevelRates>
  levelList: { key: string; label: string }[]
  /** Full portfolio rights: delete a project, move it in and out of Focus. */
  isAdmin:   boolean
  /** Admin or superuser — may rename, rebrand and create projects. */
  canManage: boolean
  /** Who is looking. A project they hold a step in is one of theirs to maintain. */
  viewerId:  string
  /** Spec 035: every theme, its live task count, the people (for the editor's owner list) and who is looking. */
  themes:       ContentTheme[]
  themeTasks:   Record<string, number>
  themeMembers: Member[]
  me:           { id: string; access: string }
}

type Tab  = 'overview' | 'projects' | 'timeline' | 'weeks' | 'workload'
type List = 'focus' | 'aspiring' | 'themes'

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const fmt = (iso: string | null) => {
  if (!iso) return '—'
  const [, m, d] = iso.split('-')
  return `${+d} ${MONTHS[+m - 1]}`
}

/**
 * Can this viewer maintain this project?
 *
 * Mirrors holdsAStepIn() in the server action — the check that actually
 * counts. This one only decides what is worth rendering.
 */
const canMaintain = (p: ProjectView, viewerId: string, canManage: boolean) =>
  canManage || p.steps.some(s => s.assigneeId === viewerId)

export function ProjectsView({ projects, brands, members, settings, levels, levelList, isAdmin, canManage, viewerId, themes, themeTasks, themeMembers, me }: Props) {
  const tThemes = useTranslations('themeEdit.list')
  const [list, setList]   = useState<List>('focus')
  const [tab, setTab]     = useState<Tab>('overview')
  const [error, setError] = useState('')
  const today = todayISO()

  const shown = useMemo(
    () => (list === 'focus' ? projects.filter(p => p.focus) : projects),
    [projects, list],
  )
  const stats = useMemo(() => portfolioStats(shown, today), [shown, today])

  return (
    <div style={{ overflowY: 'auto', height: '100%', background: '#FFFFFF' }}>
      {/* §2 — main padding and the 20px rhythm between every top-level section */}
      <div className="fx-proj" style={{
        maxWidth: 1336, padding: '24px 26px 34px 38px',
        display: 'flex', flexDirection: 'column', gap: 20,
      }}>

        {/* ── §4 Header ───────────────────────────────────────────────── */}
        {/* The title and the Focus / Aspiring toggle beside it do not both fit
            on a phone; globals.css lets the toggle drop to its own line. */}
        <header className="fx-proj-head" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 24 }}>
          <div>
            <div style={font.eyebrow}>Projects</div>
            <svg width="46" height="7" viewBox="0 0 46 7" fill="none" aria-hidden="true"
                 style={{ display: 'block', margin: '5px 0 8px' }}>
              <path d="M2 4.5C12 2 34 2 44 4" stroke={UI.lime} strokeWidth="4" strokeLinecap="round" />
            </svg>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <h1 style={{ ...font.title, margin: 0 }}>
                {list === 'focus' ? 'Focus' : list === 'aspiring' ? 'Aspiring' : tThemes('filter')}
              </h1>
              <TitleSparkle />
            </div>
            <p style={{ ...font.subtitle, margin: '7px 0 0' }}>
              {list === 'focus'
                ? 'What the team is working on now.'
                : list === 'aspiring' ? 'Everything planned — Focus is drawn from this list.' : tThemes('subtitle')}
            </p>
          </div>

          {/* Segmented toggle */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 4,
            background: UI.surface, borderRadius: 999, padding: 5, flexShrink: 0,
          }}>
            {(['focus', 'aspiring', 'themes'] as List[]).map(l => {
              const active = list === l
              const n = l === 'focus' ? projects.filter(p => p.focus).length : l === 'themes' ? themes.length : projects.length
              return (
                <button key={l} onClick={() => setList(l)} aria-pressed={active} data-projects-filter={l}
                        style={{
                          height: 40, padding: '0 26px', borderRadius: 999, border: 'none',
                          cursor: 'pointer', fontFamily: 'inherit', fontSize: 14,
                          background: active ? UI.lime : 'transparent',
                          fontWeight: active ? 700 : 600,
                          color: active ? UI.ink : UI.soft,
                        }}>
                  {l === 'focus' ? 'Focus' : l === 'aspiring' ? 'Aspiring' : tThemes('filter')} · {n}
                </button>
              )
            })}
          </div>
        </header>

        {error && (
          <p role="alert" style={{ fontSize: 13, color: UI.redStrong, margin: 0 }}>{error}</p>
        )}

        {/* Spec 035: every theme in one list, with Edit for admins, superusers and the theme's owner. */}
        {list === 'themes' ? (
          <ThemeEditProvider themes={themes} members={themeMembers} me={me}>
            <ThemesList themes={themes} tasks={themeTasks} members={themeMembers} />
          </ThemeEditProvider>
        ) : <>

        {/* ── §5 KPI row ──────────────────────────────────────────────── */}
        {/* Five tiles across a 390px screen is 64px each. Two across on a
            phone — see .fx-kpi-row. */}
        <div className="fx-kpi-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 14 }}>
          <Kpi tile={TILE.purple} stroke={UI.purple} icon="folder"
               label="Projects" value={String(stats.projects)} caption="Active projects" />
          <Kpi tile={TILE.lime} stroke={UI.green} icon="check"
               label="Steps done" value={`${stats.done}/${stats.steps}`}
               caption={`${stats.percent}% completed`} bar={stats.percent} />
          <Kpi tile={TILE.amber} stroke={UI.amber} icon="clock"
               label="Late" value={String(stats.late)}
               caption={stats.late === 0 ? 'No late steps' : `${stats.late} behind`}
               captionTone={stats.late === 0 ? UI.green : UI.redStrong} />
          <Kpi tile={TILE.indigo} stroke={UI.indigo} icon="calendar"
               label="Next 7 days" value={String(stats.dueThisWeek)} caption="Steps coming up" />
          <Kpi tile={TILE.red} stroke={UI.red} icon="calendarDot"
               label="Days planned" value={String(Math.round(stats.daysPlanned))}
               caption={`${stats.runwayDays} working days left`} />
        </div>

        {/* ── §6 Workload Horizon ─────────────────────────────────────── */}
        <Horizon projects={shown} today={today} />

        {/* ── §7 View tabs ────────────────────────────────────────────── */}
        {/* Overview / Projects / Timeline / Weeks / Workload. inline-flex
            sizes to its contents, so on a phone the last two sat past the
            edge with nothing to say they were there. */}
        <div className="fx-tabs" style={{
          display: 'inline-flex', alignSelf: 'flex-start', alignItems: 'center', gap: 4,
          border: `1px solid ${UI.border}`, borderRadius: 14, padding: 6, background: '#FFFFFF',
        }}>
          {(['overview', 'projects', 'timeline', 'weeks', ...(isAdmin ? ['workload' as Tab] : [])] as Tab[]).map(t => {
            const active = tab === t
            return (
              <button key={t} onClick={() => setTab(t)} aria-pressed={active}
                      style={{
                        height: 42, padding: '0 20px', borderRadius: 10, border: 'none',
                        display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer',
                        fontFamily: 'inherit', fontSize: 13.5,
                        background: active ? UI.limeTint2 : 'transparent',
                        fontWeight: active ? 700 : 600,
                        color: active ? UI.ink : UI.textSecond,
                      }}>
                <TabIcon name={t} active={active} />
                {t === 'overview' ? 'Overview' : t === 'projects' ? 'Projects'
                  : t === 'timeline' ? 'Timeline' : t === 'weeks' ? 'Weeks' : 'Workload'}
              </button>
            )
          })}
        </div>

        {tab === 'overview' && (
          <Overview projects={shown} today={today} brands={brands} isAdmin={isAdmin} onError={setError} />
        )}
        {tab === 'projects' && (
          <ProjectList projects={shown} today={today} brands={brands} members={members}
                       isAdmin={isAdmin} canManage={canManage} viewerId={viewerId} onError={setError} />
        )}
        {tab === 'workload' && isAdmin && (
          <WorkloadPanel
            projects={shown}
            scopeLabel={list === 'focus' ? 'Focus' : 'Aspiring'}
            members={members}
            settings={settings}
            levels={levels}
            isAdmin={isAdmin}
            today={today}
            onError={setError}
          />
        )}
        {tab === 'timeline' && <Timeline projects={shown} today={today} />}
        {tab === 'weeks'    && <Weeks projects={shown} today={today} />}

        {canManage && tab === 'projects' && <NewProject onError={setError} />}
        </>}
      </div>
    </div>
  )
}

/* ── Spec 035: the Themes list ───────────────────────────────────────── */

function ThemesList({ themes, tasks, members }: { themes: ContentTheme[]; tasks: Record<string, number>; members: Member[] }) {
  const t = useTranslations('themeEdit')
  const tc = useTranslations('content.theme')
  const tCamp = useTranslations('campaign')
  const tEdit = useTranslations('cardEdit')
  const te = useThemeEdit()
  const nameOf = new Map(members.map(m => [m.id, m.name]))
  if (!themes.length) return <p style={{ color: UI.textSecond, fontSize: 14, margin: 0 }}>{t('list.empty')}</p>
  const th = { textAlign: 'start' as const, padding: '8px 10px', fontSize: 11, letterSpacing: '.05em', textTransform: 'uppercase' as const, color: UI.textSecond, fontWeight: 700, borderBottom: `1px solid ${UI.border}` }
  const td = { padding: '10px', borderBottom: `1px solid ${UI.border}`, fontSize: 13.5, color: UI.ink, verticalAlign: 'middle' as const }
  return (
    <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
      <table data-themes-list="" style={{ borderCollapse: 'collapse', width: '100%', minWidth: 560 }}>
        <thead><tr>
          <th style={th}>{tEdit('theme')}</th>
          <th style={th}>{t('list.owner')}</th>
          <th style={th}>{t('list.frequency')}</th>
          <th style={{ ...th, textAlign: 'end' }}>{t('list.tasks')}</th>
          <th style={th}><span className="sr-only">{t('list.edit')}</span></th>
        </tr></thead>
        <tbody>
          {themes.map(x => (
            <tr key={x.id} data-theme-row={x.id}>
              <td style={td}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {x.campaign && <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: '50%', background: `var(--${x.campaign_color ?? 'campaign-1'})`, flex: 'none' }} />}
                  <b style={{ fontWeight: 700 }}>{x.name}</b>
                  {x.campaign && <span style={{ color: UI.textSecond, fontSize: 12 }}>· {tCamp('label')}</span>}
                </span>
              </td>
              <td style={td}>{(x.owner_id && nameOf.get(x.owner_id)) || tc('noOwner')}</td>
              <td style={td}>{x.frequency_count ? tc(x.frequency_period === 'month' ? 'perMonth' : 'perWeek', { n: x.frequency_count }) : tc('noFrequency')}</td>
              <td style={{ ...td, textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{tasks[x.id] ?? 0}</td>
              <td style={{ ...td, textAlign: 'end' }}>
                {te?.may(x.id) && (
                  <button type="button" data-theme-row-edit="" aria-label={t('button', { name: x.name })} onClick={e => te.edit(x.id, e.currentTarget)}
                    style={{ border: `1px solid ${UI.border}`, background: '#FFFFFF', borderRadius: 8, padding: '5px 12px', font: 'inherit', fontSize: 12.5, fontWeight: 600, color: UI.ink, cursor: 'pointer' }}>
                    {t('list.edit')}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ── §5 KPI card ─────────────────────────────────────────────────────── */

function Kpi({ tile, stroke, icon, label, value, caption, captionTone, bar }: {
  tile: string; stroke: string; icon: string
  label: string; value: string; caption: string
  captionTone?: string; bar?: number
}) {
  return (
    <div style={{ ...card, padding: '16px 16px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
        <span style={{
          width: 42, height: 42, borderRadius: 12, background: tile, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon name={icon} size={20} stroke={stroke} width={2.1} />
        </span>
        <span style={{ ...font.kpiLabel, textTransform: 'uppercase' }}>{label}</span>
      </div>
      <div style={{ ...font.kpiValue, marginTop: 12 }}>{value}</div>
      <div style={{
        marginTop: 8, fontSize: 12.5,
        fontWeight: captionTone ? 700 : 500,
        color: captionTone ?? UI.soft,
      }}>
        {caption}
      </div>
      {bar !== undefined && (
        <div style={{ marginTop: 9, height: 6, borderRadius: 999, background: UI.track, overflow: 'hidden' }}>
          <div style={{ width: `${Math.min(100, bar)}%`, height: '100%', background: UI.limeDot, borderRadius: 999 }} />
        </div>
      )}
    </div>
  )
}

/* ── §6 Workload Horizon ─────────────────────────────────────────────── */

function Horizon({ projects, today }: { projects: ProjectView[]; today: string }) {
  const cells = horizon(projects, today, 21)
  const counts = cells.map(c => c.steps.length)
  const peak = Math.max(...counts, 1)

  // §6: the axis runs in steps of 5 and 15 units = 108px. Keep that scale when
  // the real peak is under 15; beyond it the axis grows so nothing is clipped.
  const axisTop = Math.max(15, Math.ceil(peak / 5) * 5)
  const PLOT = 116
  const height = (n: number) => (n === 0 ? 3 : Math.max(4, Math.round((n / axisTop) * 108)))

  const [hover, setHover] = useState<number | null>(null)

  return (
    <div style={{ ...card, borderRadius: 18, padding: '18px 22px 14px', position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <Icon name="bars" size={19} stroke={UI.purple} width={2.2} />
          <span style={{ fontWeight: 800, fontSize: 12.5, letterSpacing: '0.06em', color: UI.textPrimary }}>
            WORKLOAD HORIZON · NEXT 21 DAYS
          </span>
        </div>
        <span style={{ ...control, height: 38, padding: '0 14px', borderRadius: 10, gap: 9 }}>
          <Icon name="calendar" size={16} stroke={UI.muted} width={2.1} />
          <span style={{ fontWeight: 600, fontSize: 13, color: UI.textPrimary }}>Daily view</span>
          <Icon name="chevron" size={15} stroke={UI.muted} width={2.4} style={{ marginLeft: 2 }} />
        </span>
      </div>

      {/* Twenty-one day columns and their date labels need about 470px before
          the digits start colliding. On a phone that is wider than the card,
          and because the 1fr track cannot shrink past its contents the whole
          page was left draggable sideways. globals.css lets the plot scroll
          inside the card instead, with the y-axis staying put. */}
      <div className="fx-horizon" style={{ display: 'grid', gridTemplateColumns: '28px 1fr', gap: 8, marginTop: 20 }}>
        <div style={{
          height: PLOT, display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
          textAlign: 'right', paddingBottom: 1, fontWeight: 600, fontSize: 11, color: UI.faintest,
        }}>
          {[axisTop, Math.round(axisTop * 2 / 3), Math.round(axisTop / 3), 0].map((n, i) => <span key={i}>{n}</span>)}
        </div>

        <div>
          <div style={{ position: 'relative', height: PLOT }}>
            {[0, 38.6, 77.3].map(t => (
              <div key={t} style={{ position: 'absolute', left: 0, right: 0, top: t, borderTop: `1px dashed ${UI.gridLine}` }} />
            ))}
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, borderTop: `1px solid ${UI.axisLine}` }} />

            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end', gap: 10 }}>
              {cells.map((c, i) => {
                const zero = c.steps.length === 0
                const isToday = c.date === today
                return (
                  <div
                    key={c.date}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    style={{
                      flex: 1, height: height(c.steps.length),
                      background: zero ? UI.zeroBar : isToday ? UI.limeDeep : UI.lime,
                      borderRadius: zero ? '2px 2px 0 0' : '3px 3px 0 0',
                    }}
                  />
                )
              })}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 9 }}>
            {cells.map(c => {
              const isToday = c.date === today
              return (
                <span key={c.date} style={{
                  flex: 1, textAlign: 'center', fontSize: 11.5,
                  fontWeight: isToday ? 800 : 600,
                  color: isToday ? UI.ink : UI.faintest,
                }}>
                  {c.date.slice(8)}
                </span>
              )
            })}
          </div>
        </div>
      </div>

      {hover !== null && (
        <div style={{
          // Centred on the hovered column: the plot starts after the 28px axis
          // and its 8px gap, so the bar's midpoint is (i + 0.5) / n across it.
          position: 'absolute',
          left: `calc(22px + 36px + ${((hover + 0.5) / cells.length) * 100}% - ${((36 + 22) * (hover + 0.5)) / cells.length}px)`,
          bottom: -18,
          background: UI.ink, color: '#FFFFFF', borderRadius: 8, padding: '8px 13px',
          fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', zIndex: 2,
          boxShadow: '0 6px 16px rgba(20,19,26,0.22)', transform: 'translateX(-50%)',
        }}>
          {fmt(cells[hover].date)} — {cells[hover].steps.length} step(s)
        </div>
      )}
    </div>
  )
}

/* ── §8 Overview: brand groups of project cards ──────────────────────── */

function Overview({ projects, today, brands, isAdmin, onError }: {
  projects: ProjectView[]; today: string
  brands: { id: string; name: string; color: string; logo_url?: string | null }[]
  isAdmin: boolean; onError: (s: string) => void
}) {
  const groups = byBrand(projects)
  if (!groups.length) return <Empty>No projects in this list yet.</Empty>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {groups.map(([brandName, list]) => (
        <section key={brandName} style={{ ...card, borderRadius: 18, padding: '16px 18px 18px' }}>
          <BrandHeader name={brandName} count={list.length} brands={brands} />
          {/* Three project cards across becomes one on a phone — see .fx-col1 */}
          <div className="fx-col1" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, marginTop: 16 }}>
            {list.map(p => (
              <ProjectCard key={p.id} project={p} today={today} isAdmin={isAdmin} onError={onError} />
            ))}
          </div>
          {brandName === UNASSIGNED && (
            <p style={{ fontSize: 12.5, color: UI.soft, margin: '12px 0 0' }}>
              These have no brand. Set one on the Projects tab.
            </p>
          )}
        </section>
      ))}
    </div>
  )
}

function ProjectCard({ project: p, today, isAdmin, onError }: {
  project: ProjectView; today: string; isAdmin: boolean; onError: (s: string) => void
}) {
  const s = statsOf(p, today)
  const track = TRACK_STYLE[trackOf(p, today)]
  const tile = p.standing ? TILE.purple : s.late ? TILE.red : TILE.lime
  const stroke = p.standing ? UI.purple : s.late ? UI.red : '#4C8C1F'

  return (
    <div style={{ border: `1px solid ${UI.border}`, borderRadius: 14, padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 13 }}>
        <span style={{
          width: 52, height: 52, borderRadius: 14, background: tile, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon name={p.standing ? 'pencil' : 'rocket'} size={24} stroke={stroke} width={2} />
        </span>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <span style={{
              flex: 1, fontWeight: 700, fontSize: 14.5, letterSpacing: '-0.01em',
              color: UI.textPrimary, textWrap: 'pretty' as React.CSSProperties['textWrap'],
            }}>
              {p.name}
            </span>
            <FocusStar project={p} isAdmin={isAdmin} onError={onError} />
          </div>

          {p.standing ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 7 }}>
              <span style={{
                padding: '4px 8px', borderRadius: 6, background: UI.purpleTint,
                fontWeight: 800, fontSize: 10, letterSpacing: '0.04em', color: UI.purple,
              }}>
                STANDING
              </span>
              <span style={{ fontWeight: 500, fontSize: 12.5, color: UI.soft }}>due {fmt(p.dueDate)}</span>
            </div>
          ) : (
            <div style={{ marginTop: 6, fontWeight: 500, fontSize: 12.5, color: UI.soft }}>
              due {fmt(p.dueDate)}
            </div>
          )}
        </div>
      </div>

      <div style={{ marginTop: 14, height: 6, borderRadius: 999, background: UI.track, overflow: 'hidden' }}>
        <div style={{ width: `${s.percent}%`, height: '100%', background: UI.limeDot, borderRadius: 999 }} />
      </div>

      <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontWeight: 500, fontSize: 11.5, color: UI.soft }}>
          {s.done}/{s.total} steps · {Math.round(s.daysPlanned)}d planned
          {s.nextDue && ` · next ${fmt(s.nextDue)}`}
        </span>
        <span style={{
          padding: '4px 9px', borderRadius: 6, fontWeight: 700, fontSize: 10.5,
          background: track.bg, color: track.fg, whiteSpace: 'nowrap',
        }}>
          {track.label}
        </span>
      </div>
    </div>
  )
}

function BrandHeader({ name, count, brands, right }: {
  name: string; count: number
  brands: { name: string; color: string; logo_url?: string | null }[]
  right?: React.ReactNode
}) {
  const b = brands.find(x => x.name === name)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
      <span style={{
        width: 28, height: 28, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
        background: b?.color ?? UI.faintest, color: '#FFFFFF',
        fontWeight: 800, fontSize: 13,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {b?.logo_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={b.logo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : name[0]?.toUpperCase()}
      </span>
      <span style={font.cardTitle}>{name}</span>
      <span style={{
        minWidth: 24, height: 22, padding: '0 7px', borderRadius: 999,
        background: UI.purpleTint, color: UI.purple, fontWeight: 700, fontSize: 11.5,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {count}
      </span>
      {right ?? null}
    </div>
  )
}

/* ── Projects tab — the editable list ────────────────────────────────── */

function ProjectList({ projects, today, brands, members, isAdmin, canManage, viewerId, onError }: {
  projects: ProjectView[]; today: string
  brands: { id: string; name: string; color: string; logo_url?: string | null }[]
  members: { id: string; name: string }[]
  isAdmin: boolean; canManage: boolean; viewerId: string; onError: (s: string) => void
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {byBrand(projects).map(([brandName, list]) => (
        <section key={brandName} style={{ ...card, borderRadius: 18, padding: '16px 18px 18px' }}>
          <BrandHeader name={brandName} count={list.length} brands={brands} />
          <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
            {list.map(p => (
              <ProjectRow key={p.id} project={p} today={today} brands={brands}
                          members={members} isAdmin={isAdmin} canManage={canManage}
                          canEdit={canMaintain(p, viewerId, canManage)} onError={onError} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function ProjectRow({ project: p, today, brands, members, isAdmin, canManage, canEdit, onError }: {
  project: ProjectView; today: string
  brands: { id: string; name: string; color: string }[]
  members: { id: string; name: string }[]
  /** Delete, and the Focus star. */
  isAdmin: boolean
  /** Rename and rebrand — admin or superuser. */
  canManage: boolean
  /** Maintain rights: the delivery date, and the steps inside. */
  canEdit: boolean
  onError: (s: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [isPending, start] = useTransition()
  const [newStep, setNewStep] = useState('')
  const [newTask, setNewTask] = useState('')
  const [confirming, setConfirming] = useState(false)
  const s = statsOf(p, today)

  function act(fn: () => Promise<{ success: boolean; error?: string }>) {
    onError('')
    start(async () => {
      const r = await fn()
      if (!r.success) onError(r.error ?? 'That change could not be saved')
    })
  }

  return (
    <div style={{ border: `1px solid ${UI.border}`, borderRadius: 14, opacity: isPending ? 0.7 : 1 }}>
      {/* Chevron, name, badges, due date, brand, ★, ✕. Everything from the
          due date onwards was off the right edge on a phone; the row wraps
          there — see .fx-step-row. */}
      <div className="fx-step-row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px' }}>
        <button onClick={() => setOpen(!open)} aria-expanded={open}
                aria-label={`${open ? 'Collapse' : 'Expand'} ${p.name}`}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, lineHeight: 0 }}>
          <Icon name="chevron" size={15} stroke={UI.muted} width={2.4}
                style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
        </button>

        {canManage ? (
          /* This was already editable and nobody could tell: a transparent
             border on a transparent background is indistinguishable from a
             heading. It now lights up under the pointer and takes a real
             border once focused, so the rename is discoverable rather than
             merely possible. */
          <input className="fx-step-name" defaultValue={p.name} aria-label={`Rename ${p.name}`}
                 title="Click to rename"
                 onBlur={e => {
                   e.currentTarget.style.background = 'transparent'
                   e.currentTarget.style.borderColor = 'transparent'
                   const v = e.target.value.trim()
                   if (v && v !== p.name) act(() => updateProject(p.id, { name: v }))
                 }}
                 onFocus={e => { e.currentTarget.style.background = '#FFFFFF'; e.currentTarget.style.borderColor = UI.purple }}
                 onMouseEnter={e => { if (document.activeElement !== e.currentTarget) e.currentTarget.style.background = UI.groupBg }}
                 onMouseLeave={e => { if (document.activeElement !== e.currentTarget) e.currentTarget.style.background = 'transparent' }}
                 style={{ ...input, flex: 1, fontWeight: 700, fontSize: 14.5,
                          border: '1px solid transparent', background: 'transparent',
                          cursor: 'text', transition: 'background .12s, border-color .12s' }} />
        ) : (
          <span className="fx-step-name" style={{ flex: 1, fontWeight: 700, fontSize: 14.5, color: UI.textPrimary }}>{p.name}</span>
        )}

        {p.standing && (
          <span style={{
            padding: '4px 8px', borderRadius: 6, background: UI.purpleTint,
            fontWeight: 800, fontSize: 10, letterSpacing: '0.04em', color: UI.purple,
          }}>STANDING</span>
        )}
        <span style={{ fontWeight: 500, fontSize: 11.5, color: UI.soft, whiteSpace: 'nowrap' }}>
          {s.done}/{s.total} steps
        </span>

        {/* The delivery date moves when the work moves, so anyone delivering it
            can record that. The brand is portfolio shape — admin only. */}
        {canEdit ? (
          <input type="date" defaultValue={p.dueDate ?? ''} aria-label={`Due date of ${p.name}`}
                 onChange={e => act(() => updateProject(p.id, { due_date: e.target.value || null }))}
                 style={{ ...input, width: 150 }} />
        ) : (
          <span style={{ fontWeight: 500, fontSize: 12.5, color: UI.soft }}>due {fmt(p.dueDate)}</span>
        )}

        {canManage && (
          <select value={p.brandId ?? ''} aria-label={`Brand of ${p.name}`}
                  onChange={e => act(() => updateProject(p.id, { brand_id: e.target.value || null }))}
                  style={{ ...input, width: 168 }}>
            <option value="">— no brand —</option>
            {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}

        <FocusStar project={p} isAdmin={isAdmin} onError={onError} />

        {isAdmin && (
          <button onClick={() => setConfirming(true)} aria-label={`Remove ${p.name}`}
                  title={`Remove ${p.name}`}
                  style={{ border: 'none', background: 'transparent', color: UI.redStrong,
                           cursor: 'pointer', fontSize: 13, padding: 3, flexShrink: 0 }}>
            ✕
          </button>
        )}
      </div>

      {/* Deleting a project takes every step with it, which a step's own ✕
          does not — so this one asks first, and says how much goes. */}
      {confirming && (
        <div role="alertdialog" aria-label={`Remove ${p.name}?`}
             style={{
               borderTop: `1px solid ${UI.groupLine}`, background: '#FEF6F7',
               padding: '11px 14px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
             }}>
          <span style={{ flex: 1, fontWeight: 600, fontSize: 12.5, color: UI.textPrimary, minWidth: 220 }}>
            Remove <strong>{p.name}</strong>
            {s.total > 0 && <> and its {s.total} step{s.total === 1 ? '' : 's'}</>}?
            {' '}This cannot be undone.
            {p.steps.some(st => st.taskId) && ' Steps already on the board keep their tasks.'}
          </span>
          <button onClick={() => { setConfirming(false); act(() => removeProject(p.id)) }}
                  style={{ ...PILL, background: UI.redStrong, color: '#FFFFFF', border: 'none', fontWeight: 700 }}>
            Remove project
          </button>
          <button onClick={() => setConfirming(false)} style={PILL}>Cancel</button>
        </div>
      )}

      {open && (
        <div style={{ borderTop: `1px solid ${UI.groupLine}`, background: UI.groupBg, padding: '12px 14px 14px 40px', display: 'grid', gap: 6 }}>
          {p.steps.map(st => (
            <StepRow key={st.id} step={st} today={today} members={members}
                     isAdmin={isAdmin} canEdit={canEdit} onError={onError} />
          ))}
          {!p.steps.length && <p style={{ fontSize: 13, color: UI.soft }}>No steps yet.</p>}

          {/* A task under this project, raised here rather than on the board.
              A step is a plan item measured in days; this is the work itself,
              which is what most of a project actually consists of. */}
          {isAdmin && (
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <input value={newTask} onChange={e => setNewTask(e.target.value)}
                     onKeyDown={e => {
                       if (e.key === 'Enter' && newTask.trim()) {
                         act(async () => {
                           const r = await createTaskInProject(p.id, newTask)
                           setNewTask('')
                           return r
                         })
                       }
                     }}
                     aria-label={`Add a task to ${p.name}`}
                     placeholder="Add a task to this project"
                     style={{ ...input, flex: 1 }} />
              <button onClick={() => {
                        if (!newTask.trim()) return
                        act(async () => {
                          const r = await createTaskInProject(p.id, newTask)
                          setNewTask('')
                          return r
                        })
                      }}
                      style={PRIMARY}>Add task</button>
            </div>
          )}

          {canEdit && (
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <input value={newStep} onChange={e => setNewStep(e.target.value)}
                     onKeyDown={e => { if (e.key === 'Enter' && newStep.trim()) { act(() => addStep(p.id, newStep)); setNewStep('') } }}
                     /* A pasted list becomes one step per line. No preview here,
                        unlike the task form: the steps appear immediately in the
                        list above, each already editable and removable, so the
                        result is the review. */
                     onPaste={e => {
                       const text = e.clipboardData.getData('text/plain')
                       if (!text || !looksLikeList(text)) return
                       e.preventDefault()
                       const { names } = parsePastedList(text)
                       setNewStep('')
                       act(() => addSteps(p.id, names))
                     }}
                     aria-label={`Add a step to ${p.name}`}
                     placeholder="Add a step — or paste a list" style={{ ...input, flex: 1 }} />
              <button onClick={() => { if (newStep.trim()) { act(() => addStep(p.id, newStep)); setNewStep('') } }}
                      style={PRIMARY}>Add</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function StepRow({ step, today, members, isAdmin, canEdit, onError }: {
  step: StepView; today: string
  members: { id: string; name: string }[]
  /** Pushing a step to the board stays admin work. */
  isAdmin: boolean
  /** Maintaining it — name, duration, date, owner, milestone, removal. */
  canEdit: boolean
  onError: (s: string) => void
}) {
  const [isPending, start] = useTransition()
  const [done, setDone] = useState(step.done)
  useEffect(() => { setDone(step.done) }, [step.done])

  const subs = step.substeps ?? []
  const subsDone = subs.filter(x => x.done).length
  // Open when there is something to see. Breaking a step down is worth doing
  // precisely because the pieces are visible.
  const [subsOpen, setSubsOpen] = useState(subs.length > 0)
  const [newSub, setNewSub] = useState('')

  const late = isLate({ ...step, done }, today)

  function act(fn: () => Promise<{ success: boolean; error?: string }>) {
    onError('')
    start(async () => {
      const r = await fn()
      if (!r.success) onError(r.error ?? 'That change could not be saved')
    })
  }

  return (
    <div style={{ display: 'grid', gap: 5 }}>
    {/* Up to nine controls on one line when you can edit. It wraps on a
        phone — see .fx-step-row. */}
    <div className="fx-step-row" style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '9px 12px',
      background: '#FFFFFF', border: `1px solid ${late ? '#F6D9DE' : UI.border}`,
      borderRadius: 12, opacity: isPending ? 0.7 : 1,
    }}>
      <input type="checkbox" checked={done} aria-label={`${step.name} done`}
             onChange={e => {
               const next = e.target.checked
               setDone(next); onError('')
               start(async () => {
                 const r = await setStepDone(step.id, next)
                 if (!r.success) { setDone(!next); onError(r.error ?? 'Could not save that') }
               })
             }}
             style={{ width: 18, height: 18, accentColor: UI.purple, cursor: 'pointer', flexShrink: 0 }} />

      {canEdit ? (
        <input className="fx-step-name" defaultValue={step.name} aria-label={`Name of ${step.name}`}
               onBlur={e => { const v = e.target.value.trim(); if (v && v !== step.name) act(() => updateStep(step.id, { name: v })) }}
               style={{ ...input, flex: 1, border: '1px solid transparent', background: 'transparent',
                        textDecoration: done ? 'line-through' : 'none', color: done ? UI.soft : UI.textPrimary }} />
      ) : (
        <span className="fx-step-name" style={{ flex: 1, fontWeight: 600, fontSize: 13.5, textDecoration: done ? 'line-through' : 'none', color: done ? UI.soft : UI.textPrimary }}>
          {step.name}
        </span>
      )}

      {canEdit ? (
        <>
          <input type="number" min={0} step={0.5} defaultValue={step.durationDays}
                 aria-label={`Duration of ${step.name} in days`}
                 onBlur={e => { const v = parseFloat(e.target.value); if (!isNaN(v) && v !== step.durationDays) act(() => updateStep(step.id, { duration_days: v })) }}
                 style={{ ...input, width: 68, textAlign: 'center' }} />
          <input type="date" defaultValue={step.dueDate ?? ''} aria-label={`Due date of ${step.name}`}
                 onChange={e => act(() => updateStep(step.id, { due_date: e.target.value || null }))}
                 style={{ ...input, width: 148 }} />
          <select value={step.assigneeId ?? ''} aria-label={`Assignee of ${step.name}`}
                  onChange={e => act(() => updateStep(step.id, { assignee_id: e.target.value || null }))}
                  style={{ ...input, width: 150 }}>
            <option value="">— unassigned —</option>
            {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </>
      ) : (
        <>
          <span style={{ width: 34, textAlign: 'right', fontWeight: 700, fontSize: 12, color: durationTone(step.durationDays) }}>
            {step.durationDays}d
          </span>
          <span style={{ width: 62, textAlign: 'right', fontWeight: 500, fontSize: 12.5, color: late ? UI.redStrong : UI.soft }}>
            {fmt(step.dueDate)}
          </span>
          {step.assigneeName && <Avatar name={step.assigneeName} size={28} />}
        </>
      )}

      {step.taskId ? (
        <a href={`/board?task=${step.taskId}`} style={{ ...PILL, textDecoration: 'none', color: UI.textPrimary }}>
          <Icon name="arrow" size={14} stroke={UI.purple} width={2.4} /> board
        </a>
      ) : isAdmin ? (
        <button onClick={() => act(() => convertStepToTask(step.id))} style={PILL}>
          <Icon name="arrow" size={14} stroke={UI.purple} width={2.4} /> board
        </button>
      ) : null}

      {canEdit && (
        <>
          {/* Milestone — a marked point in the plan. Still ordinary planned
              work in every days figure; the star marks that it matters. */}
          <button onClick={() => act(() => updateStep(step.id, { milestone: !step.milestone }))}
                  aria-pressed={!!step.milestone}
                  aria-label={step.milestone ? `Unmark ${step.name} as a milestone` : `Mark ${step.name} as a milestone`}
                  title={step.milestone ? 'A milestone' : 'Mark as a milestone'}
                  style={{
                    border: 'none', background: 'transparent', cursor: 'pointer',
                    fontSize: 14, padding: 3, lineHeight: 1, flexShrink: 0,
                    color: step.milestone ? UI.star : '#D8D8DF',
                  }}>
            ★
          </button>

          {/* Complexity — blank hands the step back to the workspace
              threshold; an explicit choice survives the threshold changing. */}
          <select value={step.complexity ?? ''}
                  aria-label={`Complexity of ${step.name}`}
                  title="Overrides the workspace duration threshold for this step"
                  onChange={e => act(() => updateStep(step.id, {
                    complexity: (e.target.value || null) as 'simple' | 'complex' | null,
                  }))}
                  style={{ ...input, width: 96, appearance: 'none',
                           color: step.complexity ? UI.textPrimary : UI.faintest }}>
            <option value="">auto</option>
            <option value="simple">simple</option>
            <option value="complex">complex</option>
          </select>
        </>
      )}

      {/* Removing a step is part of maintaining the plan — a plan you can
          correct but not prune still goes stale. Deleting the whole project
          is the admin-only one; that takes other people's steps with it. */}
      {/* Break-down. A step with pieces says how many are done, so the row
          carries its own progress without opening it. */}
      {(canEdit || subs.length > 0) && (
        <button onClick={() => setSubsOpen(o => !o)}
                aria-expanded={subsOpen}
                aria-label={subs.length
                  ? `${subsDone} of ${subs.length} sub-steps of ${step.name}`
                  : `Break ${step.name} into sub-steps`}
                title={subs.length ? 'Sub-steps' : 'Break this into sub-steps'}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0,
                  border: 'none', background: subs.length ? UI.groupBg : 'transparent',
                  borderRadius: 7, padding: '3px 7px', cursor: 'pointer',
                  fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700,
                  color: subs.length ? UI.purple : UI.faintest,
                }}>
          <Icon name="chevron" size={12} stroke={subs.length ? UI.purple : UI.faintest} width={2.4}
                style={{ transform: subsOpen ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
          {subs.length ? `${subsDone}/${subs.length}` : '+'}
        </button>
      )}

      {canEdit && (
        <button onClick={() => act(() => removeStep(step.id))} aria-label={`Remove ${step.name}`}
                style={{ border: 'none', background: 'transparent', color: UI.redStrong, cursor: 'pointer', fontSize: 13, padding: 3 }}>
          ✕
        </button>
      )}
    </div>

    {/* The pieces. Indented under the step and deliberately plainer than it —
        a sub-step has no duration and no date, so there is nothing else to
        show. See parent_id in the schema for why it carries neither. */}
    {subsOpen && (
      <div style={{ display: 'grid', gap: 4, marginInlineStart: 26 }}>
        {subs.map(ss => (
          <SubstepRow key={ss.id} sub={ss} members={members} canEdit={canEdit} onError={onError} />
        ))}
        {canEdit && (
          <input value={newSub} onChange={e => setNewSub(e.target.value)}
                 onKeyDown={e => {
                   if (e.key === 'Enter' && newSub.trim()) {
                     act(() => addSubstep(step.id, newSub)); setNewSub('')
                   }
                 }}
                 onBlur={() => { if (newSub.trim()) { act(() => addSubstep(step.id, newSub)); setNewSub('') } }}
                 aria-label={`Add a sub-step to ${step.name}`}
                 placeholder="Add a sub-step"
                 style={{ ...input, fontSize: 12.5, padding: '6px 10px', background: '#FFFFFF' }} />
        )}
        {!subs.length && !canEdit && (
          <p style={{ margin: 0, fontSize: 12, color: UI.soft }}>No sub-steps.</p>
        )}
      </div>
    )}
    </div>
  )
}

/**
 * One piece of a step.
 *
 * Everything here is an ordinary step underneath — the same actions tick it
 * off, rename it and remove it — so nothing new is enforced. What is different
 * is what it shows: no duration, no date, no board link, because a sub-step
 * has none of those and drawing empty controls for them would suggest it does.
 */
function SubstepRow({ sub, members, canEdit, onError }: {
  sub: SubstepView
  members: { id: string; name: string }[]
  canEdit: boolean
  onError: (s: string) => void
}) {
  const [isPending, start] = useTransition()
  const [done, setDone] = useState(sub.done)
  useEffect(() => { setDone(sub.done) }, [sub.done])

  function act(fn: () => Promise<{ success: boolean; error?: string }>) {
    onError('')
    start(async () => {
      const r = await fn()
      if (!r.success) onError(r.error ?? 'That change could not be saved')
    })
  }

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '5px 10px',
      background: '#FFFFFF', border: `1px solid ${UI.border}`, borderRadius: 9,
      opacity: isPending ? 0.7 : 1,
    }}>
      <input type="checkbox" checked={done} aria-label={`${sub.name} done`}
             onChange={e => {
               const next = e.target.checked
               setDone(next); onError('')
               start(async () => {
                 const r = await setStepDone(sub.id, next)
                 if (!r.success) { setDone(!next); onError(r.error ?? 'Could not save that') }
               })
             }}
             style={{ width: 15, height: 15, accentColor: UI.purple, cursor: 'pointer', flexShrink: 0 }} />

      {canEdit ? (
        <input defaultValue={sub.name} aria-label={`Name of ${sub.name}`}
               onBlur={e => { const v = e.target.value.trim(); if (v && v !== sub.name) act(() => updateStep(sub.id, { name: v })) }}
               style={{ ...input, flex: 1, fontSize: 12.5, padding: '3px 6px',
                        border: '1px solid transparent', background: 'transparent',
                        textDecoration: done ? 'line-through' : 'none',
                        color: done ? UI.soft : UI.textPrimary }} />
      ) : (
        <span style={{ flex: 1, fontSize: 12.5, fontWeight: 500,
                       textDecoration: done ? 'line-through' : 'none',
                       color: done ? UI.soft : UI.textPrimary }}>
          {sub.name}
        </span>
      )}

      {canEdit ? (
        <select value={sub.assigneeId ?? ''} aria-label={`Assignee of ${sub.name}`}
                onChange={e => act(() => updateStep(sub.id, { assignee_id: e.target.value || null }))}
                style={{ ...input, width: 138, fontSize: 12.5, padding: '3px 6px' }}>
          <option value="">— unassigned —</option>
          {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      ) : (
        sub.assigneeName && <Avatar name={sub.assigneeName} size={22} />
      )}

      {canEdit && (
        <button onClick={() => act(() => removeStep(sub.id))} aria-label={`Remove ${sub.name}`}
                style={{ border: 'none', background: 'transparent', color: UI.redStrong,
                         cursor: 'pointer', fontSize: 12, padding: 2 }}>
          ✕
        </button>
      )}
    </div>
  )
}

/* ── Timeline & Weeks ────────────────────────────────────────────────── */

function Timeline({ projects, today }: { projects: ProjectView[]; today: string }) {
  const rows = projects
    .map(p => ({ p, span: spanOf(p) }))
    .filter((r): r is { p: ProjectView; span: { start: string; end: string } } => r.span !== null)

  if (!rows.length) return <Empty>Nothing in this list has dates yet.</Empty>

  const all = rows.flatMap(r => [r.span.start, r.span.end]).concat(today).sort()
  const min = all[0], max = all[all.length - 1]
  const ms  = (d: string) => new Date(d + 'T00:00:00').getTime()
  const pct = (d: string) => ((ms(d) - ms(min)) / Math.max(1, ms(max) - ms(min))) * 100

  return (
    <div style={{ ...card, borderRadius: 18, padding: '18px 22px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: 11, color: UI.faintest, marginBottom: 12 }}>
        <span>{fmt(min)}</span><span>{fmt(max)}</span>
      </div>
      <div style={{ position: 'relative', display: 'grid', gap: 8 }}>
        <div style={{ position: 'absolute', left: `${pct(today)}%`, top: 0, bottom: 0, width: 2, background: UI.limeDeep, zIndex: 1 }} />
        {rows.map(({ p, span }) => {
          const left = pct(span.start)
          const width = Math.max(1.5, pct(span.end) - left)
          return (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{
                width: 200, fontWeight: 600, fontSize: 12.5, color: UI.textPrimary,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>{p.name}</span>
              <div style={{ position: 'relative', flex: 1, height: 20, background: UI.track, borderRadius: 6 }}>
                <div title={`${fmt(span.start)} → ${fmt(span.end)}`}
                     style={{
                       position: 'absolute', left: `${left}%`, width: `${width}%`, top: 3, bottom: 3,
                       background: p.brandColor ?? UI.lime, borderRadius: 5, minWidth: 5,
                     }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Weeks({ projects, today }: { projects: ProjectView[]; today: string }) {
  const weeks = weeksOf(projects, today)
  if (!weeks.length) return <Empty>Nothing outstanding has a date.</Empty>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {weeks.map(w => (
        <div key={w.start} style={{
          ...card, borderRadius: 18, padding: '16px 18px',
          border: w.current ? `1.5px solid ${UI.limeCta}` : `1px solid ${UI.border}`,
          background: w.current ? UI.limeBg : '#FFFFFF',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
            <span style={{ ...font.cardTitle, fontSize: 14 }}>
              {fmt(w.start)} – {fmt(w.end)}
              {w.current && <span style={{ color: UI.purple, fontWeight: 700 }}> · this week</span>}
            </span>
            <span style={{
              height: 21, padding: '0 9px', borderRadius: 999, background: UI.track,
              fontWeight: 600, fontSize: 11, color: UI.muted,
              display: 'flex', alignItems: 'center',
            }}>
              {w.items.length} step{w.items.length === 1 ? '' : 's'}
            </span>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {w.items.map(it => (
              <li key={it.id} style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 13 }}>
                <span style={{ width: 62, fontWeight: 500, fontSize: 12.5, color: UI.soft }}>{fmt(it.dueDate)}</span>
                <span style={{ flex: 1, fontWeight: 600, color: isLate(it, today) ? UI.redStrong : UI.textPrimary }}>{it.name}</span>
                <span style={{ fontWeight: 500, fontSize: 11.5, color: UI.soft }}>{it.project.name}</span>
                {it.assigneeName && <Avatar name={it.assigneeName} size={24} />}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

/* ── shared bits ─────────────────────────────────────────────────────── */

function FocusStar({ project, isAdmin, onError }: {
  project: ProjectView; isAdmin: boolean; onError: (s: string) => void
}) {
  const [isPending, start] = useTransition()
  if (!isAdmin) return project.focus ? <span title="In Focus" style={{ color: UI.star, fontSize: 15 }}>★</span> : null
  return (
    <button
      onClick={() => start(async () => {
        const r = await toggleProjectFocus(project.id)
        if (!r.success) onError(r.error ?? 'Could not change that')
      })}
      title={project.focus ? 'Remove from Focus' : 'Add to Focus'}
      aria-pressed={project.focus}
      style={{
        border: 'none', background: 'transparent', cursor: 'pointer', padding: 0,
        fontSize: 15, lineHeight: 1, opacity: isPending ? 0.4 : 1, flexShrink: 0,
        color: project.focus ? UI.star : '#D8D8DF',
      }}
    >★</button>
  )
}

function NewProject({ onError }: { onError: (s: string) => void }) {
  const [name, setName] = useState('')
  const [isPending, start] = useTransition()
  return (
    <div style={{ display: 'flex', gap: 10 }}>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="New project…"
             style={{ ...input, width: 280 }} />
      <button
        disabled={!name.trim() || isPending}
        onClick={() => start(async () => {
          const r = await createProject(name)
          if (r.success) setName(''); else onError(r.error ?? 'Could not create that')
        })}
        style={{ ...PRIMARY, opacity: name.trim() ? 1 : 0.45 }}
      >
        Add project
      </button>
    </div>
  )
}

function Avatar({ name, size }: { name: string; size: number }) {
  return (
    <span title={name} style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: personColor(name), color: '#FFFFFF',
      fontWeight: 800, fontSize: size * 0.4,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>{initials(name)}</span>
  )
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p style={{ fontSize: 14, color: UI.soft, padding: '26px 0' }}>{children}</p>
)

function TitleSparkle() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true" style={{ marginTop: 4 }}>
      {[[15,2,15,7],[15,23,15,28],[2,15,7,15],[23,15,28,15],[6,6,9.5,9.5],[20.5,20.5,24,24],[20.5,9.5,24,6],[6,24,9.5,20.5]]
        .map(([x1,y1,x2,y2], i) => (
          <path key={i} d={`M${x1} ${y1}L${x2} ${y2}`} stroke={UI.limeDot} strokeWidth="2.6" strokeLinecap="round" />
        ))}
    </svg>
  )
}

function TabIcon({ name, active }: { name: Tab; active: boolean }) {
  const stroke = active ? UI.ink : UI.muted
  const map: Record<Tab, React.ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
               <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    projects: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
    timeline: <><path d="M4 6h10M4 12h16M4 18h7" /></>,
    weeks:    <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
    workload: <><path d="M4 20V10M10 20V4M16 20v-7M22 20v-4" /></>,
  }
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill={active && name === 'overview' ? UI.ink : 'none'}
         stroke={stroke} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {map[name]}
    </svg>
  )
}

function Icon({ name, size, stroke, width, style }: {
  name: string; size: number; stroke: string; width: number; style?: React.CSSProperties
}) {
  const paths: Record<string, React.ReactNode> = {
    folder:   <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
    check:    <><circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5L16 9.5" /></>,
    clock:    <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
    calendar: <><rect x="3" y="4.5" width="18" height="17" rx="2.5" /><path d="M16 2.5v4M8 2.5v4M3 10h18" /></>,
    calendarDot: <><rect x="3" y="4.5" width="18" height="17" rx="2.5" /><path d="M16 2.5v4M8 2.5v4M3 10h18" /><circle cx="12" cy="15.5" r="1.6" fill={stroke} stroke="none" /></>,
    bars:     <><path d="M4 20V10M10 20V4M16 20v-7M22 20v-4" /></>,
    chevron:  <path d="M6 9l6 6 6-6" />,
    arrow:    <><path d="M5 12h13" /><path d="m12 5 7 7-7 7" /></>,
    rocket:   <><path d="M12 3c3.5 2.5 5 6 5 9l-5 4-5-4c0-3 1.5-6.5 5-9z" /><circle cx="12" cy="10" r="2" /><path d="M7 15l-2 4 4-1.5M17 15l2 4-4-1.5" /></>,
    pencil:   <><path d="M4 20h4L20 8a2.8 2.8 0 0 0-4-4L4 16z" /><path d="M14 6l4 4" /></>,
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke}
         strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
      {paths[name]}
    </svg>
  )
}

const PILL: React.CSSProperties = {
  height: 32, padding: '0 14px', border: `1px solid ${UI.borderInput}`, borderRadius: 999,
  display: 'inline-flex', alignItems: 'center', gap: 7, background: '#FFFFFF',
  fontWeight: 600, fontSize: 12.5, color: UI.textPrimary, cursor: 'pointer',
  fontFamily: 'inherit', whiteSpace: 'nowrap', flexShrink: 0,
}
const PRIMARY: React.CSSProperties = {
  height: 42, padding: '0 20px', borderRadius: 10, border: 'none',
  background: UI.purple, color: '#FFFFFF', fontWeight: 700, fontSize: 13.5,
  cursor: 'pointer', fontFamily: 'inherit',
}
