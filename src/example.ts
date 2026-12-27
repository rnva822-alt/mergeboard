import { create, edit, join, receive, sync, type Fields, type Log, type Side, type Workspace } from './crdt'

export const people = { A: 'Maya', B: 'Leo' } as const
export const sides: Side[] = ['A', 'B']

const seed: Fields[] = [
  { title: 'Fix chart labels', lane: 'Done', priority: 'Low', archived: false },
  { title: 'Test checkout', lane: 'In progress', priority: 'Medium', archived: false },
  { title: 'Update the FAQ', lane: 'To do', priority: 'Low', archived: false },
  { title: 'Review analytics', lane: 'To do', priority: 'Medium', archived: false },
  { title: 'Release copy', lane: 'In progress', priority: 'Medium', archived: false },
]

let base: Log = []
for (const card of seed) base = join(base, [create(base, 'origin', card)])

const start: Workspace = { A: base, B: base, connected: true }

function change(work: Workspace, side: Side, card: string, changes: Partial<Fields>) {
  return receive(work, side, [edit(work[side], side + '-demo', card, changes)])
}

let a = change({ ...start, connected: false }, 'A', 'origin:5', { title: 'Draft release notes' })
a = change(a, 'A', 'origin:2', { priority: 'High' })
const b = change(a, 'B', 'origin:5', { title: 'Write launch email' })
export const initialBoard = change(b, 'B', 'origin:2', { lane: 'Done' })
const merged = sync(initialBoard)
const resolved = change(merged, 'A', 'origin:5', { title: 'Draft release notes' })

export const frames = [
  { board: start, caption: 'Both replicas start with the same five cards.' },
  { board: a, caption: 'Sync pauses. Maya renames “Release copy” and raises the checkout priority.' },
  { board: initialBoard, caption: 'Leo independently renames the same card and moves checkout to Done.' },
  {
    board: merged,
    caption: 'The checkout edits combine. Both titles survive, with Leo’s displayed first.',
  },
  {
    board: resolved,
    caption: 'Maya keeps her title in a new edit that observes both versions. The conflict clears.',
  },
]
