import { describe, expect, it } from 'vitest'
import {
  create,
  dot,
  edit,
  join,
  observed,
  pending,
  project,
  receive,
  sync,
  type Fields,
  type Log,
  type Op,
  type Workspace,
} from './crdt'
import { initialBoard } from './example'

const a = 'A-0000000000000001'
const b = 'B-0000000000000002'
const fields: Fields = { title: 'Print labels', lane: 'To do', priority: 'Low', archived: false }
const seed = create([], 'origin', fields)
const cardId = dot(seed)
const renameA = edit([seed], a, cardId, { title: 'Maya revision' })
const renameB = edit([seed], b, cardId, { title: 'Leo revision' })
const priorityA = edit([seed, renameA], a, cardId, { priority: 'High' })
const moveB = edit([seed, renameB], b, cardId, { lane: 'Done' })
const fork = [seed, renameA, priorityA, renameB, moveB]

function* permutations(log: Log): Generator<Op[]> {
  if (!log.length) {
    yield []
    return
  }
  for (const [i, op] of log.entries()) {
    const rest = [...log.slice(0, i), ...log.slice(i + 1)]
    for (const suffix of permutations(rest)) yield [op, ...suffix]
  }
}

describe('delivery invariants', () => {
  it('converges under all 120 delivery orders, duplicating every packet', () => {
    const expected = project(fork)
    let cases = 0
    for (const packets of permutations(fork)) {
      let replica: Log = []
      for (const packet of packets) replica = join(replica, [packet], [structuredClone(packet)])
      expect(replica).toHaveLength(5)
      expect(project(replica)).toEqual(expected)
      cases++
    }
    expect(cases).toBe(120)
    expect(expected[0]).toMatchObject({ title: 'Leo revision', priority: 'High', lane: 'Done' })
    expect(expected[0]?.conflicts[0]?.contenders).toEqual([renameA, renameB])
  })

  it('converges under 720 orders when resolution can arrive before either contender', () => {
    const resolution = edit(fork, a, cardId, { title: 'Maya revision' })
    let cases = 0
    for (const packets of permutations([...fork, resolution])) {
      const result = project([...packets, renameB, renameA])
      expect(result[0]).toMatchObject({
        title: 'Maya revision',
        lane: 'Done',
        priority: 'High',
        conflicts: [],
      })
      cases++
    }
    expect(cases).toBe(720)
  })

  it('is commutative, associative and idempotent on compatible histories', () => {
    const x = [seed, renameB]
    const y = [seed, renameA, priorityA]
    const z = [moveB, renameB, seed]
    expect(join(x, x)).toEqual(x)
    expect(join(x, y)).toEqual(join(y, x))
    expect(join(join(x, y), z)).toEqual(join(x, join(y, z)))
  })

  it('does not materialize a partial card on out-of-order delivery', () => {
    expect(project([renameB])).toEqual([])
    expect(project([renameB, seed])[0]?.title).toBe('Leo revision')
  })

  it('rejects an ID collision instead of allowing arrival order to choose the payload', () => {
    const forged = { ...renameA, changes: { lane: 'Done' as const } }
    expect(() => join([renameA], [forged])).toThrow(/share an ID/)
    expect(() => join([forged], [renameA])).toThrow(/share an ID/)
  })
})

describe('field registers', () => {
  it('does not let a write to priority resolve concurrent titles', () => {
    const patch = edit(fork, b, cardId, { priority: 'Medium' })
    const card = project([...fork, patch])[0]!
    expect(card.priority).toBe('Medium')
    expect(card.conflicts.map((c) => c.field)).toEqual(['title'])
  })

  it('retains a third, unseen write when a partial resolution arrives', () => {
    const third = edit([seed], 'A-abcdef0123456789', cardId, { title: 'Third version' })
    const choice = edit(fork, a, cardId, { title: 'Resolved without third' })
    expect(observed(choice, renameB)).toBe(true)
    expect(observed(choice, third)).toBe(false)
    const conflict = project([...fork, third, choice])[0]?.conflicts[0]
    expect(conflict?.contenders).toEqual([third, choice])
    expect(conflict?.winner).toBe(choice)
  })

  it('does not flag concurrent writes that agree', () => {
    const sameValue = edit([seed], a, cardId, { title: 'Leo revision' })
    expect(project([seed, sameValue, renameB])[0]?.conflicts).toEqual([])
  })

  it('keeps concurrent edits to an archived card and reveals them on restore', () => {
    const archive = edit([seed], a, cardId, { archived: true })
    const merged = [seed, archive, renameB]
    expect(project(merged)[0]).toMatchObject({ archived: true, title: 'Leo revision' })
    const restore = edit(merged, b, cardId, { archived: false })
    expect(project([...merged, restore, archive])[0]).toMatchObject({
      archived: false,
      title: 'Leo revision',
    })
  })

  it('assigns distinct IDs to new cards with equal titles', () => {
    const log = [create([], a, fields), create([], b, fields)]
    expect(project(log)).toHaveLength(2)
  })
})

describe('two-replica transport', () => {
  it('delivers one missing operation at a time, then reconnects', () => {
    const { A, B } = initialBoard
    expect(pending(A, B)).toHaveLength(2)
    const first = pending(A, B)[0]!
    const half = receive(initialBoard, 'B', [first])
    expect(half.A).toBe(A)
    expect(pending(half.A, half.B)).toHaveLength(1)
    expect(receive(half, 'B', [first])).toEqual(half)
    const merged = sync(half)
    expect(merged.A).toEqual(merged.B)
    expect(merged.A).toHaveLength(9)
    expect(project(merged.A).find((card) => card.title === 'Test checkout')).toMatchObject({
      lane: 'Done',
      priority: 'High',
      conflicts: [],
    })
  })

  it('propagates a connected write immediately', () => {
    const connected: Workspace = { A: [seed], B: [seed], connected: true }
    const next = receive(connected, 'B', [renameB])
    expect(next.A).toEqual(next.B)
    expect(pending(next.B, next.A)).toEqual([])
  })
})
