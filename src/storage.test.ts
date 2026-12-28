import { afterEach, describe, expect, it, vi } from 'vitest'
import { previewImport } from './preview'
import { initialBoard } from './example'
import { create, edit, join, project, sync, type Op } from './crdt'
import { decode, encode, restore, save } from './storage'

const first = create([], 'origin', { title: 'Release', lane: 'To do', priority: 'Low', archived: false })
const second = edit([first], 'A-demo', first.card, { priority: 'Medium' })
const third = edit([first, second], 'B-demo', first.card, { title: 'Ship' })

describe('file transfer', () => {
  it('preserves histories, including concurrency, under repeated import', () => {
    const { A, B } = initialBoard
    const packet = decode(encode(A))
    expect(join(B, packet, packet)).toEqual(sync(initialBoard).A)
    expect(project(packet)).toEqual(project(A))
  })

  it('canonicalizes key order before checking equal IDs', () => {
    const rearranged = { ...third, seen: { origin: 1, 'A-demo': 1 } }
    expect(decode(encode([third, first, rearranged, second]))).toEqual([first, second, third])
  })

  it('requires causal closure and a valid clock', () => {
    expect(() => decode(encode([first, third]))).toThrow(/missing/)
    expect(() => decode(encode([first, second, { ...third, seen: { 'A-demo': 1 } }]))).toThrow(/causal/)
    expect(() => decode(encode([first, { ...second, clock: 123 }]))).toThrow(/timestamp/)
  })

  it('rejects a patch that does not observe the card creation', () => {
    const orphan = { ...second, seen: {}, clock: 1 }
    expect(() => decode(encode([first, orphan]))).toThrow()
  })

  it.each([
    { actor: '__proto__' },
    { seq: 0 },
    { seq: 2 },
    { seen: { constructor: 1 } },
    { changes: { archived: 'yes' } },
    { changes: { title: ' ' } },
    { changes: { lane: 'Invisible' } },
    { changes: { priority: 'Critical' } },
    { changes: { title: 'x'.repeat(97) } },
    { changes: { arbitrary: 'field' } },
  ])('rejects malformed input %o', (patch) => {
    const forged = { ...second, ...patch } as Op
    expect(() => decode(encode([first, forged]))).toThrow()
  })

  it('rejects partial creation records and malformed JSON', () => {
    expect(() => decode(encode([{ ...first, changes: { title: 'Missing columns' } }]))).toThrow()
    expect(() => decode('unrelated data')).toThrow(/JSON/)
  })
})

describe('local workspace', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('preserves an unsynchronized workspace across reloads', () => {
    let text: string | null = null
    vi.stubGlobal('localStorage', {
      getItem: () => text,
      setItem: (_: string, value: string) => {
        text = value
      },
    })
    expect(restore()).toBeNull()
    save(initialBoard)
    expect(restore()).toEqual(initialBoard)
    save(sync(initialBoard))
    expect(restore()).toEqual(sync(initialBoard))
  })
})

describe('import preview', () => {
  it('shows the losing title even when the visible default will not change', () => {
    const before = JSON.stringify(initialBoard)
    const impact = previewImport(initialBoard, 'B', initialBoard.A)
    expect(impact).toMatchObject({ added: 2, known: 5, newConflicts: 1, resolved: 0 })
    expect(impact.cards).toHaveLength(2)
    expect(impact.cards[0]?.changes[0]).toMatchObject({
      field: 'title',
      from: 'Write launch email',
      to: 'Write launch email',
      alternatives: ['Draft release notes'],
    })
    expect(impact.cards[1]?.changes[0]).toMatchObject({ field: 'priority', from: 'Medium', to: 'High' })
    expect(JSON.stringify(initialBoard)).toBe(before)
  })

  it('distinguishes repeats, archived cards and resolved conflicts', () => {
    const merged = sync(initialBoard)
    expect(previewImport(merged, 'A', merged.A)).toMatchObject({ added: 0, known: 9, cards: [] })
    const fix = edit(merged.A, 'B-demo', 'origin:5', { title: 'Write launch email', archived: true })
    const impact = previewImport(merged, 'B', join(merged.A, [fix]))
    expect(impact).toMatchObject({ added: 1, resolved: 1, newConflicts: 0 })
    expect(impact.cards[0]?.changes.map((c) => c.field)).toEqual(['title', 'archived'])
  })

  it('rejects a collision with the disconnected peer before presenting a preview', () => {
    const board = { A: [first], B: [first, second], connected: false }
    const duplicate = edit([first], 'A-demo', first.card, { title: 'Different payload' })
    expect(() => previewImport(board, 'A', [first, duplicate])).toThrow(/share an ID/)
  })
})
