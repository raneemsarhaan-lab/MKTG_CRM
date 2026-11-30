import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { getSessionMember } from '@/lib/authz'
import { GreetingHeader } from '@/components/myboard/GreetingHeader'
import { PushOffer } from '@/components/notifications/PushOffer'
import { loadHome, type HomeTask } from '@/lib/home'
import { DEFAULT_TZ, teamClock, teamDay } from '@/lib/notify/days'
import { avatarColor, initials } from '@/lib/utils'

export const dynamic = 'force-dynamic'

/**
 * Home (approved design `design/home.html`): the alerts bar while alerts are
 * off on this device, the greeting with three badges, what's assigned to you
 * and your unread mentions and replies.
 */
export default async function HomePage() {
  const member = await getSessionMember()
  if (!member) redirect('/login')
  const now = new Date()
  const tz = process.env.NOTIFY_TZ || DEFAULT_TZ
  const today = teamDay(now, tz)
  const locale = await getLocale()
  const t = await getTranslations('home')
  const data = await loadHome({ id: member.id, role: member.role, locale }, today)

  const dateFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  const ago = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
  const since = (iso: string) => {
    const mins = Math.round((Date.parse(iso) - now.getTime()) / 60_000)
    if (mins > -60) return ago.format(Math.min(mins, -1), 'minute')
    if (mins > -60 * 24) return ago.format(Math.round(mins / 60), 'hour')
    return ago.format(Math.round(mins / 1440), 'day')
  }
  const dueText = (x: HomeTask) =>
    x.state === 'late' ? t('late', { n: x.daysLate }) : x.state === 'today' ? t('dueToday') : x.due ? dateFmt.format(new Date(`${x.due}T12:00:00Z`)) : ''

  const badge = (kind: 'overdue' | 'today' | 'review', n: number, icon: React.ReactNode) => (
    <span className={`fx-home-badge is-${kind}`} title={t(kind, { n })} aria-label={t(kind, { n })} data-home-badge={kind}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
      {n}
    </span>
  )
  const badges = (
    <div className="fx-home-badges">
      {badge('overdue', data.counts.overdue, <><circle cx="12" cy="12" r="9" /><path d="M12 7v5" /><path d="M12 16h.01" /></>)}
      {badge('today', data.counts.today, <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>)}
      {badge('review', data.counts.review, <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>)}
    </div>
  )

  return (
    <div className="fx-myboard fx-home" style={{ padding: '28px 44px 44px' }}>
      <PushOffer variant="home" />
      <GreetingHeader firstName={member.name.split(' ')[0]} today={today} hour={teamClock(now, tz).h} toggle={badges} home />

      <div className="fx-home-grid">
        <section className="fx-home-card" aria-labelledby="home-assigned" data-home-assigned="">
          <header>
            <div><h2 id="home-assigned">{t('assigned')}</h2><p>{t('assignedSub')}</p></div>
            <Link href="/board">{t('openBoard')}</Link>
          </header>
          {data.tasks.length === 0 ? <p className="fx-home-empty">{t('assignedEmpty')}</p> : (
            <ul className="fx-home-tasks">
              {data.tasks.map(x => (
                <li key={x.id} data-home-task={x.id}>
                  <div className="fx-home-task-main">
                    <span className="fx-home-task-name">{x.name}</span>
                    <span className="fx-home-meta">
                      <span className="fx-home-folder" title={t('folderTip')} data-folder={x.folder}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                        {t(`folder.${x.folder}`)}
                      </span>
                      {x.state !== 'none' && <span className={`fx-home-due is-${x.state}`}>{dueText(x)}</span>}
                    </span>
                  </div>
                  <Link className="fx-home-open" href={`/board?task=${x.id}`} aria-label={t('open', { name: x.name })} title={t('open', { name: x.name })}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M8 7h9v9" /></svg>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="fx-home-card" aria-labelledby="home-mentions" data-home-mentions="">
          <header>
            <div><h2 id="home-mentions">{t('mentions')}</h2></div>
            <Link href="/notifications">{t('allNotifications')}</Link>
          </header>
          {data.mentions.length === 0 ? <p className="fx-home-empty">{t('mentionsEmpty')}</p> : (
            <ul className="fx-home-mentions">
              {data.mentions.map(m => (
                <li key={m.id}>
                  <Link href={m.href} data-home-mention={m.id}>
                    {m.actor?.avatar_url
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img className="fx-home-av" src={m.actor.avatar_url} alt="" />
                      : <span className="fx-home-av" aria-hidden="true" style={{ background: avatarColor(m.actor?.name ?? 'M') }}>{initials(m.actor?.name ?? 'M')}</span>}
                    <span>
                      <span className="fx-home-men-tx" dangerouslySetInnerHTML={{ __html: m.html }} />
                      {m.snippet && <span className="fx-home-men-q">“{m.snippet}”</span>}
                      <span className="fx-home-men-at">{since(m.at)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
