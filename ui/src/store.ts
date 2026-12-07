// App state in one TanStack Store. Rust pushes status and message events; components
// subscribe to just the slices they render (useSelector), so a status update that only
// changes, say, the nearby list doesn't re-render the transcript.

import { createStore } from '@tanstack/react-store'

import {
  api,
  type Attachment,
  type Cursor,
  type Hit,
  type Message,
  type Ref,
  type StagedFiles,
  type Status,
  type UpdateReady,
} from './api'
import { chime } from './lib/chime'
import {
  formatBytes,
  MAX_PASTED_BYTES,
  type Staged,
  stageFromDisk,
  stagePasted,
  unstage,
} from './lib/files'
import * as transcript from './transcript'
import { messageKey, type Transcript } from './transcript'

const PAGE_SIZE = 200
/** Search once typing pauses this long. */
const SEARCH_DELAY_MS = 150

export interface Search {
  query: string
  /** For `query`, newest first. Empty until the first results arrive. */
  hits: Hit[]
  /** Which hit Enter opens. */
  active: number
  /** Results for the current query haven't arrived yet. */
  pending: boolean
}

interface State {
  status: Status | null
  /** The messages shown, as far back as they're loaded. */
  transcript: Transcript
  loadingOlder: boolean
  /** A UI-side error (a failed command), shown in place of the engine's notice. */
  error: string | null
  /**
   * A problem with what's being written (a file that can't go, a send that failed, a
   * mistyped command), shown above the message box.
   */
  hint: string | null
  /** A downloaded update waiting for a restart. */
  update: UpdateReady | null
  /** Counts nudges, sent and received; each one shakes the window. */
  nudges: number
  /** The message the composer is replying to. */
  replyingTo: Message | null
  /** The message of mine the composer is editing. */
  editing: Message | null
  /** The message of mine waiting for "Delete?" to be confirmed. */
  deleting: Message | null
  /** The peer is typing, as of the last few seconds. */
  peerTyping: boolean
  /** The search bar, while it's open. */
  search: Search | null
  /** A message for the transcript to scroll to and highlight. `n` tells repeats apart. */
  jump: { at: Ref; n: number } | null
  /** Files waiting in the message box to be sent. */
  staged: Staged[]
  /** How many times files are being picked or read right now, about to be staged. */
  staging: number
  /** Files on their way, to or from here, by hash: how far along, 0 to 1. */
  transfers: Record<string, number>
  /** The picture shown full size. */
  viewing: Attachment | null
}

export const store = createStore<State>({
  status: null,
  transcript: transcript.empty,
  loadingOlder: false,
  error: null,
  hint: null,
  update: null,
  nudges: 0,
  replyingTo: null,
  editing: null,
  deleting: null,
  peerTyping: false,
  search: null,
  jump: null,
  staged: [],
  staging: 0,
  transfers: {},
  viewing: null,
})

/** How long "typing…" lasts without another signal. The sender repeats it more often. */
const TYPING_LAPSE_MS = 4000

/** Shows a live message (see `transcript.add`). */
export function addMessage(m: Message) {
  const next = transcript.add(store.state.transcript, m)
  if (next !== store.state.transcript) store.setState((s) => ({ ...s, transcript: next }))
}

/** A message changed (reactions, an edit, a delete). */
function updateMessage(updated: Message) {
  const key = messageKey(updated)
  store.setState((s) => ({
    ...s,
    transcript: transcript.update(s.transcript, updated),
    // Don't keep replying to, or editing, a message that's gone.
    replyingTo:
      updated.deleted && s.replyingTo && messageKey(s.replyingTo) === key ? null : s.replyingTo,
    editing: updated.deleted && s.editing && messageKey(s.editing) === key ? null : s.editing,
    // Nor keep showing a picture that was deleted.
    viewing:
      updated.deleted &&
      s.viewing &&
      transcript.find(s.transcript, updated)?.file?.hash === s.viewing.hash
        ? null
        : s.viewing,
  }))
}

/**
 * Adds pasted files to the message box, to go with the next message. They pass through
 * the webview, so one over 100 MB is turned away with a note: dropped or picked, it goes
 * from disk instead.
 */
export async function stageFiles(files: File[]) {
  const fitting = files.filter((f) => f.size > 0 && f.size <= MAX_PASTED_BYTES)
  const left = files.find((f) => !fitting.includes(f))
  let note = null
  if (left) {
    note = left.size
      ? `${left.name} is ${formatBytes(left.size)}. Drop it on the window or pick it with the paperclip to send it.`
      : `${left.name || 'That file'} is empty.`
  }
  setHint(note)
  await whileStaging(async () => addStaged(await Promise.all(fitting.map(stagePasted))))
}

