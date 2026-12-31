// A Storage job's progress (docs/ui/storage.md), drawn the same way
// wherever it shows: the bar of its steps (the byte step wide, filling by
// bytes; the others small, filling as each ends; a move's two halves side by
// side), what it is doing in words, its bytes, speed and time left; how it
// ended (done for a minute, a failure until dismissed, with Try again). The
// card's footer, a Store page's steps and activity, and a Machines tile's chip.
import { Check, ChevronDown, ChevronRight, Circle, CircleHelp, LoaderCircle, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Refusal } from '@/components/refusal'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ago, bytes } from '@/data/format'
import { barOf, doingWords, endedWords, halfOf, jobOutcome, jobUncertain, leftWords, rateOf, rateWords, secondsLeft, type Segment, stepCount, stepShare, stepWords, tookWords } from '@/data/job-progress'
import { opWords } from '@/data/states'
import { dismissJob, samplesOf, stepSeen } from '@/host/storage-jobs'
import { t, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { StorageJob, StoreRow } from '@shared/host-api'

import '@/components/storage/storage.css'

/** Re-renders every `ms` while mounted: "just now", elapsed times. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms])
  return now
}

/** A place in words: `native` is the home. */
const place = (m: string | null | undefined) => (m === 'native' ? t('Home') : (m ?? '?'))

function SegmentBar({ s }: { s: Segment }) {
  return (
    <span title={stepWords(s.step)} className={cn('relative block h-1.5 min-w-1.5 overflow-hidden rounded-full', s.state === 'done' ? 'bg-primary/75' : s.state === 'failed' ? 'bg-destructive' : s.state === 'unknown' ? 'bg-muted ring-1 ring-warning/50 ring-inset' : s.state === 'now' && s.share === null ? 'job-now' : 'bg-muted ring-1 ring-foreground/[0.07] ring-inset')} style={{ flexGrow: s.weight, flexBasis: 0 }}>
      {s.state === 'now' && s.share !== null && <span className="sc-bar-brand absolute inset-y-0 left-0 rounded-full transition-[width] duration-(--dur-slow) ease-out-expo" style={{ width: `${s.share * 100}%` }} />}
    </span>
  )
}

/** The bar of a job's steps: one group, or a move's pull and push. */
export function JobBar({ job, className }: { job: StorageJob; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex min-w-0 items-center gap-1.5', className)}>
      {barOf(job).map((group, g) => (
        <span key={g} className="flex min-w-0 flex-1 items-center gap-[3px]">
          {group.map((s) => (
            <SegmentBar key={s.step} s={s} />
          ))}
        </span>
      ))}
    </span>
  )
}

/** Bytes, speed and time left while it sends; the step it is on otherwise. */
function Measures({ job: j }: { job: StorageJob }) {
  const share = stepShare(j)
  const rate = share !== null ? rateOf(samplesOf(j.id)) : null
  const left = secondsLeft(j, rate)
  const { at, of } = stepCount(j)
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground tabular-nums">
      <span className="shrink-0">{share !== null ? `${bytes(j.done)} / ${bytes(j.total)}` : t('step {at} of {of}', { at, of })}</span>
      {rate !== null && (
        <span className="ml-auto truncate text-right">
          {rateWords(rate)}
          {left !== null && <span className="@max-[15rem]/job:hidden"> · {leftWords(left)}</span>}
        </span>
      )}
    </span>
  )
}

/** A move's halves in words: Pull to Home (done check), then Push to target. */
function Halves({ job: j }: { job: StorageJob }) {
  const half = halfOf(j)
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
      <span className={cn('inline-flex shrink-0 items-center gap-1', half === 0 && 'text-foreground/85')}>
        {t('Pull to Home')}
        {half === 1 && <Check className="size-3 text-success" />}
      </span>
      <ChevronRight aria-hidden="true" className="size-3 shrink-0 text-faint" />
      <span className={cn('truncate', half === 1 && 'text-foreground/85')}>{t('Push to {place}', { place: place(j.target) })}</span>
    </span>
  )
}

