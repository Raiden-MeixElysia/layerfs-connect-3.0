import { Database, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'

import { FamilyTile } from '@/components/storage/identity/store-icon'
import type { FieldValues } from '@/components/storage/identity/providers'
import { Choice, FormSheet, TextField, TileChoice } from '@/components/storage/storage-dialogs'
import { host } from '@/host/client'
import { t, useI18n } from '@/i18n'

type Pane = 'empty' | 'postgresql'
const REFERENCE_HINT = 'A reference: file:/absolute/path (readable by you only) or env:LAYERFS_<NAME>.'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-foreground/[0.06] pt-4">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

export function NewDialog({ open, onOpenChange, onChanged }: { open: boolean; onOpenChange: (open: boolean) => void; onChanged: () => void }) {
  useI18n()
  const [pane, setPane] = useState<Pane>('empty')
  const [f, setF] = useState<FieldValues>({})
  useEffect(() => {
    if (open) setPane('empty')
  }, [open])
  useEffect(() => {
    setF({})
  }, [pane, open])
  if (!open) return null
  const family = pane === 'postgresql' ? 'postgresql' : 'sqlite'
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }))
  const close = () => onOpenChange(false)

  const missing = (pane === 'empty'
    ? [!f.name && t('name')]
    : [!f.name && t('name'), !f.url && t('URL'), !f.password && t('password reference')]).filter(Boolean) as string[]
  const form = {
    empty: { icon: Plus, action: t('Create Store'), description: t('A new SQLite Store saved under the home, with no projects yet. Add projects to it, then push it to any machine.'), submit: () => host.createStore(f.name) },
    postgresql: { icon: Database, action: t('Connect'), description: t('A database as a Store. It is never pushed or pulled; its projects’ Sandboxes run on any machine that supports PostgreSQL Sandboxes.'), submit: () => host.connectPostgresql({ name: f.name, url: f.url, password: f.password, synchronousCommit: f.sync || undefined }) },
  }[pane]

  return (
    <FormSheet
      open
      wide
      onClose={close}
      icon={form.icon}
      title={t('New Store')}
      description={form.description}
      action={form.action}
      valid={!missing.length}
      submit={() => form.submit().then(onChanged)}
      hint={missing.length ? t('Still needed: {list}', { list: missing.join(', ') }) : undefined}
    >
      <TileChoice
        label={t('Kind of Store')}
        value={family}
        onChange={(v) => setPane(v === 'sqlite' ? 'empty' : 'postgresql')}
        options={[
          { value: 'sqlite', label: 'SQLite', mark: <FamilyTile family="sqlite" size="sm" /> },
          { value: 'postgresql', label: 'PostgreSQL', mark: <FamilyTile family="postgresql" size="sm" /> },
        ]}
      />

      {pane === 'empty' && (
        <Section title={t('Store')}>
          <TextField label={t('Name')} value={f.name ?? ''} onChange={set('name')} placeholder="work" autoFocus mono />
        </Section>
      )}

      {pane === 'postgresql' && (
        <>
          <Section title={t('Store')}>
            <div className="flex flex-col gap-x-4 gap-y-3.5 sm:flex-row">
              <div className="min-w-0 flex-1"><TextField label={t('Name')} value={f.name ?? ''} onChange={set('name')} placeholder="team" autoFocus mono /></div>
              <div className="shrink-0 sm:min-w-44"><Choice label="synchronous_commit" value={f.sync ?? ''} onChange={set('sync')} options={['off', 'local', 'remote_write', 'on', 'remote_apply'].map((v) => ({ value: v, label: v }))} hint={t('Left out: the database’s own setting.')} /></div>
            </div>
          </Section>
          <Section title={t('Database')}>
            <div className="flex flex-col gap-x-4 gap-y-3.5 sm:flex-row">
              <div className="min-w-0 flex-1"><TextField label={t('URL, without the password')} value={f.url ?? ''} onChange={set('url')} placeholder="postgresql://user@host:5432/db" mono hint={t('A URL that holds a password is refused.')} /></div>
              <div className="min-w-0 flex-1"><TextField label={t('Password')} value={f.password ?? ''} onChange={set('password')} placeholder="file:/Users/me/.config/layerfs/team.password" mono hint={t(REFERENCE_HINT)} /></div>
            </div>
          </Section>
        </>
      )}
    </FormSheet>
  )
}
