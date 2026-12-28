import {
  dot,
  fields,
  join,
  pending,
  project,
  receive,
  type Card,
  type Field,
  type Log,
  type Side,
  type Workspace,
} from './crdt'
import { checkSize } from './storage'

function choices(card: Card | undefined, field: Field) {
  const conflict = card?.conflicts.find((c) => c.field === field)
  return conflict?.contenders ?? []
}

/** Compare the target replica with the exact projection the import would create. */
export function previewImport(board: Workspace, side: Side, packet: Log) {
  // Check collisions against the disconnected peer as well. Otherwise the file
  // could appear valid until a later reconnect tried to join both histories.
  checkSize(join(board.A, board.B, packet))
  const incoming = pending(packet, board[side])
  const touched = new Set(incoming.map((op) => op.card))
  const current = new Map(project(board[side]).map((card) => [card.id, card]))
  const result = project(receive(board, side, packet)[side])
  let newConflicts = 0
  let resolved = 0
  const cards = result
    .filter((card) => touched.has(card.id))
    .map((card) => {
      const before = current.get(card.id)
      const changes = fields.flatMap((field) => {
        const oldWrites = choices(before, field)
        const contenders = choices(card, field)
        const conflictChanged = oldWrites.map(dot).join(',') !== contenders.map(dot).join(',')
        if (before?.[field] === card[field] && !conflictChanged) return []
        if (!oldWrites.length && contenders.length) newConflicts++
        if (oldWrites.length && !contenders.length) resolved++
        return [
          {
            field,
            from: before?.[field],
            to: card[field],
            alternatives: [...new Set(contenders.map((op) => op.changes[field]))].filter(
              (v) => v !== card[field],
            ),
            resolved: oldWrites.length > 0 && !contenders.length,
          },
        ]
      })
      return { id: card.id, title: card.title, created: !before, changes }
    })
  return { cards, added: incoming.length, known: packet.length - incoming.length, newConflicts, resolved }
}
