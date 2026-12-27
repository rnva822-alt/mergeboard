import { afterEach, describe, expect, it, vi } from 'vitest'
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