/** Adds files dropped on the window to the message box. */
export async function stageDropped(paths: string[]) {
  await stageStaged(run(api.stagePaths(paths), 'composer'))
}

/** Asks which files to send, and adds them to the message box. */
export async function pickFiles() {
  await stageStaged(run(api.pickFiles(), 'composer'))
}

async function stageStaged(result: Promise<StagedFiles | undefined>) {
  await whileStaging(async () => {
    const outcome = await result
    if (!outcome) return // the hint says why
    const { staged, refused } = outcome
    setHint(refused.length ? refused.join(' ') : null)
    addStaged(await Promise.all(staged.map(stageFromDisk)))
  })
}

/** Counts `work` as staging, so closing the window meanwhile doesn't lose the files. */
async function whileStaging(work: () => Promise<void>) {
  store.setState((s) => ({ ...s, staging: s.staging + 1 }))
  try {
    await work()
  } finally {
    store.setState((s) => ({ ...s, staging: s.staging - 1 }))
  }
}

function addStaged(ready: Staged[]) {
  if (ready.length) store.setState((s) => ({ ...s, staged: [...s.staged, ...ready] }))
}

/** Takes a file out of the message box. */
export function unstageFile(id: number) {
  const gone = store.state.staged.find((s) => s.id === id)
  if (gone) unstage(gone)
  store.setState((s) => ({ ...s, staged: s.staged.filter((x) => x.id !== id), hint: null }))
}

/** Shows a picture full size, or closes it with `null`. */
export function setViewing(viewing: Attachment | null) {
  store.setState((s) => ({ ...s, viewing }))
}

function setTransfer(hash: string, have: number, size: number) {
  store.setState((s) => {
    const { [hash]: _, ...others } = s.transfers
    return { ...s, transfers: have >= size ? others : { ...others, [hash]: have / size } }
  })
}

let typingLapse: ReturnType<typeof setTimeout> | undefined

function setPeerTyping(on: boolean) {
  clearTimeout(typingLapse)
  if (on) typingLapse = setTimeout(() => setPeerTyping(false), TYPING_LAPSE_MS)
  if (store.state.peerTyping !== on) store.setState((s) => ({ ...s, peerTyping: on }))
}

/** Replying and editing take turns: starting one ends the other. */
export function setReplyingTo(replyingTo: Message | null) {
  store.setState((s) => ({ ...s, replyingTo, editing: replyingTo ? null : s.editing }))
}

export function setEditing(editing: Message | null) {
  store.setState((s) => ({ ...s, editing, replyingTo: editing ? null : s.replyingTo }))
}

