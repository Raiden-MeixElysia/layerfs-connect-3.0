// Every Branch over time, with a playhead. It and the stack above follow one position: dragging
// here moves the stack, scrolling the stack moves the playhead, and what lies after it is pale.
import { t, useI18n } from '@/i18n'
import { type KeyboardEvent, type PointerEvent, memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'

import type { Glide } from '@/components/motion/glide'
import { packLanes, spanOf, type Lanes } from '@/components/projects/history/lanes'
import type { ForkTree } from '@/data/forks'
import { indexAt, placeAt, type Stratum, type TimelineEvent } from '@/data/strata'
import { cn } from '@/lib/utils'
import { localeTag } from '@/i18n'

const PAD_LEFT = 24
const PAD_RIGHT = 40
const PAD_Y = 36
const LANE_GAP = 36
const STEP_MIN = 12
const STEP_MAX = 72
const DATES = 40
const PILL = 128
/** How near a version the pointer must land to pick it on another Branch. */
const REACH = 12

const nameWidth = (name: string) => 24 + [...name].reduce((w, c) => w + (/[\u2e80-\u9fff]/.test(c) ? 14 : 8), 0)

interface LinesProps {
  tree: ForkTree
  lanes: Lanes
  order: ReadonlyMap<string, number>
  step: number
  end: number
  focus: string
  /** Everything in one pale tone: what the playhead has not reached. */
  pale: boolean
}

const Lines = memo(function Lines({ tree, lanes, order, step, end, focus, pale }: LinesProps) {
  const known = (id: string) => order.has(id)
  const x = (id: string) => PAD_LEFT + order.get(id)! * step
  const bend = Math.max(step * 1.4, 32)
  const tone = (name: string) => (pale ? 'var(--timeline-pale)' : name === focus ? 'var(--primary)' : name === 'main' ? 'var(--foreground)' : 'var(--timeline-quiet)')
  const curve = (x1: number, y1: number, x2: number, y2: number) => `C${x1 + (x2 - x1) * 0.55} ${y1} ${x1 + (x2 - x1) * 0.45} ${y2} ${x2} ${y2}`
  // main last but for the chosen Branch, so the spine covers the joins.
  const drawn = [...lanes.lanes.values()].sort((a, b) => rank(a.branch.name) - rank(b.branch.name))
  function rank(name: string) { return name === focus ? 2 : name === 'main' ? 1 : 0 }
  return (
    <g fill="none" strokeWidth={8} strokeLinecap="round">
      {drawn.map(({ branch, y }) => {
        const color = tone(branch.name)
        if (branch.name === 'main')
          return (
            <g key="main">
              <path d={`M${PAD_LEFT - 12} ${y}H${end}`} stroke={color} />
              {[...tree.layers, ...branch.commits].map((v) => <circle key={v.id} cx={x(v.id)} cy={y} r={2.5} fill="var(--background)" />)}
            </g>
          )
        const parent = lanes.lanes.get(branch.parent ?? 'main')
        if (!parent) throw new Error(`Branch ${branch.name} has no lane to leave from`)
        const { from, to } = spanOf(branch, { x, bend }, known)
        const back = branch.publishedAs && known(branch.publishedAs) ? x(branch.publishedAs) : null
        return (
          <g key={branch.name}>
            <path d={`M${from} ${parent.y}${curve(from, parent.y, from + bend, y)}H${to}${back !== null && back > to ? curve(to, y, back, lanes.mainY) : ''}`} stroke={color} />
            {branch.commits.map((c) => <circle key={c.id} cx={x(c.id)} cy={y} r={2.5} fill="var(--background)" />)}
          </g>
        )
      })}
    </g>
  )
})

interface TimelineProps {
  tree: ForkTree
  /** Its Branches are still being read: it keeps its room and comes in once they are. */
  waiting: boolean
  events: readonly TimelineEvent[]
  order: ReadonlyMap<string, number>
  focus: string
  /** The chosen Branch's stack, and the place in it the playhead follows. */
  items: readonly Stratum[]
  position: Glide
  /** The version nearest to the playhead. */
  chosen: Stratum
  onPick: (event: TimelineEvent) => void
  onFocusBranch: (name: string) => void
}

export function Timeline({ tree, waiting, events, order, focus, items, position, chosen, onPick, onFocusBranch }: TimelineProps) {
  const { locale } = useI18n()
  const clip = useId()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    setWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [])

  const last = events.length - 1
  const nameRoom = useMemo(() => Math.max(0, ...[...tree.branches.values()].filter((b) => b.name !== 'main').map((b) => nameWidth(b.name))), [tree])
  const step = last > 0 ? Math.min(STEP_MAX, Math.max(STEP_MIN, (width - PAD_LEFT - PAD_RIGHT - nameRoom) / last)) : STEP_MIN
  const lanes = useMemo(
    () => packLanes(tree, { x: (id) => PAD_LEFT + order.get(id)! * step, bend: Math.max(step * 1.4, 32), nameWidth, gap: LANE_GAP, pad: PAD_Y }, (id) => order.has(id)),
    [tree, order, step],
  )
  const drawWidth = Math.max(width, PAD_LEFT + last * step + nameRoom + PAD_RIGHT)
  const end = PAD_LEFT + last * step + 12
  const height = lanes.height + DATES

  const dates = useMemo(() => {
    const day = new Intl.DateTimeFormat(localeTag(), { month: 'short', day: 'numeric' })
    const marks: { x: number; label: string }[] = []
    let shown = ''
    events.forEach((e, i) => {
      if (e.at === 0) return
      const label = day.format(e.at)
      const mark = PAD_LEFT + i * step
      if (label === shown || (marks.length > 0 && mark - marks[marks.length - 1].x < 96)) return
      shown = label
      marks.push({ x: mark, label })
    })
    return marks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, step, locale])
  const moment = chosen.at > 0 ? new Intl.DateTimeFormat(localeTag(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(chosen.at) : t('unknown time')

  const past = useRef<SVGRectElement>(null)
  const next = useRef<SVGRectElement>(null)
  const ring = useRef<SVGCircleElement>(null)
  const line = useRef<HTMLSpanElement>(null)
  const pill = useRef<HTMLDivElement>(null)
  const days = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const draw = useCallback(() => {
    const el = box.current
    if (!el || !past.current || !next.current || !ring.current || !line.current || !pill.current || !days.current) return
    const x = PAD_LEFT + placeAt(items, order, position.value) * step
    const at = Math.min(items.length - 1, Math.max(0, position.value))
    const laneOf = (s: Stratum) => lanes.lanes.get(s.branch)!.y
    const from = laneOf(items[Math.floor(at)])
    const middle = Math.min(Math.max(x, PILL / 2), drawWidth - PILL / 2)
    past.current.setAttribute('width', String(x))
    next.current.setAttribute('x', String(x))
    next.current.setAttribute('width', String(Math.max(0, drawWidth - x)))
    ring.current.style.transform = `translate(${x}px, ${from + (laneOf(items[Math.ceil(at)]) - from) * (at - Math.floor(at))}px)`
    line.current.style.transform = `translateX(${x - 1}px)`
    pill.current.style.transform = `translateX(${middle - PILL / 2}px)`
    // A date gives way as the pill nears it.
    for (const day of days.current.children as HTMLCollectionOf<HTMLElement>)
      day.style.opacity = String(Math.min(1, Math.max(0, (Math.abs(Number(day.dataset.x) + 24 - middle) - PILL / 2 - 32) / 24)))
    if (drawWidth <= el.clientWidth) return
    const before = PILL / 2 + 16
    // Room for the Branch names that follow the newest versions.
    const after = Math.min(nameRoom + PAD_RIGHT, el.clientWidth / 2)
    if (x - el.scrollLeft < before) el.scrollLeft = x - before
    else if (x - el.scrollLeft > el.clientWidth - after) el.scrollLeft = x - el.clientWidth + after
  }, [items, order, position, step, lanes, drawWidth, nameRoom])
  useLayoutEffect(draw)
  useEffect(() => position.onMove(draw), [position, draw])

  const placeOf = (event: PointerEvent<HTMLElement>) => {
    const left = event.currentTarget.getBoundingClientRect().left
    return (event.clientX - left - PAD_LEFT) / step
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('[data-branch-name]')) return
    const rect = event.currentTarget.getBoundingClientRect()
    const px = event.clientX - rect.left
    const py = event.clientY - rect.top
    const hit = events.find((e, i) => Math.hypot(PAD_LEFT + i * step - px, (lanes.lanes.get(e.branch)?.y ?? Infinity) - py) <= REACH)
    if (hit && !items.some((s) => s.id === hit.id)) return onPick(hit)
    event.currentTarget.setPointerCapture(event.pointerId)
    dragging.current = true
    // A press travels to the pointer; from there on the playhead is under it.
    position.to(indexAt(items, order, placeOf(event)))
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) position.to(indexAt(items, order, placeOf(event)))
  }
  const release = () => {
    if (!dragging.current) return
    dragging.current = false
    position.to(Math.round(position.target))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const at = Math.round(position.target)
    const older = event.key === 'ArrowLeft' || event.key === 'ArrowDown'
    const newer = event.key === 'ArrowRight' || event.key === 'ArrowUp'
    const to = older ? at + 1 : newer ? at - 1 : event.key === 'Home' ? items.length - 1 : event.key === 'End' ? 0 : null
    if (to === null) return
    event.preventDefault()
    position.to(Math.min(items.length - 1, Math.max(0, to)))
  }
  // A Branch that went back to main keeps its name off that curve, on the outer side of its line.
  const nameAt = (name: string) => {
    const lane = lanes.lanes.get(name)!
    const { from, to } = spanOf(lane.branch, { x: (id) => PAD_LEFT + order.get(id)! * step, bend: Math.max(step * 1.4, 32) }, (id) => order.has(id))
    if (!lane.branch.publishedAs) return { left: to + 12, top: lane.y - 12 }
    return { left: from + Math.max(step * 1.4, 32) - 4, top: lane.y < lanes.mainY ? lane.y - 32 : lane.y + 8 }
  }
  const shared = { tree, lanes, order, step, end, focus }

  return (
    <div ref={box} inert={waiting} className={cn('no-scrollbar shrink-0 overflow-x-auto overflow-y-hidden transition-opacity duration-(--dur-slow)', waiting && 'opacity-0')}>
      {width > 0 && last >= 0 && (
        <div
          className="relative cursor-ew-resize touch-pan-y select-none active:cursor-grabbing"
          style={{ width: drawWidth, height }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <svg aria-hidden="true" width={drawWidth} height={lanes.height} className="absolute inset-0 block">
            <defs>
              <clipPath id={`${clip}-past`}><rect ref={past} x={0} y={0} height={lanes.height} /></clipPath>
              <clipPath id={`${clip}-next`}><rect ref={next} y={0} height={lanes.height} /></clipPath>
            </defs>
            <g clipPath={`url(#${clip}-next)`}><Lines {...shared} pale /></g>
            <g clipPath={`url(#${clip}-past)`}><Lines {...shared} pale={false} /></g>
            <circle ref={ring} r={8} fill="var(--background)" stroke="var(--primary)" strokeWidth={4} />
          </svg>
          {[...lanes.lanes.values()].filter(({ branch }) => branch.name !== 'main').map(({ branch }) => (
            <button
              key={branch.name}
              type="button"
              tabIndex={-1}
              data-branch-name={branch.name}
              onClick={() => onFocusBranch(branch.name)}
              className={cn('absolute z-10 h-6 cursor-pointer rounded-md bg-background px-1 text-sm whitespace-nowrap outline-none', branch.name === focus ? 'font-medium text-primary' : 'text-muted-foreground hover:text-foreground')}
              style={nameAt(branch.name)}
            >
              {branch.name}
            </button>
          ))}
          <div ref={days}>
            {dates.map((d) => (
              <span key={d.x} data-x={d.x} className="absolute text-sm text-muted-foreground tabular-nums" style={{ left: d.x, bottom: 8 }}>{d.label}</span>
            ))}
          </div>
          <span ref={line} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 w-0.5 bg-primary" style={{ height: lanes.height + 4 }} />
          <div
            ref={pill}
            role="slider"
            tabIndex={0}
            aria-label={t('Time shown')}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={order.get(chosen.id)}
            aria-valuetext={moment}
            onKeyDown={onKeyDown}
            className="absolute bottom-0 left-0 flex h-9 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            style={{ width: PILL }}
          >
            {moment}
          </div>
        </div>
      )}
    </div>
  )
}
