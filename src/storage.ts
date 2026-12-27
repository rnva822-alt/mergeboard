import { dot, fields, join, lanes, normalize, priorities, type Log, type Op, type Workspace } from './crdt'

const format = 'mergeboard/v1'
export const localKey = 'mergeboard.workspace.v1'
export const fileLimit = 4 * 1024 * 1024
const actorPattern = /^(origin|[AB]-(demo|[a-f0-9]{16}))$/
const invalid = 'Invalid operation file. Use an unmodified MergeBoard export.'

function check(condition: unknown, explanation = invalid): asserts condition {
  if (!condition) throw new Error(explanation)
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function positive(n: unknown): n is number {
  return Number.isSafeInteger(n) && Number(n) > 0
}

function parseOp(data: unknown): Op {
  check(record(data))
  const { actor, seq, clock, card, seen, changes } = data
  check(typeof actor === 'string' && actorPattern.test(actor) && positive(seq) && positive(clock))
  check(typeof card === 'string' && card.length <= 32 && record(seen) && record(changes))
  check(Object.entries(seen).every(([id, n]) => actorPattern.test(id) && positive(n)))
  check((seen[actor] ?? 0) === seq - 1)
  const keys = Object.keys(changes)
  check(keys.length && keys.every((k) => fields.some((field) => field === k)))
  if ('title' in changes)
    check(typeof changes.title === 'string' && changes.title.trim() && changes.title.length <= 96)
  if ('lane' in changes) check(lanes.some((lane) => lane === changes.lane))
  if ('priority' in changes) check(priorities.some((p) => p === changes.priority))
  if ('archived' in changes) check(typeof changes.archived === 'boolean')
  if (card === `${actor}:${seq}`) check(keys.length === fields.length)
  return normalize({ actor, seq, clock, card, seen: seen as Op['seen'], changes })
}

export function checkSize(log: Log) {
  check(log.length <= 1200, 'Workspace limit reached. MergeBoard supports 1,200 distinct edits.')
  check(new Set(log.map((op) => op.actor)).size <= 64, 'This workspace already contains 64 writer IDs.')
}

function parseLog(raw: unknown): Log {
  check(Array.isArray(raw) && raw.length <= 2400)
  const log = join(raw.map(parseOp))
  checkSize(log)
  const known = new Map(log.map((op) => [dot(op), op]))
  for (const op of log) {
    let maxClock = 0
    for (const [actor, seq] of Object.entries(op.seen)) {
      const dep = known.get(`${actor}:${seq}`)
      check(dep, 'The file is missing operations. Export the complete replica history.')
      maxClock = Math.max(maxClock, dep.clock)
      for (const [writer, n] of Object.entries(dep.seen)) {
        check((op.seen[writer] ?? 0) >= n, 'An operation is missing causal history.')
      }
    }
    check(op.clock === maxClock + 1, 'A logical timestamp contradicts its dependencies.')
    const creation = known.get(op.card)
    check(creation && creation.card === op.card)
    check(creation === op || (op.seen[creation.actor] ?? 0) >= creation.seq)
  }
  return log
}

export function encode(log: Log) {
  return JSON.stringify({ format, operations: log })
}

export function decode(text: string): Log {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Expected a JSON operation file.')
  }
  check(record(data) && data.format === format)
  return parseLog(data.operations)
}

export function save(work: Workspace) {
  localStorage.setItem(localKey, JSON.stringify({ format, ...work }))
}

export function restore(): Workspace | null {
  const text = localStorage.getItem(localKey)
  if (!text) return null
  const data: unknown = JSON.parse(text)
  check(record(data) && data.format === format && typeof data.connected === 'boolean')
  const A = parseLog(data.A),
    B = parseLog(data.B)
  const both = join(A, B)
  checkSize(both)
  if (data.connected) check(A.length === both.length && B.length === both.length)
  return { A, B, connected: data.connected }
}