interface PanelProps {
  job: StorageJob
  /** Starts the same job again (a move whose push failed: its push). */
  onRetry?: () => void
  /** Opens the Store's page, where the job's steps and refusal show in full. */
  onDetails?: () => void
}

/** A card's footer while a job runs or just ended. */
export function JobPanel({ job: j, onRetry, onDetails }: PanelProps) {
  useI18n()
  useNow(5000)
  const outcome = jobOutcome(j)
  if (outcome === 'running')
    return (
      <div role="status" aria-label={doingWords(j)} className="@container/job flex min-w-0 flex-col gap-1.5">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
          <span className="truncate font-medium text-foreground">{doingWords(j)}</span>
          <span className="ml-auto shrink-0 text-muted-foreground">{j.kind === 'move' ? t('{n} of 2', { n: (halfOf(j) ?? 0) + 1 }) : stepWords(j.phase)}</span>
        </span>
        {j.kind === 'move' && <Halves job={j} />}
        <JobBar job={j} />
        <Measures job={j} />
      </div>
    )
  if (outcome === 'succeeded')
    return (
      <div role="status" className="flex min-w-0 flex-col gap-0.5 text-sm">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Check className="size-3.5 shrink-0 text-success" />
          <span className="truncate font-medium text-foreground">{endedWords(j)}</span>
          <span className="shrink-0 text-muted-foreground">· {ago(j.ended!)}</span>
          {j.total != null && <span className="ml-auto shrink-0 text-sm text-muted-foreground tabular-nums">{bytes(j.total)}</span>}
        </span>
        <span className="pl-5 text-sm text-muted-foreground">{t('took {time}', { time: tookWords(j.ended! - j.started) })}</span>
      </div>
    )
  if (outcome === 'unknown' || outcome === 'interrupted') {
    return (
      <Alert variant="default" className="rounded-xl border-warning/30 bg-warning/[0.06] px-3 py-2.5 font-sans text-sm text-foreground">
        <CircleHelp aria-hidden="true" className="size-3.5 text-warning" />
        <AlertTitle className="font-sans text-sm leading-relaxed font-medium text-foreground">{endedWords(j)}</AlertTitle>
        <AlertDescription className="flex flex-col gap-2 font-sans text-sm leading-relaxed break-words text-muted-foreground">
          {j.error && <span><span className="font-medium text-foreground">{j.error.code}</span>: {j.error.message}</span>}
          <span className="flex flex-wrap items-center gap-1.5">
            {onRetry && <Button size="xs" variant="outline" className="rounded-lg" onClick={onRetry}>{t('Inspect and retry')}</Button>}
            {onDetails && <Button size="xs" variant="ghost" className="rounded-lg" onClick={onDetails}>{t('Details')}</Button>}
            <Button size="xs" variant="ghost" className="rounded-lg text-muted-foreground" onClick={() => dismissJob(j.id)}>{t('Dismiss')}</Button>
          </span>
        </AlertDescription>
      </Alert>
    )
  }
  if (!j.error) return null
  const pulled = j.error.note === 'pulled'
  return (
    <Alert variant="destructive" className="rounded-xl px-3 py-2.5 font-sans text-sm">
      <X aria-hidden="true" className="size-3.5" />
      <AlertTitle className="font-sans text-sm leading-relaxed font-medium break-words">{pulled ? t('Push to {place} failed in {phase}', { place: place(j.target), phase: j.error.phase ?? t('an unknown phase') }) : endedWords(j)}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2 font-sans text-sm leading-relaxed break-words text-muted-foreground">
        {pulled && <span className="flex items-center gap-1 text-foreground"><Check className="size-3 shrink-0 text-success" />{t('Pulled to Home')}</span>}
        <span title={j.error.message}><span className="font-medium text-foreground">{j.error.code}</span>: {j.error.message}</span>
        <span className="relative z-10 flex flex-wrap items-center gap-1.5">
          {onRetry && (
            <Button size="xs" variant="outline" className="rounded-lg" onClick={onRetry}>
              {pulled ? t('Push to {place} again', { place: place(j.target) }) : t('Try again')}
            </Button>
          )}
          {onDetails && <Button size="xs" variant="ghost" className="rounded-lg" onClick={onDetails}>{t('Details')}</Button>}
          <Button size="xs" variant="ghost" className="rounded-lg text-muted-foreground" onClick={() => dismissJob(j.id)}>{t('Dismiss')}</Button>
        </span>
      </AlertDescription>
    </Alert>
  )
}

