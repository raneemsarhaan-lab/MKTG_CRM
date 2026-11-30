'use client'

import { useState } from 'react'
import type { Member, ContentType, SLAConfig, WorkspaceSettings } from '@/types/index'
import { TeamSettings } from './TeamSettings'
import { WorkflowSettings } from './WorkflowSettings'
import { useTranslations } from 'next-intl'
import { DueDateSettings } from './DueDateSettings'
import { DEFAULT_RULE, type DueRule } from '@/lib/due-dates'
import { BrandSettings, type BrandWithAssets } from './BrandSettings'
import { Diagnostics } from './Diagnostics'
import { WorkloadSettings } from './WorkloadSettings'
import { FillLists } from './FillLists'
import { SpacesSettings } from './SpacesSettings'

type Tab = 'team' | 'spaces' | 'brands' | 'workflow' | 'due' | 'diagnostics' | 'workload' | 'sheets'

interface SettingsViewProps {
  /** Owner, 30 Nov 2026: live Spaces and their members, for Settings › Team. */
  teamSpaces?: { id: string; key: string; name: string; color: string | null; memberIds: string[] }[]
  seniorityLevels?: { key: string; label: string }[]
  workload?: {
    settings: { hoursPerStepDay: number; capacityPeriodEnd: string | null
                complexityThresholdDays: number; supervisingRole: string }
    levels: { key: string; label: string; effortFactor: number; supervisionRate: number }[]
    roles: string[]
  }
  members: Member[]
  currentUserId: string
  brands: BrandWithAssets[]
  contentTypes: ContentType[]
  slaConfig: SLAConfig
  workspaceSettings: WorkspaceSettings
  /** Spec 021 (US4): the switches a brand follows until it has its own. */
  brandFeatureDefaults?: import('@/types/index').BrandFeatures
  /** The due-date rule (Settings › Due Dates). */
  dueRule?: DueRule
}

export function SettingsView({ teamSpaces = [], seniorityLevels, workload, members, currentUserId, brands, contentTypes, slaConfig, workspaceSettings, brandFeatureDefaults = {}, dueRule }: SettingsViewProps) {
  const [tab, setTab] = useState<Tab>('team')
  const tDue = useTranslations('dates.settings')

  const tabBtn = (active: boolean): React.CSSProperties => ({
    fontSize: '0.82rem', fontWeight: 700, padding: '8px 18px',
    borderRadius: 7, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
    background: active ? '#fff' : 'transparent',
    color: active ? 'var(--ink)' : 'var(--muted)',
    boxShadow: active ? '0 1px 3px rgba(16,16,11,.12)' : 'none',
    transition: 'all 0.15s',
  })

  return (
    <div style={{ overflowY: 'auto', height: '100%', background: '#F6F6F4' }}>
      {/* 40px of padding either side is 80 of a 390px screen. globals.css
          narrows it there; the class is the only handle it has, because the
          padding is inline and a stylesheet cannot outrank that. */}
      <div className="fx-settings" style={{ maxWidth: 900, margin: '0 auto', padding: '36px 40px 60px' }}>

        {/* Page header */}
        <div style={{ marginBottom: 28 }}>
          <p style={{ fontWeight: 700, fontSize: '0.62rem', letterSpacing: '.18em', textTransform: 'uppercase', color: 'var(--muted)', margin: '0 0 8px' }}>
            Admin
          </p>
          <div style={{ height: 2, width: 32, background: '#C8F24E', borderRadius: 2, marginBottom: 14 }} />
          <h1 style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '1.5rem', color: 'var(--ink)', margin: 0 }}>
            Settings
          </h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--muted)', margin: '6px 0 0' }}>
            Controls for your team and workflow.
          </p>
        </div>

        {/* Tab switcher */}
        {/* Five tabs on one line come to 488px. On a phone that put Workload
            and Diagnostics past the right edge of a container that scrolls
            without saying so — two settings pages with no way to find them.
            globals.css wraps this to two rows there. */}
        <div className="fx-tabs" style={{
          display: 'inline-flex', borderRadius: 10, padding: 4,
          background: '#EBEBEB', marginBottom: 28, gap: 2,
        }}>
          <button style={tabBtn(tab === 'team')} onClick={() => setTab('team')}>
            Team &amp; Access
          </button>
          <button style={tabBtn(tab === 'spaces')} onClick={() => setTab('spaces')} data-settings-tab="spaces">
            Spaces
          </button>
          <button style={tabBtn(tab === 'brands')} onClick={() => setTab('brands')}>
            Brands
          </button>
          <button style={tabBtn(tab === 'workflow')} onClick={() => setTab('workflow')}>
            SLA &amp; Workflow
          </button>
          <button style={tabBtn(tab === 'due')} onClick={() => setTab('due')} data-settings-tab="due">
            {tDue('tab')}
          </button>
          <button style={tabBtn(tab === 'workload')} onClick={() => setTab('workload')}>
            Workload
          </button>
          <button style={tabBtn(tab === 'sheets')} onClick={() => setTab('sheets')} data-settings-tab="sheets">
            Sheets
          </button>
          <button style={tabBtn(tab === 'diagnostics')} onClick={() => setTab('diagnostics')}>
            Diagnostics
          </button>
        </div>

        {/* Tab content */}
        {tab === 'team' && (
          <TeamSettings members={members} currentUserId={currentUserId} seniorityLevels={seniorityLevels} spaces={teamSpaces} />
        )}
        {tab === 'spaces' && <SpacesSettings members={members} />}
        {tab === 'brands' && <BrandSettings brands={brands} defaults={brandFeatureDefaults} workspaceNineStage={workspaceSettings.nine_stage_default} />}
        {tab === 'due' && <DueDateSettings rule={dueRule ?? DEFAULT_RULE} />}
        {tab === 'workload' && workload && (
          <WorkloadSettings settings={workload.settings} levels={workload.levels} roles={workload.roles} />
        )}
        {tab === 'diagnostics' && <Diagnostics />}
        {tab === 'sheets' && <FillLists />}
        {tab === 'workflow' && (
          <WorkflowSettings
            contentTypes={contentTypes}
            slaConfig={slaConfig}
            workspaceSettings={workspaceSettings}
          />
        )}
      </div>
    </div>
  )
}
