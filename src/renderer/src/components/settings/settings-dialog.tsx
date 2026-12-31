import { Bot, Database, Gauge, Package, Puzzle, Settings, SquareSlash, Webhook, Wrench, X } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '@/components/motion/page-header'
import { AgentsSection } from '@/components/settings/agents-section'
import { CommandsSection } from '@/components/settings/commands-section'
import { ExtensionsSection } from '@/components/settings/extensions-section'
import { HooksSection } from '@/components/settings/hooks-section'
import { ModelsSection } from '@/components/settings/models-section'
import { RunsSection } from '@/components/settings/runs-section'
import { OpenSdkConfigAction, SdksSection } from '@/components/settings/sdks-section'
import { ToolsSection } from '@/components/settings/tools-section'
import type { SettingsSection } from '@/components/settings/settings-context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { agentHost } from '@/host/agent-client'
import { useI18n, type Locale } from '@/i18n'
import './settings.css'

const SECTIONS: { id: SettingsSection; label: string; icon: typeof Settings }[] = [
  { id: 'general', label: 'General', icon: Settings },
  { id: 'models', label: 'Models', icon: Database },
  { id: 'runs', label: 'Runs', icon: Gauge },
  { id: 'agents', label: 'Agents', icon: Bot },
  { id: 'extensions', label: 'Extensions', icon: Puzzle },
  { id: 'sdks', label: 'SDKs', icon: Package },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'hooks', label: 'Hooks', icon: Webhook },
  { id: 'commands', label: 'Commands', icon: SquareSlash },
]

function SectionBody({ section }: { section: SettingsSection }) {
  if (section === 'general') return <GeneralSection />
  if (section === 'runs') return <RunsSection />
  if (section === 'tools') return <ToolsSection />
  if (section === 'agents') return <AgentsSection />
  if (section === 'extensions') return <ExtensionsSection />
  if (section === 'sdks') return <SdksSection />
  if (section === 'hooks') return <HooksSection />
  if (section === 'commands') return <CommandsSection />
  return <ModelsSection />
}

/** Shared Settings content used by the main Settings page and the dialog opened from Chat. */
export function SettingsView({ section, onSection, mode }: {
  section: SettingsSection
  onSection: (section: SettingsSection) => void
  mode: 'page' | 'dialog'
}) {
  const { t } = useI18n()
  const sections = SECTIONS.map((item) => ({ ...item, label: t(item.label) }))
  const current = sections.find((item) => item.id === section) ?? sections[0]
  const navButtons = sections.map(({ id, label, icon: Icon }) => (
    <Button
      key={id}
      type="button"
      variant={id === section ? 'secondary' : 'ghost'}
      size="sm"
      data-section={id}
      aria-current={id === section ? 'true' : undefined}
      onClick={() => onSection(id)}
      className="h-9 min-w-0 justify-start rounded-lg px-3 text-[13px] font-normal aria-current:font-medium"
    >
      <Icon data-icon="inline-start" strokeWidth={1.7} />
      <span className="truncate">{label}</span>
    </Button>
  ))
  const actions = (
    <>
      {section === 'models' && <OpenConfigAction />}
      {section === 'sdks' && <OpenSdkConfigAction />}
    </>
  )

  if (mode === 'page') {
    return (
      <div className="st-root flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <PageHeader
          sticky
          className="page-header-solid"
          size="lg"
          width="max-w-6xl"
          title={t('Settings')}
          description={t('Models, runs, agents, extensions, tools, and interface preferences.')}
        />
        <div className="@container/settings w-full flex-1">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-4 px-4 pb-12 @min-[44rem]/settings:grid-cols-[12rem_minmax(0,1fr)] @min-[44rem]/settings:items-start @min-[56rem]/workspace:px-8">
            <nav aria-label={t('Settings sections')} className="flex min-w-0 flex-wrap gap-1 rounded-xl border bg-card/70 p-2 @min-[44rem]/settings:flex-col">
              {navButtons}
            </nav>
            <section aria-label={current.label} className="min-w-0 rounded-xl border bg-card px-3 py-2 shadow-xs sm:px-4">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b py-2.5">
                <h2 className="min-w-0 text-base font-medium [overflow-wrap:anywhere]">{current.label}</h2>
                <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>
              </div>
              <div className="st-options overflow-visible p-0 pt-3">
                <SectionBody section={section} />
              </div>
            </section>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <nav className="st-nav" aria-label={t('Settings')}>
        <div className="st-nav-title">{t('Settings')}</div>
        <div className="st-nav-list flex flex-col gap-1">{navButtons}</div>
      </nav>
      <div className="st-content">
        <div className="st-header">
          <h2 className="st-title">{current.label}</h2>
          <div className="st-header-actions">{actions}</div>
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Close')}><X /></Button>
          </DialogClose>
        </div>
        <div className="st-options">
          <SectionBody section={section} />
        </div>
      </div>
    </>
  )
}

/** Dialog shell kept for chat actions ("Manage models…") that open Settings in place. */
export function SettingsDialog({ open, section, onOpenChange, onSection }: {
  open: boolean
  section: SettingsSection
  onOpenChange: (open: boolean) => void
  onSection: (section: SettingsSection) => void
}) {
  const { t } = useI18n()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="st-panel st-root gap-0 p-0 sm:max-w-none" data-testid="settings-dialog" onFocusOutside={(event) => event.preventDefault()}>
        <DialogTitle className="sr-only">{t('Settings')}</DialogTitle>
        <DialogDescription className="sr-only">{t('Configure models, runs, agents, extensions, tools, and preferences.')}</DialogDescription>
        <SettingsView section={section} onSection={onSection} mode="dialog" />
      </DialogContent>
    </Dialog>
  )
}

function OpenConfigAction() {
  const { t } = useI18n()
  const [error, setError] = useState('')
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {error && <Alert variant="destructive" className="w-full max-w-sm rounded-xl px-2.5 py-1.5 font-sans text-xs"><AlertDescription className="font-sans text-xs break-words text-destructive">{t('Could not open the config file')}: {error}</AlertDescription></Alert>}
      <Button type="button" variant="outline" size="sm" onClick={() => {
        setError('')
        agentHost.openModelConfig().catch((cause: Error) => setError(cause.message))
      }}>{t('Open config file')}</Button>
    </div>
  )
}

const LANGUAGES: { value: Locale; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
]

function GeneralSection() {
  const { t, locale, setLocale } = useI18n()
  return (
    <div className="st-section">
      <p className="st-intro">{t('Make Connect feel at home. Changes take effect immediately.')}</p>
      <div className="st-card">
        <div className="st-card-row">
          <div className="st-card-text">
            <span className="st-card-label">{t('Language')}</span>
            <span className="st-card-desc">{t('Interface language')}</span>
          </div>
          <Select value={locale} onValueChange={(value) => setLocale(value as Locale)}>
            <SelectTrigger className="w-40" aria-label={t('Interface language')} data-testid="language-switcher">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {LANGUAGES.map((language) => <SelectItem key={language.value} value={language.value} lang={language.value}>{language.label}</SelectItem>)}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  )
}
