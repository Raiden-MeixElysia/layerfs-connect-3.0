// The Storage page's dialogs on LayerFS 2.0: one small form per Store action.
// Secrets are never typed here: PostgreSQL Stores take a reference
// (env:LAYERFS_… or file:/absolute/path) that LayerFS resolves.
import { ArrowRightLeft, Database, HardDriveUpload, LoaderCircle, type LucideIcon, Plus, Power, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useState } from 'react'

import { BTN, Field, SHEET, SheetFooter, SheetHeader } from '@/components/storage/dialogs/fields'
import { Refusal } from '@/components/refusal'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Notice } from '@/components/storage/notice'
import { bytes } from '@/data/format'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { t, useI18n } from '@/i18n'
import type { MachinesView, StoreRow } from '@shared/host-api'

/** Which dialog is open, and on what. */
export type StorageDialog =
  | { kind: 'new-store' }
  | { kind: 'push'; store: StoreRow }
  | { kind: 'move'; store: StoreRow }
  | { kind: 'postgresql' }

const REFERENCE_HINT = 'A reference, never the secret: file:/absolute/path (readable by you only) or env:LAYERFS_<NAME>.'

/** A form in a sheet: its fields, one submit that may be refused (shown under the form). */
export function FormSheet({ open, onClose, icon, mark, title, description, action, valid, submit, left, hint, wide, children }: { open: boolean; onClose: () => void; icon: LucideIcon; mark?: React.ReactNode; title: string; description?: React.ReactNode; action: string; valid: boolean; submit: () => Promise<unknown>; left?: React.ReactNode; hint?: string; wide?: boolean; children: React.ReactNode }) {
  useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  useEffect(() => {
    if (open) setError(undefined)
  }, [open])
  const go = async () => {
    if (!valid || busy) return
    setBusy(true)
    setError(undefined)
    try {
      await submit()
      onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const Icon = icon
  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className={`${SHEET} ${wide ? 'sm:max-w-[680px]' : 'sm:max-w-[480px]'}`}>
        <SheetHeader icon={icon} mark={mark} title={title}>
          {description}
        </SheetHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void go()
          }}
        >
          {children}
          {error !== undefined && <Refusal error={error} className="rounded-xl bg-destructive/[0.06] px-3.5 py-3 text-destructive" />}
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
          <SheetFooter left={left}>
            <Button type="button" variant="outline" size="sm" className={BTN} onClick={onClose} disabled={busy}>
              {t('Cancel')}
            </Button>
            <Button type="submit" size="sm" className={BTN} disabled={!valid || busy}>
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Icon className="size-3.5" />}
              {action}
            </Button>
          </SheetFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function TextField({ label, value, onChange, hint, placeholder, autoFocus, mono }: { label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string; autoFocus?: boolean; mono?: boolean }) {
  const id = useId()
  return (
    <Field id={id} label={label} hint={hint}>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" spellCheck={false} className={`text-sm ${mono ? 'font-mono' : ''}`} />
    </Field>
  )
}

