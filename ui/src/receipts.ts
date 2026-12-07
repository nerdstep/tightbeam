// What the line under one of my messages says about where it has got to.
//
// The peer gets only what I write after pairing with them (`shared_after`), so their
// receipts say nothing about my messages from before. Of those, the ones no peer ever
// confirmed are "not sent", and can be sent again as new.

import type { Message, Status } from './api'

/** Where one of my messages has got to. */
export type Receipt = 'waiting' | 'delivered' | 'seen' | 'not sent'

/** What receipts depend on, from `Status`. All primitives, so selecting them is cheap. */
export interface Delivery {
  peerHas: number
  peerSeen: number
  sharedAfter: number
  /** `Status.unsent` as `unsentKey` writes it. */
  unsent: string
}

/**
 * The unsent ranges as one string, `5-7,12-12`: it stays equal across status updates
 * that don't change them, so selecting it doesn't re-render the transcript.
 */
export const unsentKey = (unsent: Status['unsent'] | undefined) =>
  (unsent ?? []).map(([from, to]) => `${from}-${to}`).join(',')

function isUnsent(seq: number, key: string) {
  return key
    .split(',')
    .filter(Boolean)
    .some((range) => {
      const [from, to] = range.split('-').map(Number)
      return seq >= from && seq <= to
    })
}

/**
 * The receipt for one of my messages, or `null` for none: one from before this pairing
 * that was delivered then, or may have been, or is gone.
 */
export function receiptOf(m: Pick<Message, 'seq' | 'deleted'>, d: Delivery): Receipt | null {
  if (m.seq > d.sharedAfter) {
    if (m.seq <= d.peerSeen) return 'seen'
    return m.seq <= d.peerHas ? 'delivered' : 'waiting'
  }
  if (m.deleted) return null
  return isUnsent(m.seq, d.unsent) ? 'not sent' : null
}

/** Whether one of my messages can be sent again: it's from before this pairing, and still here. */
export const maySendAgain = (m: Pick<Message, 'seq' | 'deleted'>, sharedAfter: number) =>
  !m.deleted && m.seq <= sharedAfter
