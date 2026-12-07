import { describe, expect, test } from 'bun:test'

import { type Delivery, maySendAgain, receiptOf, unsentKey } from './receipts'

/** Paired after my 10th; 2 to 4 and 7 never reached anyone. They have up to 13, seen to 12. */
const d: Delivery = {
  peerHas: 13,
  peerSeen: 12,
  sharedAfter: 10,
  unsent: unsentKey([
    [2, 4],
    [7, 7],
  ]),
}

const mine = (seq: number, deleted = false) => ({ seq, deleted })

describe('since pairing', () => {
  test('waiting, delivered, then seen', () => {
    expect(receiptOf(mine(14), d)).toBe('waiting')
    expect(receiptOf(mine(13), d)).toBe('delivered')
    expect(receiptOf(mine(12), d)).toBe('seen')
    expect(receiptOf(mine(11), d)).toBe('seen')
  })

  test('deleted ones say so too', () => {
    expect(receiptOf(mine(13, true), d)).toBe('delivered')
  })

  test('are not sent again: they go on their own', () => {
    expect(maySendAgain(mine(11), d.sharedAfter)).toBe(false)
  })
})

describe('from before pairing', () => {
  test('never claim to be delivered or seen', () => {
    expect(receiptOf(mine(10), d)).toBeNull()
    expect(receiptOf(mine(1), d)).toBeNull()
    expect(receiptOf(mine(5), d)).toBeNull()
  })

  test('are not sent when no one confirmed them', () => {
    for (const seq of [2, 3, 4, 7]) expect(receiptOf(mine(seq), d)).toBe('not sent')
  })

  test('deleted or vanished ones say nothing', () => {
    expect(receiptOf(mine(3, true), d)).toBeNull()
    expect(maySendAgain(mine(3, true), d.sharedAfter)).toBe(false)
  })

  test('can be sent again, whether or not this computer knows they were sent', () => {
    expect(maySendAgain(mine(3), d.sharedAfter)).toBe(true)
    expect(maySendAgain(mine(5), d.sharedAfter)).toBe(true)
    expect(maySendAgain(mine(10), d.sharedAfter)).toBe(true)
  })
})

describe('the first pairing, or one from before 0.8', () => {
  const first: Delivery = { peerHas: 2, peerSeen: 1, sharedAfter: 0, unsent: '' }

  test('works as it always has', () => {
    expect(receiptOf(mine(1), first)).toBe('seen')
    expect(receiptOf(mine(2), first)).toBe('delivered')
    expect(receiptOf(mine(3), first)).toBe('waiting')
    expect(maySendAgain(mine(1), first.sharedAfter)).toBe(false)
  })
})

describe('the unsent key', () => {
  test('is the same string for the same ranges', () => {
    expect(unsentKey([[5, 7]])).toBe('5-7')
    expect(unsentKey(undefined)).toBe('')
    expect(unsentKey([])).toBe(unsentKey(undefined))
  })
})
