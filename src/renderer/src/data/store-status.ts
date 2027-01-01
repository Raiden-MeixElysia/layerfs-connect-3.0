// What a Store's row says about its status, and what it leaves open. A status that was refused,
// or whose machine did not answer, says nothing: not that nobody has the Store open, nor that it
// can be written to.
import type { StoreRow } from '@shared/host-api'

type Status = Pick<StoreRow, 'state' | 'holders' | 'refusal' | 'down'>

/** How many processes have it open; null when that was not observed. None counts only from a status that was read. */
export function holdersOf({ holders, refusal, down }: Status): number | null {
  if (typeof holders !== 'number' || !Number.isSafeInteger(holders) || holders < 0) return null
  return holders === 0 && (refusal || down) ? null : holders
}

/** An operation has it, by its state or by the refusal its status met: nothing else can be started on it. */
export const isHeld = ({ state, refusal }: Status): boolean => state === 'busy' || refusal?.code === 'Busy' || refusal?.code === 'Unresolved'

/** Why its status is not known, in LayerFS's words; null when it was read. */
export const statusUnread = ({ refusal, down }: Status): string | null => (refusal ? `${refusal.code}: ${refusal.message}` : down)

/** Nobody has it, by a status that was read: its record alone does not say so. */
export const isFree = (store: Status): boolean => store.state === 'idle' && statusUnread(store) === null
