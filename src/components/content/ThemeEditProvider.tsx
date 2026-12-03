'use client'

/**
 * Spec 035: one theme editor for the whole app (contracts/ui.md §1).
 *
 * A view only says where a theme is (its id and the element that was clicked);
 * this provider owns the rule (src/lib/theme-rights.ts), the menu (Edit theme…,
 * + Pillar), the editor (the Content sheet's ThemeEditor), the save and the refresh.
 * The server rule in src/actions/content.ts is unchanged and still decides.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ContentTheme, Member } from '@/types/index'
import { saveTheme as saveThemeAction, savePillar as savePillarAction } from '@/actions/content'
import { mayEditTheme } from '@/lib/theme-rights'
import { SheetMenu, SheetPopover, type MenuItem } from '@/components/sheet/SheetMenu'
import { NamePrompt, ThemeEditor } from './ThemeEditor'
import type { ThemePatch } from './types'

type Result = { success: boolean; error?: string }
export interface ThemeEditSaves {
  saveTheme(id: string, patch: ThemePatch): Promise<Result>
  savePillar(themeId: string, p: { id?: string; name: string }): Promise<Result & { id?: string }>
}

export interface ThemeEditApi {
  /** A known theme (in this provider's themes). */
  has(themeId: string | null | undefined): boolean
  /** The theme, for its name and campaign colour. */
  theme(themeId: string | null | undefined): ContentTheme | undefined
  /** Admin, superuser or the theme's owner, and a known theme. */
  may(themeId: string | null | undefined): boolean
  /** The theme menu at the anchor: Edit theme…, and + Pillar when asked; `before` items come first (the badge's Change theme…). */
  menu(themeId: string, anchor: HTMLElement, opts?: { pillar?: boolean; before?: MenuItem[]; label?: string }): void
  /** The editor at the anchor. */
  edit(themeId: string, anchor: HTMLElement): void
}

const Ctx = createContext<ThemeEditApi | null>(null)
/** Null outside a provider: callers then show no entry point. */
export const useThemeEdit = () => useContext(Ctx)

/** The error codes saveTheme and savePillar return that have their own words (content.err.*). */
const THEME_ERRORS = ['may_not_edit_theme', 'not_a_theme', 'bad_frequency', 'bad_audience', 'duplicate_pillar', 'not_authenticated', 'not_found', 'emptyName']

type State =
  | null
  | { mode: 'menu'; themeId: string; anchor: HTMLElement; pillar: boolean; before: MenuItem[]; label?: string }
  | { mode: 'edit'; themeId: string; anchor: HTMLElement }
  | { mode: 'pillar'; themeId: string; anchor: HTMLElement }

export function ThemeEditProvider({ themes, members, me, api, children }: {
  themes: ContentTheme[]
  members: Member[]
  me: { id: string; access?: string | null }
  /** The board's optimistic saves; by default the server actions, then a refresh. */
  api?: ThemeEditSaves
  children: ReactNode
}) {
  const t = useTranslations('content')
  const router = useRouter()
  const [state, setState] = useState<State>(null)
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The same theme is listed once per Space sheet that holds it: its fields are the project's, so the first wins.
  const byId = useMemo(() => {
    const m = new Map<string, ContentTheme>()
    for (const th of themes) if (!m.has(th.id)) m.set(th.id, th)
    return m
  }, [themes])
  const meId = me.id, meAccess = me.access
  const has = useCallback((id: string | null | undefined) => !!id && byId.has(id), [byId])
  const theme = useCallback((id: string | null | undefined) => (id ? byId.get(id) : undefined), [byId])
  const may = useCallback((id: string | null | undefined) => !!id && mayEditTheme(byId.get(id), { id: meId, access: meAccess }), [byId, meId, meAccess])

  const menu = useCallback((themeId: string, anchor: HTMLElement, opts?: { pillar?: boolean; before?: MenuItem[]; label?: string }) => {
    if (may(themeId)) setState({ mode: 'menu', themeId, anchor, pillar: !!opts?.pillar, before: opts?.before ?? [], label: opts?.label })
  }, [may])
  const edit = useCallback((themeId: string, anchor: HTMLElement) => {
    if (may(themeId)) setState({ mode: 'edit', themeId, anchor })
  }, [may])
  const value = useMemo<ThemeEditApi>(() => ({ has, theme, may, menu, edit }), [has, theme, may, menu, edit])

  const close = useCallback((restoreFocus: boolean) => {
    setState(s => {
      if (restoreFocus && s) requestAnimationFrame(() => s.anchor.isConnected && s.anchor.focus())
      return null
    })
  }, [])
  const say = (text: string) => {
    if (timer.current) clearTimeout(timer.current)
    setToast(prev => ({ text, n: (prev?.n ?? 0) + 1 }))
    timer.current = setTimeout(() => setToast(null), 3000)
  }
  const why = (code?: string) => (code && THEME_ERRORS.includes(code) ? t(`err.${code}` as 'err.generic') : t('err.generic'))
  const saves: ThemeEditSaves = api ?? {
    saveTheme: async (id, patch) => { const r = await saveThemeAction(id, patch); if (r.success) router.refresh(); return r },
    savePillar: async (id, p) => { const r = await savePillarAction(id, p); if (r.success) router.refresh(); return r },
  }

  const open = state ? byId.get(state.themeId) : undefined
  let layer: ReactNode = null
  if (state && open) {
    if (state.mode === 'menu') {
      const items: MenuItem[] = [
        ...state.before.map(it => ({ ...it, onSelect: () => { setState(null); it.onSelect() } })),
        { key: 'edit', text: t('theme.edit'), label: t('theme.edit'), onSelect: () => setState({ mode: 'edit', themeId: open.id, anchor: state.anchor }) },
      ]
      if (state.pillar) items.push({ key: 'pillar', text: t('theme.addPillar'), label: t('theme.addPillar'), onSelect: () => setState({ mode: 'pillar', themeId: open.id, anchor: state.anchor }) })
      layer = <SheetMenu anchor={state.anchor} label={state.label ?? t('theme.menu', { name: open.name })} items={items} onClose={close} />
    } else if (state.mode === 'edit') {
      layer = (
        <SheetPopover anchor={state.anchor} label={t('editor.title', { name: open.name })} onClose={close}>
          <ThemeEditor theme={open} members={members} onCancel={() => close(true)}
                       onSave={async patch => { const r = await saves.saveTheme(open.id, patch); if (!r.success) return why(r.error); close(true); say(t('theme.saved')); return null }} />
        </SheetPopover>
      )
    } else {
      layer = (
        <SheetPopover anchor={state.anchor} label={t('pillar.newName')} onClose={close}>
          <NamePrompt title={t('pillar.newName')} saveLabel={t('editor.save')} cancelLabel={t('editor.cancel')} onCancel={() => close(true)}
                      onSave={async name => { const r = await saves.savePillar(open.id, { name }); if (!r.success) return why(r.error); close(true); say(t('pillar.saved')); return null }} />
        </SheetPopover>
      )
    }
  }

  return (
    <Ctx.Provider value={value}>
      {children}
      {layer}
      <div className="fx-sheet-toast" role="status" aria-live="polite" data-theme-toast="">
        {toast && <span key={toast.n} className="fx-sheet-toast-in">{toast.text}</span>}
      </div>
    </Ctx.Provider>
  )
}