/** An operation LayerFS records on a Store that this window did not start (the CLI's, another window's). */
export function OpPanel({ store: s }: { store: StoreRow }) {
  useI18n()
  useNow(30_000)
  const op = s.op!
  const words = op.name === 'store.push' ? t('Being pushed by another client') : op.name === 'store.pull' ? t('Being pulled by another client') : op.name.startsWith('backup.') ? t('Being backed up by another client') : t('Busy: {op}', { op: opWords(op) ?? '' })
  return (
    <div role="status" className="flex min-w-0 flex-col gap-1.5 text-sm">
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="truncate font-medium text-foreground/85">{words}</span>
        {op.phase && <span className="ml-auto shrink-0 text-muted-foreground">{stepWords(op.phase)}</span>}
      </span>
      <span aria-hidden="true" className="job-now block h-1.5 rounded-full" />
      {op.started != null && <span className="text-sm text-muted-foreground">{t('started {when}', { when: ago(op.started) })}</span>}
    </div>
  )
}

/** A Store page's view of its job: each step with its state and how long it took (as this window saw it). */
export function JobSteps({ job: j, onRetry }: PanelProps) {
  useI18n()
  const now = useNow(1000)
  const halves = j.kind === 'move' ? ([0, 1] as const) : ([null] as const)
  const groups = barOf(j)
  const share = stepShare(j)
  const rate = share !== null ? rateOf(samplesOf(j.id)) : null
  const left = secondsLeft(j, rate)
  return (
    <section aria-label={doingWords(j)} className="flex min-w-0 flex-col gap-3 rounded-2xl bg-card p-4 text-sm ring-1 ring-foreground/10">
      <header className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-sm font-medium tracking-tight">{j.ended ? endedWords(j) : doingWords(j)}</h3>
        <span className="text-muted-foreground">{j.ended ? t('took {time}', { time: tookWords(j.ended - j.started) }) : t('for {time}', { time: tookWords(now - j.started) })}</span>
        {rate !== null && (
          <span className="ml-auto text-muted-foreground tabular-nums">
            {rateWords(rate)}
            {left !== null && ` · ${leftWords(left)}`}
          </span>
        )}
      </header>
      <div className={cn('grid gap-4', halves.length === 2 && '@min-[40rem]/storage:grid-cols-2')}>
        {halves.map((h, g) => (
          <ol key={g} className="flex flex-col gap-1">
            {h !== null && <li className="pb-1 text-sm font-medium text-muted-foreground">{h === 0 ? t('1 of 2: pull to Home') : t('2 of 2: push to {place}', { place: place(j.target) })}</li>}
            {groups[g].map((s, i) => {
              const started = h === null || h === halfOf(j) ? stepSeen(j, s.step) : undefined
              const next = groups[g][i + 1]
              const ended = next && (h === null || h === halfOf(j)) ? stepSeen(j, next.step) : undefined
              return (
                <li key={s.step} className="grid min-h-7 grid-cols-[1rem_6rem_minmax(0,1fr)_auto] items-center gap-2">
                  <StepMark state={s.state} />
                  <span className={cn(s.state === 'todo' ? 'text-muted-foreground' : 'text-foreground', s.state === 'failed' && 'text-destructive')}>{s.step}</span>
                  {s.state === 'now' && s.share !== null ? (
                    <span className="flex min-w-0 items-center gap-2">
                      <SegmentBar s={{ ...s, weight: 1 }} />
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {s.state === 'now' && s.share !== null ? `${bytes(j.done)} / ${bytes(j.total)}` : s.state === 'done' && started && ended ? tookWords(ended - started) : s.state === 'now' && started ? tookWords(now - started) : ''}
                  </span>
                </li>
              )
            })}
          </ol>
        ))}
      </div>
      {jobUncertain(j) && (
        <Alert variant="default" className="rounded-xl border-warning/30 bg-warning/[0.06] font-sans">
          <CircleHelp aria-hidden="true" className="size-3.5 text-warning" />
          <AlertDescription className="font-sans text-sm text-foreground">{t('The final result could not be confirmed. Inspect the Store and its destination before retrying.')}</AlertDescription>
        </Alert>
      )}
      {j.error && !jobUncertain(j) && (
        <div className="flex flex-col gap-2 border-t border-foreground/[0.06] pt-3">
          <Refusal error={j.error} className="text-destructive" />
          <span className="flex items-center gap-1.5">
            {onRetry && (
              <Button size="xs" variant="outline" className="rounded-lg" onClick={onRetry}>
                {j.error.note === 'pulled' ? t('Push to {place} again', { place: place(j.target) }) : t('Try again')}
              </Button>
            )}
            <Button size="xs" variant="ghost" className="rounded-lg text-muted-foreground" onClick={() => dismissJob(j.id)}>
              {t('Dismiss')}
            </Button>
          </span>
        </div>
      )}
    </section>
  )
}

function StepMark({ state }: { state: Segment['state'] }) {
  if (state === 'done') return <Check aria-label={t('done')} className="size-3.5 text-success" />
  if (state === 'failed') return <X aria-label={t('failed')} className="size-3.5 text-destructive" />
  if (state === 'unknown') return <CircleHelp aria-label={t('unknown')} className="size-3.5 text-warning" />
  if (state === 'now') return <LoaderCircle aria-label={t('running')} className="size-3.5 animate-spin text-primary motion-reduce:animate-none" />
  return <Circle aria-label={t('to come')} className="size-3.5 text-muted-foreground/50" />
}

const KIND = { push: 'Push', pull: 'Pull', move: 'Move', backup: 'Backup', restore: 'Restore' } as const

/** A job's route in words: `Home → docker`, `r2/shop.lfs → Home`. */
export function routeWords(j: StorageJob): string {
  if (j.kind === 'pull') return `${place(j.from)} → ${t('Home')}`
  if (j.kind === 'move') return `${place(j.from)} → ${place(j.target)}`
  if (j.kind === 'backup') return `→ ${j.target}${j.file ? `/${j.file}` : ''}`
  if (j.kind === 'restore') return `${j.target}${j.file ? `/${j.file}` : ''} → ${t('Home')}`
  return `${t('Home')} → ${place(j.target)}`
}

/** A Store page's jobs this session: newest first; a failure opens to its refusal. */
export function JobActivity({ jobs }: { jobs: StorageJob[] }) {
  useI18n()
  const now = useNow(5000)
  const [open, setOpen] = useState<string | null>(null)
  if (!jobs.length) return null
  return (
    <section aria-labelledby="store-activity">
      <Card className="gap-0 py-0">
        <CardHeader className="border-b px-4 py-3">
          <CardTitle id="store-activity">{t('Activity')}</CardTitle>
          <span className="text-sm text-muted-foreground">{t('this session')}</span>
        </CardHeader>
        <CardContent className="p-0">
      <ul className="flex flex-col divide-y text-sm">
        {jobs.map((j) => {
          const outcome = jobOutcome(j)
          const failed = outcome === 'failed'
          const uncertain = outcome === 'unknown' || outcome === 'interrupted'
          return (
            <li key={j.id} className="flex min-w-0 flex-col gap-1.5 px-4 py-2">
              <span className="grid min-w-0 grid-cols-[1rem_4.5rem_minmax(0,1fr)_auto] items-center gap-2 @max-[30rem]/storage:grid-cols-[1rem_4.5rem_minmax(0,1fr)]">
                {outcome === 'running' ? <LoaderCircle className="size-3.5 animate-spin text-primary motion-reduce:animate-none" /> : failed ? <X className="size-3.5 text-destructive" /> : uncertain ? <CircleHelp className="size-3.5 text-warning" /> : <Check className="size-3.5 text-success" />}
                <span className="font-medium text-foreground">{t(KIND[j.kind])}</span>
                <span className="truncate font-mono text-sm text-muted-foreground">{routeWords(j)}</span>
                <span className="flex items-center gap-2 text-muted-foreground tabular-nums @max-[30rem]/storage:col-start-3">
                  {j.total != null && <span>{bytes(j.total)}</span>}
                  <span className={cn(failed && 'text-destructive')}>
                    {outcome === 'running' ? t('running · {time}', { time: tookWords(now - j.started) }) : uncertain ? endedWords(j) : failed ? t('failed in {phase}', { phase: j.error!.phase ?? t('an unknown phase') }) : t('took {time}', { time: tookWords(j.ended! - j.started) })}
                  </span>
                  <span className="text-muted-foreground">{new Date(j.started).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  {(failed || (uncertain && j.error)) && (
                    <button type="button" aria-expanded={open === j.id} aria-label={t('Show why')} onClick={() => setOpen(open === j.id ? null : j.id)} className="rounded-md p-0.5 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                      <ChevronDown className={cn('size-3.5 transition-transform', open !== j.id && '-rotate-90')} />
                    </button>
                  )}
                </span>
              </span>
              {(failed || uncertain) && open === j.id && j.error && <Refusal error={j.error} compact className="pl-6 font-sans text-destructive" />}
            </li>
          )
        })}
      </ul>
        </CardContent>
      </Card>
    </section>
  )
}

/** Scrolls to a Store's card and rings it once. */
export function flashStore(store: string) {
  const el = document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(`store:${store}`)}"]`)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  el.classList.remove('live-flash')
  void el.offsetWidth
  el.classList.add('live-flash')
}

/** The Storage header's mark: how many jobs run, else how many failed; it shows the first such card. */
export function JobsChip({ running, failed, unknown = 0, onShow }: { running: number; failed: number; unknown?: number; onShow?: () => void }) {
  useI18n()
  if (!running && !failed && !unknown) return null
  const bad = !running && failed > 0
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onShow}
      className={cn('ml-2 rounded-full', bad && 'border-destructive/30 text-destructive')}
    >
      {bad ? <X className="size-3.5" data-icon="inline-start" /> : running > 0 ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" data-icon="inline-start" /> : <CircleHelp className="size-3.5 text-warning" data-icon="inline-start" />}
      {running > 0 ? t('{n} running', { n: running }) : failed > 0 ? t(failed === 1 ? '1 failed' : '{n} failed', { n: failed }) : t(unknown === 1 ? '1 unknown job' : '{n} unknown jobs', { n: unknown })}
      {running > 0 && failed > 0 && <span className="text-destructive">· {t('{n} failed', { n: failed })}</span>}
      {(running > 0 || failed > 0) && unknown > 0 && <span className="text-warning">· {t(unknown === 1 ? '1 unknown job' : '{n} unknown jobs', { n: unknown })}</span>}
    </Button>
  )
}

/** A small chip for a Store being moved onto or off a machine: a thin bar and the verb. */
export function JobChip({ job: j, className }: { job: StorageJob; className?: string }) {
  useI18n()
  const share = stepShare(j)
  const verb = j.kind === 'pull' || (j.kind === 'move' && halfOf(j) === 0) ? 'pulling…' : j.kind === 'backup' ? 'backing up…' : j.kind === 'restore' ? 'restoring…' : 'pushing…'
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5 text-sm text-primary', className)} title={`${doingWords(j)} · ${stepWords(j.phase)}`}>
      <span className="relative block h-1 w-10 shrink-0 overflow-hidden rounded-full bg-muted">
        {share !== null ? <span className="sc-bar-brand absolute inset-y-0 left-0" style={{ width: `${share * 100}%` }} /> : <span className="job-now absolute inset-0" />}
      </span>
      {t(verb)}
    </span>
  )
}
