export const lanes = ['To do', 'In progress', 'Done'] as const
export const priorities = ['Low', 'Medium', 'High'] as const
export const fields = ['title', 'lane', 'priority', 'archived'] as const

export type Field = (typeof fields)[number]
export type Side = 'A' | 'B'
export type Lane = (typeof lanes)[number]
export type Priority = (typeof priorities)[number]
export type Fields = { title: string; lane: Lane; priority: Priority; archived: boolean }
export type Vector = Readonly<Record<string, number>>
export interface Op {
  readonly actor: string
  readonly seq: number
  readonly clock: number
  readonly seen: Vector
  readonly card: string
  readonly changes: Readonly<Partial<Fields>>
}
export type Log = readonly Op[]
export type Conflict = { card: string; field: Field; winner: Op; contenders: Op[] }
export type Card = Fields & { id: string; created: Op; conflicts: Conflict[] }
export type Workspace = Record<Side, Log> & { connected: boolean }

export const dot = (op: Op) => `${op.actor}:${op.seq}`
export const observed = (later: Op, earlier: Op) => (later.seen[earlier.actor] ?? 0) >= earlier.seq
export const other = (side: Side): Side => (side === 'A' ? 'B' : 'A')
export const sideOf = (op: Op) => (op.actor === 'origin' ? 'Base' : op.actor.slice(0, 1))

export function order(a: Op, b: Op): number {
  if (a.clock !== b.clock) return a.clock - b.clock
  if (a.actor !== b.actor) return a.actor < b.actor ? -1 : 1
  return a.seq - b.seq
}

// Canonical field order makes identical operations byte-comparable.
export function normalize(op: Op): Op {
  const changes = Object.fromEntries(
    fields.filter((field) => field in op.changes).map((field) => [field, op.changes[field]]),
  )
  const seen = Object.fromEntries(
    Object.keys(op.seen)
      .sort()
      .map((actor) => [actor, op.seen[actor]!]),
  )
  return { actor: op.actor, seq: op.seq, clock: op.clock, seen, card: op.card, changes }
}

/** A grow-only set keyed by (actor, sequence). Repeated deliveries have no effect. */
export function join(...logs: Log[]): Log {
  const result = new Map<string, Op>()
  for (const log of logs) {
    for (const op of log) {
      const id = dot(op)
      const old = result.get(id)
      if (!old) result.set(id, op)
      else if (old !== op && JSON.stringify(old) !== JSON.stringify(op)) {
        throw new Error(
          'Two operations share an ID but contain different edits. The board was left unchanged.',
        )
      }
    }
  }
  return [...result.values()].sort(order)
}

export function pending(from: Log, to: Log): Log {
  const known = new Set(to.map(dot))
  return from.filter((op) => !known.has(dot(op))).sort(order)
}

function issue(log: Log, actor: string, changes: Partial<Fields>, card?: string): Op {
  const seen: Record<string, number> = {}
  let clock = 1
  for (const op of log) {
    clock = Math.max(clock, op.clock + 1)
    seen[op.actor] = Math.max(seen[op.actor] ?? 0, op.seq)
    for (const [writer, seq] of Object.entries(op.seen)) {
      seen[writer] = Math.max(seen[writer] ?? 0, seq)
    }
  }
  const seq = (seen[actor] ?? 0) + 1
  return normalize({ actor, seq, clock, seen, card: card ?? `${actor}:${seq}`, changes })
}

export function create(log: Log, actor: string, data: Fields): Op {
  return issue(log, actor, data)
}

export function edit(log: Log, actor: string, card: string, changes: Partial<Fields>): Op {
  if (!log.some((op) => dot(op) === card && op.card === card)) throw new Error('Card has not arrived yet.')
  if (!Object.keys(changes).length) throw new Error('Choose at least one field to update.')
  return issue(log, actor, changes, card)
}

/**
 * Each field is a multi-value register. Keep all causally maximal writes.
 * For display only, choose the greatest (Lamport time, actor, sequence).
 * The losers remain inspectable until a later write observes them.
 */
export function project(log: Log): Card[] {
  const groups = new Map<string, Op[]>()
  for (const op of join(log)) {
    let group = groups.get(op.card)
    if (!group) groups.set(op.card, (group = []))
    group.push(op)
  }

  const cards: Card[] = []
  for (const [id, history] of groups) {
    const created = history.find((op) => dot(op) === id)
    if (!created) continue // A patch may arrive before its creation.
    const conflicts: Conflict[] = []
    const values: Partial<Fields> = {}
    for (const field of fields) {
      let frontier: Op[] = []
      for (const op of history) {
        if (!(field in op.changes)) continue
        // The canonical order is topological. No earlier entry can observe op.
        frontier = frontier.filter((prev) => !observed(op, prev))
        frontier.push(op)
      }
      const winner = frontier.at(-1)!
      Object.assign(values, { [field]: winner.changes[field] })
      if (new Set(frontier.map((op) => op.changes[field])).size > 1) {
        conflicts.push({ card: id, field, winner, contenders: frontier })
      }
    }
    cards.push({ id, created, conflicts, ...(values as Fields) })
  }
  return cards.sort((a, b) => order(b.created, a.created))
}

export function sync(work: Workspace): Workspace {
  const merged = join(work.A, work.B)
  return { A: merged, B: merged, connected: true }
}

export function receive(work: Workspace, side: Side, packet: Log): Workspace {
  const next = { ...work, [side]: join(work[side], packet) }
  return work.connected ? sync(next) : next
}