export function setDeleting(deleting: Message | null) {
  store.setState((s) => ({ ...s, deleting }))
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
let searchRun = 0
/** What was searched for last, offered again when search reopens. */
let lastQuery = ''

/** Opens search, with `query` or else the last one. */
export function openSearch(query?: string) {
  setSearchQuery(query ?? store.state.search?.query ?? lastQuery)
}

export function closeSearch() {
  clearTimeout(searchTimer)
  searchRun++
  store.setState((s) => ({ ...s, search: null }))
}

/** Updates the query; results follow once typing pauses. */
export function setSearchQuery(query: string) {
  lastQuery = query
  clearTimeout(searchTimer)
  const ticket = ++searchRun
  const wanted = query.trim() !== ''
  store.setState((s) => ({
    ...s,
    search: { query, hits: wanted ? (s.search?.hits ?? []) : [], active: 0, pending: wanted },
  }))
  if (!wanted) return
  searchTimer = setTimeout(async () => {
    const hits = await api.search(query).catch(() => [])
    if (ticket !== searchRun) return // the query changed, or search closed, meanwhile
    store.setState((s) => ({ ...s, search: s.search && { ...s.search, hits, pending: false } }))
  }, SEARCH_DELAY_MS)
}

export function setSearchActive(active: number) {
  store.setState((s) => ({ ...s, search: s.search && { ...s.search, active } }))
}

let jumps = 0

/**
 * Scrolls the transcript to a message, from a search hit or a reply, loading the history
 * back to it first if needed.
 */
export async function reveal(target: Cursor) {
  const gap = transcript.gapTo(store.state.transcript, target)
  if (gap) {
    const missing = await run(api.getMessagesBetween(gap.from, gap.before))
    // Against the latest transcript, in case a page of older messages arrived meanwhile.
    store.setState((s) => ({ ...s, transcript: transcript.fill(s.transcript, missing ?? []) }))
  }
  const at = transcript.refOf(target)
  store.setState((s) => ({ ...s, jump: { at, n: ++jumps } }))
}

/** Loads the page before the oldest loaded message. Safe to call repeatedly. */
export async function loadOlder() {
  const { transcript: shown, loadingOlder } = store.state
  const oldest = shown.messages[0]
  if (!shown.hasOlder || !oldest || loadingOlder) return
  store.setState((s) => ({ ...s, loadingOlder: true }))
  const page = await run(api.getMessages(transcript.cursorOf(oldest), PAGE_SIZE))
  store.setState((s) => ({
    ...s,
    transcript: page ? transcript.prepend(s.transcript, page) : s.transcript,
    loadingOlder: false,
  }))
}

/**
 * Runs a command; shows its error instead of throwing. Resolves to undefined on failure.
 * The error goes in the banner, or above the message box for something being written.
 */
export async function run<T>(
  promise: Promise<T>,
  where: 'banner' | 'composer' = 'banner',
): Promise<T | undefined> {
  try {
    return await promise
  } catch (e) {
    if (where === 'composer') setHint(String(e))
    else store.setState((s) => ({ ...s, error: String(e) }))
    return undefined
  }
}

export function dismissError() {
  store.setState((s) => ({ ...s, error: null }))
}

/** Shows a problem with what's being written above the message box, or clears it. */
export function setHint(hint: string | null) {
  store.setState((s) => (s.hint === hint ? s : { ...s, hint }))
}

/** Shakes the window; with `sound`, chimes too (a nudge from the peer). */
export function shake(sound: boolean) {
  store.setState((s) => ({ ...s, nudges: s.nudges + 1 }))
  // A hidden window gets a notification from Rust instead.
  if (sound && document.visibilityState === 'visible') chime()
}

/** Erases the conversation on this computer, then shows what's left. */
export async function clearHistory() {
  if (!(await run(api.clearHistory().then(() => true)))) return
  closeSearch() // its matches are gone
  const page = await run(api.getMessages(undefined, PAGE_SIZE))
  if (!page) return
  store.setState((s) => ({
    ...s,
    transcript: transcript.fromPage(page),
    replyingTo: null,
    editing: null,
  }))
}

/** Messages being sent again right now, by `messageKey`: each goes once. */
const sendingAgain = new Set<string>()

/**
 * Sends one of my messages from before this pairing again, as a new message. The old one
 * is gone from this computer then, so its row goes, and the transcript moves to the new one.
 */
export async function sendAgain(m: Message) {
  const key = messageKey(m)
  if (sendingAgain.has(key)) return
  sendingAgain.add(key)
  try {
    const sent = await run(api.sendAgain(transcript.refOf(m)))
    if (!sent) return
    const gone = (other: Message | null) => other !== null && messageKey(other) === key
    store.setState((s) => {
      const hits = s.search?.hits.filter((h) => !gone(h.message)) ?? []
      return {
        ...s,
        transcript: transcript.add(transcript.remove(s.transcript, m), sent),
        replyingTo: gone(s.replyingTo) ? null : s.replyingTo,
        editing: gone(s.editing) ? null : s.editing,
        search: s.search && {
          ...s.search,
          hits,
          active: Math.max(0, Math.min(s.search.active, hits.length - 1)),
        },
      }
    })
    await reveal(transcript.cursorOf(sent))
  } finally {
    sendingAgain.delete(key)
  }
}

export function setUpdate(update: UpdateReady | null) {
  store.setState((s) => ({ ...s, update }))
}

export async function start() {
  // Listen first so nothing that happens while loading is missed.
  await api.onEvent((event) => {
    switch (event.kind) {
      case 'status':
        store.setState((s) => ({ ...s, status: event.data }))
        if (!event.data.connected) setPeerTyping(false)
        break
      case 'message':
        // Their message arriving means they've stopped typing it.
        if (event.data.author !== store.state.status?.me.id) setPeerTyping(false)
        addMessage(event.data)
        break
      case 'updated':
        updateMessage(event.data)
        break
      case 'typing':
        setPeerTyping(true)
        break
      case 'transfer':
        setTransfer(event.data.hash, event.data.have, event.data.size)
        break
      case 'nudge':
        // Do not disturb: nudges are refused at the source, but an older build may send one.
        if ((store.state.status?.dnd_until ?? 0) <= Date.now()) shake(true)
        break
    }
  })
  await api.onUpdateReady(setUpdate)
  // An update may have downloaded before the window loaded.
  setUpdate(await api.getUpdate())
  const status = await api.getStatus()
  const page = await api.getMessages(undefined, PAGE_SIZE)
  // Anything that arrived live while loading is newer, and stays after the page.
  store.setState((s) => ({ ...s, status, transcript: transcript.prepend(s.transcript, page) }))
}