export function Choice({ label, value, onChange, options, hint }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; hint?: string }) {
  const id = useId()
  return (
    <Field id={id} label={label} hint={hint}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="text-sm">
          <SelectValue placeholder={t('Choose')} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

/** The open dialog, if any. `done` reloads the page's view. */
export function StorageDialogs({ dialog, onClose, done }: { dialog: StorageDialog | null; onClose: () => void; done: () => void }) {
  useI18n()
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [c, setC] = useState('')
  const [d, setD] = useState('')
  useEffect(() => {
    setA('')
    setB('')
    setC('')
    setD('')
  }, [dialog])
  const close = onClose
  const after = <T,>(p: Promise<T>) => p.then((v) => (done(), v))
  if (!dialog) return null
  const open = true
  switch (dialog.kind) {
    case 'new-store':
      return (
        <FormSheet open={open} onClose={close} icon={Plus} title={t('New Store')} description={t('An empty sqlite Store saved under the home. Add projects to it, then push it to any machine.')} action={t('Create')} valid={!!a} submit={() => after(host.createStore(a))}>
          <TextField label={t('Name')} value={a} onChange={setA} placeholder="work" autoFocus mono />
        </FormSheet>
      )
    case 'push':
    case 'move':
      return <PlaceSheet dialog={dialog} onClose={close} done={done} />
    case 'postgresql':
      return (
        <FormSheet open={open} onClose={close} icon={Database} title={t('Connect a PostgreSQL Store')} description={t('A database as a Store. It is never pushed or pulled; its projects’ Sandboxes run on any machine that supports PostgreSQL Sandboxes.')} action={t('Connect')} valid={!!a && !!b && !!c} submit={() => after(host.connectPostgresql({ name: a, url: b, password: c, synchronousCommit: d || undefined }))}>
          <TextField label={t('Name')} value={a} onChange={setA} placeholder="team" autoFocus mono />
          <TextField label={t('URL, without the password')} value={b} onChange={setB} placeholder="postgresql://user@host:5432/db" mono hint={t('A URL that holds a password is refused.')} />
          <TextField label={t('Password')} value={c} onChange={setC} placeholder="file:/Users/me/.config/layerfs/team.password" mono hint={t(REFERENCE_HINT)} />
          <Choice label={t('synchronous_commit')} value={d} onChange={setD} options={['off', 'local', 'remote_write', 'on', 'remote_apply'].map((v) => ({ value: v, label: v }))} hint={t('Left out: the database’s own setting.')} />
        </FormSheet>
      )
  }
}

/**
 * Push a Store on native to a machine, or move one between two machines (a
 * pull, then a push: two operations, U5). The targets are the machines whose
 * `supports.sqlite` is true; each shows its state and free disk against the
 * Store's size. What holds the Store (open processes, its projects' Sandbox
 * records) is listed before it is sent: the push is refused `InUse` while any
 * remain, its refusal naming them.
 */
function PlaceSheet({ dialog, onClose, done }: { dialog: { kind: 'push' | 'move'; store: StoreRow }; onClose: () => void; done: () => void }) {
  useI18n()
  const s = dialog.store
  const machines = useHostQuery(() => host.machines(), [])
  const [target, setTarget] = useState('')
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<unknown>(null)
  const view: Extract<MachinesView, { available: true }> | null = machines.data?.available ? machines.data : null
  const targets = (view?.machines ?? []).filter((m) => m.name !== 'native' && m.name !== s.machine && m.supports?.sqlite !== false)
  const chosen = targets.find((m) => m.name === target)
  const free = chosen ? (view?.status[chosen.name]?.freeDisk ?? null) : null
  const size = s.size?.bytes ?? null
  const sandboxes = (view?.sandboxes ?? []).filter((b) => b.project?.startsWith(`${s.name}/`))
  const push = dialog.kind === 'push'
  return (
    <FormSheet
      open
      onClose={onClose}
      icon={push ? HardDriveUpload : ArrowRightLeft}
      title={t(push ? 'Push {store} to…' : 'Move {store} to another machine', { store: s.name })}
      description={
        push
          ? t('The whole Store goes, every project in it ({n}); its Sandboxes then run on that machine. Pull brings it back to native.', { n: s.projects.length })
          : t('A pull to the home, then a push to the machine: two operations. If the push fails, the Store stays in the home and you can push it again.')
      }
      action={t(push ? 'Push' : 'Move')}
      valid={!!target}
      submit={() => { setStartError(null); return (push ? host.pushStore(s.name, target) : host.moveStore(s.name, target)).then(done) }}
    >
      <Choice
        label={t('Machine')}
        value={target}
        onChange={(value) => { setTarget(value); setStartError(null) }}
        options={targets.map((m) => ({ value: m.name, label: `${m.name} (${m.platform}) · ${t(m.state)}` }))}
        hint={machines.loading && !view ? t('Reading the machines…') : undefined}
      />
      {chosen && (
        <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
          {free !== null ? t('{free} free on {machine}; the Store is {size}.', { free: bytes(free), machine: chosen.name, size: size !== null ? bytes(size) : t('of unknown size') }) : t('{machine}’s free disk is not known until it runs.', { machine: chosen.name })}{' '}
          {chosen.state !== 'running' && t('{machine} is {state}: nothing starts it for you.', { machine: chosen.name, state: t(chosen.state) })}
        </p>
      )}
      {chosen?.state === 'stopped' && (
        <Button type="button" size="sm" variant="outline" className="self-start px-2.5" disabled={starting} onClick={() => { setStartError(null); setStarting(true); host.startMachine(chosen.name).then(machines.reload, (e: unknown) => setStartError(e)).finally(() => setStarting(false)) }}>
          {starting ? <LoaderCircle className="size-3.5 animate-spin" /> : <Power className="size-3.5" />} {t('Start {machine}', { machine: chosen.name })}
        </Button>
      )}
      {startError !== null && <Refusal error={startError} className="rounded-xl bg-destructive/[0.06] px-3.5 py-3 text-destructive" />}
      {(s.holders > 0 || sandboxes.length > 0) && (
        <Notice tone="warning" icon={TriangleAlert} title={t('Held now: the push is refused while these remain')}>
          {[s.holders > 0 && t(s.holders === 1 ? '1 process has it open' : '{n} processes have it open', { n: s.holders }), ...sandboxes.map((b) => t('Sandbox {name} ({project})', { name: b.name, project: b.project ?? '' }))].filter(Boolean).join(' · ')}
        </Notice>
      )}
    </FormSheet>
  )
}

export function TileChoice<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string; mark: React.ReactNode }[] }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className={`flex min-w-0 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${value === o.value ? 'border-primary/40 bg-primary/[0.04]' : 'border-foreground/[0.08] bg-background/40 hover:bg-foreground/[0.03]'}`}>
          {o.mark}
          <span className="min-w-0 truncate text-sm font-medium">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

